import handler from '../api/coach.js'
import assert from 'node:assert/strict'
const host='mba-cet-mocks.vercel.app'
const headers={host,origin:'https://'+host,'content-type':'application/json'}
const body={model:'openai/gpt-oss-120b',prompt:'test'}
async function call(overrides={}){
 const res={setHeader(){},end(text){this.text=text}}
 await handler({headers,method:'POST',body,...overrides},res)
 return res
}
delete process.env.GROQ_API_KEY
assert.equal((await call()).statusCode,503)
process.env.GROQ_API_KEY='test-only'
global.fetch=async(url,options)=>{
 assert.deepEqual(JSON.parse(options.body).model,body.model)
 return Response.json({choices:[{message:{content:'Plan'}}]})
}
assert.equal((await call({method:'GET'})).statusCode,405)
assert.equal((await call({headers:{...headers,origin:'https://example.org'}})).statusCode,403)
assert.equal((await call({body:{...body,model:'unsupported'}})).statusCode,400)
const report=await call()
assert.equal(report.statusCode,200)
assert.equal(report.text,'Plan')
console.log('Vercel handler tests passed')
