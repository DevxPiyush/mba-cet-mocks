import {config} from './demo.mjs'
import {server} from '../server.mjs'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
const dir=mkdtempSync(tmpdir()+'/cet-'),file=dir+'/.env'
let selected
let status=200,called=false
const app=server(async (url,opts)=>{
 selected=JSON.parse(opts.body).model
 called=opts.headers.Authorization==='Bearer test-only'&&JSON.parse(opts.body).messages[1].content==='test prompt'&&url==='https://api.groq.com/openai/v1/chat/completions'
 return Response.json({choices:[{message:{content:'Plan'}}]},{status})
},file,undefined,async()=>({id:'coach',entitlement:async()=>({premium:true})}))
writeFileSync(file,Object.entries({...config,GROQ_API_KEY:''}).map(([k,v])=>k+'='+v).join('\n'))
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve))
try{
 const origin='http://localhost:'+app.address().port
 const post=(source=origin,model)=>fetch(origin+'/api/coach',{method:'POST',headers:{origin:source,'Content-Type':'application/json'},body:JSON.stringify({prompt:'test prompt',model})})
 assert.equal((await fetch(origin+'/.env')).status,404)
 assert.equal((await post()).status,503)
 writeFileSync(file,Object.entries({...config,GROQ_API_KEY:'test-only'}).map(([k,v])=>k+'='+v).join('\n'))
 assert.equal((await post('https://example.org')).status,403)
 assert.equal(await (await fetch(origin+'/api/coach',{method:'POST',headers:{origin,'Content-Type':'application/json',Authorization:'Bearer test-only'},body:JSON.stringify({prompt:'test prompt'})})).text(),'Plan')
 assert.ok(called)
 assert.equal(selected,'qwen/qwen3.8-27b')
 for(const model of ['openai/gpt-oss-120b','openai/gpt-oss-20b']){
   assert.equal((await fetch(origin+'/api/coach',{method:'POST',headers:{origin,'Content-Type':'application/json',Authorization:'Bearer test-only'},body:JSON.stringify({prompt:'test prompt',model})})).status,200)
   assert.equal(selected,model)
 }
 assert.equal((await fetch(origin+'/api/coach',{method:'POST',headers:{origin,'Content-Type':'application/json',Authorization:'Bearer test-only'},body:JSON.stringify({prompt:'test prompt',model:'unknown'})})).status,400)
 for(status of [401,413,502,429])assert.equal((await fetch(origin+'/api/coach',{method:'POST',headers:{origin,'Content-Type':'application/json',Authorization:'Bearer test-only'},body:JSON.stringify({prompt:'test prompt'})})).status,status)
 console.log('Coach integration checks passed')
}finally{app.close();unlinkSync(file);rmdirSync(dir)}
