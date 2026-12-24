import assert from 'node:assert/strict'
import {coach} from '../coach.mjs'

let calls = 0
const invoke = (prompt, model, token='test') => coach({prompt,model},token,(...args)=>args,async()=>{
  calls++
  if (prompt==='limit') return new Response('',{status:429,headers:{'retry-after':'75'}})
  return Response.json({choices:[{message:{content:'ok'}}]}, {headers:{
    'x-ratelimit-remaining-tokens':'20','x-ratelimit-reset-tokens':'1m2.5s'
  }})
})
const [a,b,c] = await Promise.all([invoke('one'),invoke('one'),invoke('two')])
assert.equal(calls,1)
assert.deepEqual(a,[200,'ok',63])
assert.deepEqual(b,a)
assert.equal(c[0],429)
assert.equal((await invoke('three'))[0],429)
assert.equal(calls,1)
const other = 'openai/gpt-oss-20b'
assert.deepEqual(await invoke('limit',other),[429,'75'])
assert.equal((await invoke('later',other))[0],429)
assert.equal(calls,2)
assert.equal((await invoke('one',other,'another'))[0],200)
assert.equal(calls,3)
console.log('PASS concurrent duplicates, reset durations, cooldowns and model isolation')
