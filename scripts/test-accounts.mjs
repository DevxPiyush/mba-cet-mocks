import {dispatch} from '../accounts.mjs'
import {config,student} from './demo.mjs'
import {createHmac,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const sub=randomUUID(),a=await student(sub),b=await student(),admin=await student()
config.ADMIN_USER_ID=admin.uid
let order
const id=randomUUID().replaceAll('-',''),oid='order_'+id,pid='pay_'+id
const api={orders:{create:async data=>(order={...data,id:oid}),fetch:async()=>({...order,status:'paid'})},
 payments:{fetch:async()=>({id:pid,status:'captured',order_id:oid,amount:10000,currency:'INR'})}}
const invoke=(who,action,body={},env=config)=>dispatch(['create-order','verify-payment','coach'].includes(action)?action:'account',who,{action,...body},env,{paymentClient:api})
const profile=async who=>(await invoke(who,'profile'))[1]
assert.equal((await invoke({},'profile'))[0],401)
for(const who of [a,b,admin])assert.equal((await profile(who)).id,who.uid)
assert.equal((await profile(a)).premium,false)
assert.equal((await invoke(a,'admin'))[0],403)
assert.equal((await invoke(a,'coach'))[0],403)
assert.equal((await invoke(a,'bank',{group:'full'}))[1]['mock-02'],undefined)
assert.equal((await invoke(a,'bank',{group:'lr'}))[1]['lr-02'].questions.length,0)
const state={revision:0,progress:{displayName:'Demo',attempts:{},premium:true}}
assert.equal((await invoke(a,'save',state))[0],200)
assert.equal((await invoke(a,'save',state))[0],409)
assert.deepEqual((await profile(await student(sub))).progress,state.progress)
assert.equal((await profile(a)).premium,false)
assert.equal((await invoke(a,'create-order'))[0],200)
const fields={razorpay_order_id:oid,razorpay_payment_id:pid,razorpay_signature:createHmac('sha256',config.RAZORPAY_KEY_SECRET).update(oid+'|'+pid).digest('hex')}
assert.equal((await invoke(b,'verify-payment',fields))[0],400)
assert.equal((await invoke(a,'verify-payment',fields))[0],200)
assert.equal((await profile(a)).premium,true)
assert.equal((await profile(b)).premium,false)
assert.equal((await invoke(a,'profile',{},{...config,RAZORPAY_KEY_ID:'rzp_live_fake'}))[1].premium,false)
assert.equal((await invoke(a,'bank',{group:'full'}))[1]['mock-02'].questions.length,150)
async function event(name,valid=true){
 const body=JSON.stringify({event:name,payload:{payment:{entity:await api.payments.fetch()}}})
 const sig=createHmac('sha256',config.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex')
 return dispatch('webhook',{'x-razorpay-signature':valid?sig:'0'.repeat(64)},body,config)
}
assert.equal((await event('payment.captured'))[0],200)
assert.equal((await event('refund.processed',false))[0],400)
assert.equal((await profile(a)).history.length,1)
assert.equal((await event('refund.processed'))[0],200)
await event('payment.captured')
assert.equal((await profile(a)).premium,false)
for(const enabled of [true,false]){
 assert.equal((await invoke(admin,'admin',{userId:b.uid,enabled}))[0],200)
 assert.equal((await profile(b)).premium,enabled)
}
console.log('PASS accounts, sync conflicts, locked bank, order ownership, capture, refunds, admin and environment isolation')
