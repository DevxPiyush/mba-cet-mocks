import {strict as assert} from 'node:assert'
import {createHmac,randomUUID} from 'node:crypto'
import {payment} from '../payments.mjs'
import {server} from '../server.mjs'
import {once} from 'node:events'
import {writeFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
const env={RAZORPAY_KEY_ID:'test',RAZORPAY_KEY_SECRET:randomUUID()}
let order, status='captured'
const api={
  orders:{
    create:async data=>(order={...data,id:'order_123'}),
    fetch:async()=>({...order,status:'paid'})
  },
  payments:{fetch:async id=>({id,order_id:order.id,status,amount:10000,currency:'INR'})}
}
for(const amount of [0,99,100,10001,'10000'])
  assert.equal((await payment('create-order',{amount},env,api))[0],400)
order=undefined
assert.equal((await payment('create-order',{},env,api))[0],200)
const fields={razorpay_order_id:order.id,razorpay_payment_id:'pay_123',
  razorpay_signature:createHmac('sha256',env.RAZORPAY_KEY_SECRET).update('order_123|pay_123').digest('hex')}
for(const data of [{},{...fields,razorpay_payment_id:'pay_222'},{...fields,razorpay_signature:'0'.repeat(64)}])
  assert.equal((await payment('verify-payment',data,env,api))[0],400)
assert.equal((await payment('verify-payment',fields,env,api))[0],200)
status='authorized'
assert.equal((await payment('verify-payment',fields,env,api))[0],409)
order.amount=99
assert.equal((await payment('verify-payment',fields,env,api))[0],400)
for(const statusCode of [401,500])
 assert.equal((await payment('create-order',{},env,{orders:{create(){throw {statusCode}}}}))[0],statusCode)
console.log('PASS Razorpay amount, signature, capture and API error checks')
