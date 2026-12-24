import {coach} from './coach.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {readFile} from 'node:fs/promises'

export function server(request=fetch, envFile=new URL('.env',import.meta.url)){
 return createServer(async (req,res)=>{
   const reply=(code,body='',type='text/plain')=>{
     res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'})
     res.end(body)
   }
   const host='127.0.0.1:'+req.socket.localPort
   if(req.headers.host!==host)return reply(403)
   const path=req.url.split('?')[0]
   if(path!=='/api/coach'){
     const file=path==='/'?'index.html':path.slice(1)
     if(!/^((app|papers|sectionals|question-text)\.js|study\.svg|style\.css|index\.html|add_on\/sectional-data\/figures\/[a-f0-9]+\.svg|dist\/figures\/[\w-]+\.webp)$/.test(file))return reply(404)
     try{
       const body=await readFile(new URL(file,import.meta.url))
       return reply(200,body,({svg:"image/svg+xml",js:'text/javascript',css:'text/css',html:'text/html',webp:'image/webp'})[file.split('.').pop()])
     }catch{return reply(404)}
   }
   if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return reply(403)
   let token
   try{token=parseEnv(readFileSync(envFile,'utf8')).GROQ_API_KEY?.trim()}catch{}
   let data=''
   try{
     req.setEncoding('utf8')
     for await(const chunk of req){
       data+=chunk
       if(data.length>100000)return reply(413)
     }
   }catch{return reply(400)}
   return coach(data,token,(status,text,delay)=>{
     if(status===429)res.setHeader('Retry-After',text)
     if(delay)res.setHeader('X-Coach-Wait',delay)
     reply(status,text)
   },request)

 })
}
if(import.meta.main)server().listen(8080,'127.0.0.1',()=>console.log('http://127.0.0.1:8080'))
