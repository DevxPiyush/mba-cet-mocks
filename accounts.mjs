import {cert,getApps,initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHmac,timingSafeEqual} from 'node:crypto'
import {bank} from './bank.mjs'
import {payment} from './payments.mjs'
import {coach} from './coach.mjs'

const fail=(status,error)=>[status,{error}]
const denied=fail(403,'Access denied.')
const invalid=fail(400,'Invalid request.')
const unavailable=fail(503,'Firebase account services are not configured.')
const mode=env=>env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')?'test':'live'
const now=()=>new Date().toISOString()
const orders=(db,env)=>db.collection('cetOrders_'+mode(env))
const emulated=env=>env.FIREBASE_PROJECT_ID?.startsWith('demo-') &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099' &&
  process.env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8095'

function firebase(env){
  const projectId=env.FIREBASE_PROJECT_ID
  if(!projectId)return
  const options={projectId}
  if(!emulated(env)){
    if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST||
      !env.FIREBASE_PRIVATE_KEY||!env.FIREBASE_CLIENT_EMAIL)return
    options.credential=cert({projectId,clientEmail:env.FIREBASE_CLIENT_EMAIL,
      privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')})
  }
  return getApps().find(a=>a.name===projectId)||initializeApp(options,projectId)
}

async function identify(app,authorization,env){
  if(!/^Bearer \S+$/.test(authorization||''))return
  let user
  try{user=await getAuth(app).verifyIdToken(authorization.slice(7),true)}catch{return}
  if(!user.email_verified || !user.email || user.firebase.sign_in_provider!=='google.com')return
  const db=getFirestore(app),id=user.uid,admin=id===env.ADMIN_USER_ID
  const users=db.collection('cetStudents'),student=users.doc(id)
  const state=student.collection('private').doc('progress')
  const accessField=mode(env)+'Access'
  const purchases=orders(db,env).where('uid','==',id)
  async function entitlement(){
    if(admin)return {premium:true,blocked:false}
    const override=(await student.get()).get(accessField)
    if(typeof override==='boolean')return {premium:override,blocked:!override}
    const paid=await purchases.where('status','==','paid').limit(1).get()
    return {premium:!paid.empty,blocked:false}
  }
  return {entitlement,async handle(action,body,client){
    if(action==='profile'){
      await student.set({email:user.email,lastSeen:now()},{merge:true})
      const [snapshot,access,history]=await Promise.all([state.get(),entitlement(),purchases.get()])
      const progress=snapshot.exists?JSON.parse(gunzipSync(snapshot.get('content')).toString()):{}
      return [200,{id,email:user.email,admin,test:mode(env)==='test',progress,revision:snapshot.get('revision')||0,
        ...access,history:history.docs.map(d=>d.data()).sort((a,b)=>b.created_at.localeCompare(a.created_at))}]
    }
    if(action==='save'){
      if(!Number.isSafeInteger(body.revision)||!body.progress?.attempts||Array.isArray(body.progress))return invalid
      const content=gzipSync(JSON.stringify(body.progress))
      if(content.length>950000)return fail(413,'Progress is too large to sync.')
      return db.runTransaction(async tx=>{
        const current=await tx.get(state)
        if((current.get('revision')||0)!==body.revision)
          return fail(409,'Progress changed on another device. Reload for the latest saved progress.')
        const revision=body.revision+1
        tx.set(state,{content,revision,updated:now()})
        return [200,{revision}]
      })
    }
    if(action==='leaderboard'){
      const access=await entitlement()
      if(!access.premium)return denied
      const [list,paid]=await Promise.all([
        users.get(),
        orders(db,env).where('status','==','paid').get()
      ])
      const buyers=new Set(paid.docs.map(d=>d.get('uid')).filter(Boolean))
      const papers=bank('full',true)
      const candidates=list.docs.filter(doc=>{
        const override=doc.get(accessField)
        return doc.id===env.ADMIN_USER_ID || (typeof override==='boolean'?override:buyers.has(doc.id))
      })
      const entries=await Promise.all(candidates.map(async doc=>{
        const progressRef=doc.ref.collection('private').doc('progress')
        const snapshot=await progressRef.get()
        if(!snapshot.exists)return null
        let progress
        try{progress=JSON.parse(gunzipSync(snapshot.get('content')).toString())}catch{return null}
        const attempts=Object.entries(progress.attempts||{}).filter(([,attempt])=>attempt?.finished)
        let bestScore=0,lastFinished=0,completed=0
        for(const [rawId,attempt] of attempts){
          const match=String(rawId).match(/^(?:mock-)?(\d+)$/)
          if(!match)continue
          const mock=papers['mock-'+match[1].padStart(2,'0')]
          if(!mock?.questions?.length)continue
          let score=0
          for(const q of mock.questions)
            if(q.answer&&attempt.answers?.[q.id]===q.answer)score++
          completed++
          bestScore=Math.max(bestScore,score)
          lastFinished=Math.max(lastFinished,Number(attempt.finished)||0)
        }
        if(!completed)return null
        const name=String(progress.displayName||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,18)
        return {name:name||'Learner',bestScore,completed,lastFinished,isCurrent:doc.id===id}
      }))
      const ranked=entries.filter(Boolean)
      ranked.sort((a,b)=>b.bestScore-a.bestScore||b.completed-a.completed||a.name.localeCompare(b.name))
      let rank=0,previous=''
      ranked.forEach((row,index)=>{
        const scoreKey=row.bestScore+'/'+row.completed
        if(scoreKey!==previous)rank=index+1
        previous=scoreKey
        row.rank=rank
      })
      const mine=ranked.find(row=>row.isCurrent)
      return [200,{
        total:ranked.length,
        me:mine?{rank:mine.rank,bestScore:mine.bestScore,completed:mine.completed}:null,
        rows:ranked.slice(0,50).map(({name,bestScore,completed,rank,isCurrent})=>({name,bestScore,completed,rank,you:isCurrent}))
      }]
    }
    if(action==='admin'){
      if(!admin)return denied
      if(body.userId){
        if(typeof body.enabled!=='boolean'||body.userId===id||!/^[-\w]{1,128}$/.test(body.userId))return invalid
        await users.doc(body.userId).update({[accessField]:body.enabled,changedAt:now()})
      }
      const [list,paid]=await Promise.all([users.get(),orders(db,env).where('status','==','paid').get()])
      const sales=paid.docs.map(d=>d.data())
      const buyers=new Set(sales.map(s=>s.uid))
      const students=list.docs.map(d=>({id:d.id,email:d.get('email'),premium:d.id===id||(d.get(accessField)??buyers.has(d.id))}))
      return [200,{students,sales}]
    }
    if(action==='bank'){
      const result=bank(body.group,(await entitlement()).premium)
      return result?[200,result]:invalid
    }
    if(action==='create-order'){
      const access=await entitlement()
      if(access.blocked)return denied
      if(access.premium)return fail(409,'Access already active. Refresh the page.')
      if(mode(env)==='live'&&!env.RAZORPAY_WEBHOOK_SECRET)return fail(503,'Live payments require a webhook.')
      const result=await payment(action,body,env,client)
      if(result[0]===200){
        const {order_id,amount}=result[1]
        await orders(db,env).doc(order_id).create({order_id,amount,uid:id,status:'created',created_at:now()})
      }
      return result
    }
    if(action==='verify-payment'){
      const oid=body.razorpay_order_id
      if(typeof oid!=='string'||!/^order_[a-zA-Z0-9]+$/.test(oid))return invalid
      const owned=await orders(db,env).doc(oid).get()
      if(owned.get('uid')!==id)return invalid
      const result=await payment(action,{...body,razorpay_order_id:owned.id},env,client)
      if(result[0]!==200)return result
      await record(db,env,oid,result[1].payment_id,false)
      return (await entitlement()).premium?result:denied
    }
    return invalid
  }}
}

// Transactions allow either checkout or the signed webhook to arrive first.
// A refund marker prevents delayed capture events from restoring access.
async function record(db,env,oid,pid,refund){
  if(!/^pay_[a-zA-Z0-9]+$/.test(pid))return
  const paymentRef=db.collection('cetPayments_'+mode(env)).doc(pid)
  await db.runTransaction(async tx=>{
    const previous=await tx.get(paymentRef)
    const orderId=previous.get('order_id')||oid
    if(!orderId){
      if(refund)tx.set(paymentRef,{refunded:true},{merge:true})
      return
    }
    const ref=orders(db,env).doc(orderId)
    const order=await tx.get(ref)
    if(!order.exists||order.get('status')==='refunded'||(oid&&oid!==orderId))return
    if(order.get('payment_id')&&order.get('payment_id')!==pid)return
    const refunded=refund||!!previous.get('refunded')
    if(!refunded&&order.get('status')==='paid')return
    tx.set(paymentRef,{order_id:orderId,refunded})
    tx.update(ref,{payment_id:pid,status:refunded?'refunded':'paid',paid_at:order.get('paid_at')||now()})
  })
}

export async function webhook(db,env,raw,sig){
  if(!env.RAZORPAY_WEBHOOK_SECRET)return unavailable
  if(typeof raw!=='string'||!/^[a-f0-9]{64}$/i.test(sig||''))return invalid
  const expected=createHmac('sha256',env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest()
  if(!timingSafeEqual(expected,Buffer.from(sig,'hex')))return invalid
  const {event,payload}=JSON.parse(raw)
  const p=payload?.payment?.entity
  if(event==='refund.processed'||event==='payment.refunded'){
    await record(db,env,p?.order_id,payload?.refund?.entity?.payment_id||p?.id,true)
  }else if(event==='payment.captured'){
    if(!p?.order_id||!p.id||p.amount!==10000||p.currency!=='INR'||p.status!=='captured')return invalid
    await record(db,env,p.order_id,p.id,false)
  }
  return [200,{received:true}]
}

export async function dispatch(route,headers,raw,env,services={}){
  try{
    const body=typeof raw==='string'?JSON.parse(raw):raw
    if(!body||typeof body!=='object'||Array.isArray(body))return invalid
    if(route==='account'&&body.action==='config'){
      const {FIREBASE_PROJECT_ID:projectId,FIREBASE_API_KEY:apiKey,FIREBASE_AUTH_DOMAIN:authDomain,FIREBASE_APP_ID:appId}=env
      if(!projectId||!apiKey||!authDomain||!appId)return unavailable
      return [200,{projectId,apiKey,authDomain,appId,emulator:!!emulated(env)}]
    }
    const app=services.identify?null:firebase(env)
    if(!app&&!services.identify)return unavailable
    if(route==='webhook')return await webhook(getFirestore(app),env,raw,headers['x-razorpay-signature'])
    const account=await (services.identify||identify)(app,headers.authorization,env)
    if(!account)return fail(401,'Sign in again to continue.')
    if(route==='coach'){
      if(!(await account.entitlement()).premium)return denied
      return await coach(body,env.GROQ_API_KEY?.trim(),(status,text='',delay)=>[status,text,delay],services.request,{
        openai:env.OPENAI_API_KEY?.trim(),
        gemini:env.GEMINI_API_KEY?.trim()
      })
    }
    if(route==='account'&&!['profile','save','bank','admin','leaderboard'].includes(body.action))return invalid
    return await account.handle(route==='account'?body.action:route,body,services.paymentClient)
  }catch(error){
    if(error instanceof SyntaxError)return invalid
    console.error('CET service error',route,error.code||error.name)
    return fail(500,'Account service unavailable. Try again shortly.')
  }
}
