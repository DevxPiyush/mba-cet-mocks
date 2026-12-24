import {config} from './demo.mjs'
import {createHmac,randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {server} from '../server.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const dir=mkdtempSync(tmpdir()+'/cet-browser-')
writeFileSync(dir+'/test.env',Object.entries({...config,GROQ_API_KEY:'test-only'}).map(([k,v])=>k+'='+v).join('\n'))
const sub=randomUUID(), pid='pay_'+sub.replaceAll('-','')
let order
let calls=0
const app=server(async (_,opts)=>{
  calls++
  if(calls===1)return new Response("",{status:429,headers:{"Retry-After":"3"}})
  const prompt=JSON.parse(opts.body).messages[1].content
  return Response.json({choices:[{message:{content:prompt.includes('Weak')?'Test drill':'Test solution'}}]})
},dir+'/test.env',{
  orders:{create:async data=>(order={...data,id:'order_'+randomUUID().replaceAll('-','')}),fetch:async()=>({...order,status:'paid'})},
  payments:{fetch:async()=>({id:pid,status:'captured',order_id:order.id,amount:10000,currency:'INR'})}
})
app.listen(0,'127.0.0.1')
await once(app,'listening')
const url='http://127.0.0.1:'+app.address().port
const chrome=spawn('google-chrome',['--headless','--disable-gpu','--no-first-run','--remote-debugging-pipe','--user-data-dir='+dir+'/profile'],{stdio:['ignore','ignore','ignore','pipe','pipe']})
let seq=0,buffer='',sessionId
const pending=new Map(),errors=[]
chrome.stdio[4].setEncoding('utf8').on('data',chunk=>{
  const parts=(buffer+chunk).split('\0')
  buffer=parts.pop()
  for(const part of parts){
    const msg=JSON.parse(part)
    if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description)
    pending.get(msg.id)?.(msg)
    pending.delete(msg.id)
  }
})
function command(method,params={}){
  return new Promise((resolve,reject)=>{
    const id=++seq
    const timer=setTimeout(()=>reject(Error('Timeout '+method)),15000)
    pending.set(id,msg=>{
      clearTimeout(timer)
      if(msg.error)reject(Error(msg.error.message))
      else resolve(msg.result)
    })
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
async function js(expression){
  const r=await command('Runtime.evaluate',{expression,userGesture:true,awaitPromise:true,returnByValue:true})
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || expression)
  return r.result.value
}
async function wait(expression){
  for(let i=0;i<300;i++){
    if(await js(expression))return
    await delay(50)
  }
  throw Error(expression+' failed: '+await js('document.body.innerText.slice(0,350)')+errors)
}
async function click(selector){
  const el='document.querySelector('+JSON.stringify(selector)+')'
  await wait('!!'+el+' && !'+el+'.disabled')
  await js(el+'.click()')
}
const action=a=>click('[data-action="'+a+'"]')
const nav=v=>click('[data-view="'+v+'"]')
const has=s=>wait('document.body.innerText.includes('+JSON.stringify(s)+')')
const store='JSON.parse(localStorage.getItem(cet.key))'
async function start(id){
  await click('[data-id="'+id+'"]')
  await click('#agree')
  await action('confirm-start')
  await wait('!!document.fullscreenElement && !!document.querySelector("#timer")')
}
async function submit(){
  await action('submit')
  await action('confirm-submit')
  await wait('!!document.querySelector(".area-grid")')
}
async function reload(){
  await js('cet.flush()')
  await command('Page.reload')
  await delay(250)
  await nav("dashboard")
  await wait('!!document.querySelector(".mockgrid")')
}
async function exerciseBank(){
  const tests=await js('[...Object.keys(sectionalTests), ...papers.manifest.mocks.map(m=>String(m.id)), "practice"]')
  let count=0
  for(const id of tests){
    const practice=id==='practice'
    const sectional=id.includes('-')
    if(sectional){
      await nav('sectionals')
      await click('[data-section="'+id.slice(0,2).toUpperCase()+'"]')
    } else if(practice) { await nav('study'); await nav('practice') }
    if(!practice) await start(id)
    else await wait('!!document.querySelector("[data-action=practice-choose]")')
    const n=await js(`(()=>{
      const id=${JSON.stringify(id)}, practice=id==='practice'
      const qs=(sectionalTests[id] || papers[practice?id:'mock-'+id.padStart(2,'0')]).questions
      for(const [i,q] of qs.entries()){
        const root=document.querySelector('.question-content') || document
        const fail=msg=>{throw Error(id+' Q'+(i+1)+' '+msg)}
        const normalize=s=>s.replace(/\\s+/g,' ').trim()
        const text=document.createElement('div')
        text.innerHTML=examText.html(q.prompt)
        if(normalize(root.querySelector('.question-text')?.textContent||'')!==normalize(text.textContent))fail('stem')
        if(q.contextText&&!root.parentElement.querySelector('.context-text'))fail('missing context')
        const options=[...root.querySelectorAll('[data-option]')]
        if(options.map(b=>b.dataset.option).join('')!==q.options)fail('options')
        for(const btn of options){
          const value=btn.querySelector('.choice-value')
          if(!value?.textContent.trim()&&!value?.querySelector('img'))fail('blank option')
        }
        options.find(b=>b.dataset.option===q.answer).click()
        const selected=document.querySelector('[data-option="'+q.answer+'"]')
        if(!selected.matches('.selected,.good,[aria-checked=true]'))fail('selection')
        if(i+1<qs.length){
          const next=document.querySelector('[data-action="'+(practice?'practice-go':'go')+'"][data-idx="'+(i+1)+'"]')
          if(!next)fail('navigation')
          next.click()
        }
      }
      return qs.length
    })()`)
    if(!practice){
      await submit()
      assert.ok(await js(`Object.keys(${store}.attempts["${id}"].answers).length===${n}`),id)
      await action('review')
      await wait('!!document.querySelector(".resultline")')
      await js(`(()=>{
        for(let i=0;i<${n};i++){
          if(i)document.querySelector('[data-action=go][data-idx="'+i+'"]').click()
          if(!document.querySelector('.resultline.good'))throw Error("Review ${id} "+(i+1))
        }
      })()`)
    }
    count+=n
    console.log('PASS',id,n,'running total',count)
    // Isolate tests in the temporary Chrome profile.
    await js('cet.save({displayName:"Ari",attempts:{}})')
    await reload()
  }
  assert.equal(count,6256)
  assert.deepEqual(errors,[])
}
try{
  const {targetId}=await command('Target.createTarget',{url:'about:blank'})
  sessionId=(await command('Target.attachToTarget',{targetId,flatten:true})).sessionId
  await command('Runtime.enable')
  await command('Page.navigate',{url})
  await wait('!!document.querySelector("#google")')
  const login=buildSync({stdin:{resolveDir:process.cwd(),contents:`
    import {initializeApp} from 'firebase/app'
    import {getAuth,GoogleAuthProvider,connectAuthEmulator,signInWithCredential} from 'firebase/auth'
    const auth=getAuth(initializeApp({projectId:'demo-cet',apiKey:'fake',appId:'demo'}))
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
    window.testLogin=signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify({sub:'${sub}',email:'${sub}@example.com',email_verified:true}))).then(()=>true)
  `},bundle:true,write:false,minify:true}).outputFiles[0].text
  await js(login+';window.testLogin')
  await command('Page.reload')
  await wait('!!document.querySelector("#display-name")')
  assert.equal(await js('document.querySelector("#display-name").value'),"")
  assert.equal(await js('!!document.querySelector(".study-tiles, .learner")'),false)
  for(const name of ["   ","  Ari  "]) {
    await js(`(()=>{const field=document.querySelector("#display-name");field.value=${JSON.stringify(name)};field.dispatchEvent(new Event("input"))})()`)
    assert.equal(await js('document.querySelector(".name-card button").disabled'),!name.trim())
  }
  await click(".name-card button")
  await has("Welcome back, Ari!")
  await js("cet.flush()")
  await command("Page.reload")
  await delay(250)
  await has("Welcome back, Ari!")
  console.log("PASS empty name prompt, whitespace rejection and saved greeting")
  await nav("dashboard")
  await wait('!!document.querySelector(".mockgrid")')
  assert.equal(await js('document.querySelectorAll(".mockcard").length'),21)
  for(const width of [390,1440]){
    await command('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false})
    for(const view of ['study','dashboard']){
      await nav(view)
      assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'),view+' overflow at '+width)
    }
  }
  await command('Emulation.clearDeviceMetricsOverride')
  console.log('PASS study desk, 21 mocks and responsive navigation')
  await js(`(()=>{
    window.Razorpay=class {
      constructor(options){this.options=options}
      on(event,fn){if(event==='payment.failed')this.fail=fn}
      open(){
        if(window.testMode==='cancel')return this.options.modal.ondismiss()
        if(window.testMode==='failed')return this.fail({error:{description:'Test failure'}})
        window.confirmDemo=signature=>this.options.handler({razorpay_payment_id:'${pid}',razorpay_order_id:this.options.order_id,razorpay_signature:signature})
      }
    }
  })()`)
  for(const [mode,message] of [['cancel','Payment cancelled'],['failed','Test failure']]){
    await js('window.testMode='+JSON.stringify(mode))
    await action('checkout')
    await has(message)
  }
  await js("window.testMode='success'")
  await action('checkout')
  await wait('!!window.confirmDemo')
  const sig=createHmac('sha256',config.RAZORPAY_KEY_SECRET).update(order.id+'|'+pid).digest('hex')
  await js('window.confirmDemo('+JSON.stringify(sig)+')')
  await wait('!!document.querySelector(".study-tiles")')
  await nav('dashboard')
  await has('Premium active')
  console.log('PASS simulated Razorpay cancellation, failure and verification')
  if(process.argv.includes('--all')) await exerciseBank()
  const loaded = await js(`(async()=>{
    const paths = new Set()
    for (const test of [...Object.values(papers), ...Object.values(sectionalTests)])
      for (const q of test.questions || [])
        for (const f of [...q.figures || [], ...Object.values(q.choiceFigures || {})])
          paths.add((f.endsWith('.svg')?'add_on/sectional-data/':'dist/')+f)
    const pending = [...paths]
    await Promise.all(Array.from({length:10},async()=>{
      while(pending.length) {
        const img = new Image()
        img.src = pending.pop()
        await img.decode()
        if(!img.naturalWidth || !img.naturalHeight) throw Error(img.src)
      }
    }))
    return paths.size
  })()`)
  console.log('PASS browser decoded '+loaded+' distinct figures')
  await nav('sectionals')
  for(const s of ['QA','VA','LR','AR']){
    await click('[data-section="'+s+'"]')
    assert.equal(await js('document.querySelectorAll(".mockcard").length'),20)
  }
  console.log('PASS 80 sectional cards')
  await click('[data-section=LR]')
  await start('lr-01')
  for (const [number,letter,expected] of [
    [6,'B','30 m east'],[11,'A','In a bustling city square'],[26,'B','NBSLFS'],
    [31,'C','Fahim-Tennis'],[34,'E','Fiscal'],[37,'E','Sister']
  ]) {
    await click('[data-idx="'+(number-1)+'"]')
    const shown=await js(`document.querySelector('[data-option="${letter}"] .choice-value').textContent`)
    assert.equal(shown,expected)
    if(number===11) await has('The forest is outside the city')
    if(number===26) await has('NBSLTF')
    if(number===31) await has('Chintu does not play tennis')
  }
  await click('[data-idx="31"]')
  await wait('document.querySelectorAll(".data-table tbody tr").length===4')
  console.log('PASS LR-01 question text, choices, missing clues and number grid')
  await action('leave')
  await wait('!document.fullscreenElement')
  await nav('sectionals')
  await click('[data-section=VA]')
  await start('va-01')
  const stems=new Set()
  for(let i=0;i<8;i++){
    await click('[data-idx="'+i+'"]')
    const passage=await js('document.querySelector(".reading .context-text").textContent')
    const stem=await js('document.querySelector(".reading .question-text").textContent')
    assert.ok(passage.endsWith('real solutions.') && passage.includes('\n\n'))
    assert.doesNotMatch(passage,/Question No|Explanation:/)
    assert.ok(!stem.includes('The need for regulation to protect the environment gets'))
    stems.add(stem)
    if(i===2) assert.match(stem,/ending the stalemate/)
  }
  assert.equal(stems.size,8)
  await click('[data-idx="25"]')
  const reading = await js('document.querySelector(".context-text").textContent')
  assert.ok(reading.includes('follows:\n\nMost diseases'))
  assert.doesNotMatch(reading,/be low|ecacious|dicult|quar t| +[.,:]/)
  await action('switch-layout')
  await wait('document.body.classList.contains("classic-exam")')
  await action('switch-layout')
  for(const [id,index] of [['va-04',11],['va-05',11],['va-14',37]]){
    const q='sectionalTests["'+id+'"].questions['+index+']'
    assert.equal(await js('('+q+'.prompt.match(/<b>/g)||[]).length'),4)
    if(index===37) assert.equal(await js(q+'.choiceTexts.A'),'full')
  }
  await wait('sectionalTests["va-04"].questions[25].contextText.includes("smoke detectors should be installed")')
  assert.equal(await js('sectionalTests["va-20"].questions[6].prompt'),'With which of the following statements would the author disagree the most?')
  console.log('PASS revision 3 shared passage, distinct stems, layout switching and PDF cleanup')
  await action('leave')
  await wait('!document.fullscreenElement')
  await nav('sectionals')
  await click('[data-section=AR]')
  await start('ar-01')
  await wait('document.querySelector(".exam-diagram")?.naturalWidth>0')
  await click('[data-option=A]')
  await action('flag-next')
  await action('leave')
  await wait('!document.fullscreenElement')
  await reload()
  await nav('sectionals')
  await click('[data-section=AR]')
  await action('resume')
  await wait('!!document.fullscreenElement && !!document.querySelector("#timer")')
  await wait(store+'.attempts["ar-01"].idx===1')
  await submit()
  await has('0/1 correct')
  await action('run-ai')
  await has('continuing in')
  await has('Test drill')
  await action('run-ai')
  await has('Test drill')
  assert.equal(calls,2)
  console.log('PASS fullscreen, answer, flag, pause, reload, resume, submission, analysis and stubbed coach')
  await nav('revision')
  await click('[data-option=A]')
  await action('next-retry')
  await click('[data-option=C]')
  await action('next-retry')
  await has('1 mastered')
  await reload()
  await nav("study")
  await nav('revision')
  await has('1 mastered')
  await click(".backdesk")
  await wait('!!document.querySelector(".study-tiles")')
  await nav("revision")
  await has("1 mastered")
  await nav('history')
  await click('[data-id=ar-01]')
  await has('0/1 correct')
  await action('review')
  await click('[data-idx="6"]')
  await wait('document.querySelector(".option-image")?.naturalWidth>0')
  console.log('PASS revision persistence, original score, history and SVG choices')
  await action('result')
  await nav('dashboard')
  await start('1')
  await click('[data-option=A]')
  await submit()
  await has('1 of 150')
  await js('cet.profile.premium=true')
  await nav('practice')
  const wrong=await js('papers.practice.questions[0].options.split("").find(c=>c!==papers.practice.questions[0].answer)')
  await click('[data-action=practice-choose][data-option="'+wrong+'"]')
  await nav('revision')
  await wait(store+'.practiceAnswers[papers.practice.questions[0].id]==="'+wrong+'"')
  await nav('sectionals')
  await click('[data-section=QA]')
  await start('qa-01')
  for(const n of [13,24,25,28,32,34]){
    await click('[data-idx="'+(n-1)+'"]')
    const text=await js('document.querySelector(".question-text").textContent')
    assert.doesNotMatch(text,/π/)
    if(n===25) assert.match(text,/12.5%/)
    if(n===34) assert.match(text,/10%/)
    assert.equal(await js('Array.from(document.querySelectorAll(".choice-value")).filter(el=>el.textContent.includes("\\n")).length'),0)
  }
  await click('[data-idx="14"]')
  await wait('!!document.querySelector(".reading .context .data-table tbody tr")')
  await js('Date.now=()=>new Date().getTime()+3600000')
  await has('Time expired')
  await wait(store+'.attempts["qa-01"].auto===true')
  assert.deepEqual(errors,[])
  console.log('PASS full mock, extra practice and timed auto-submit (accelerated clock)')
} finally {
  app.close()
  chrome.kill()
  if(chrome.exitCode===null && !chrome.signalCode)await once(chrome,'exit')
  rmSync(dir,{recursive:true,force:true,maxRetries:5})
}
