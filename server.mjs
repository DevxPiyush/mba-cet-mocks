import {routeApi} from './routes.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {readFile} from 'node:fs/promises'

export function server(request=fetch, envFile=new URL('.env',import.meta.url),paymentClient,identify){
 return createServer(async (req,res)=>{
   const reply=(code,body='',type='text/plain')=>{
     res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'})
     res.end(body)
   }
   const host=(req.headers.host?.startsWith('localhost:')?'localhost':'127.0.0.1')+':'+req.socket.localPort
   if(req.headers.host!==host)return reply(403)
   const path=req.url.split('?')[0]
   const checkout = ['/api/account','/api/create-order','/api/verify-payment','/api/webhook'].includes(path)
   if(!checkout && path!=='/api/coach'){
     const file=path==='/'?'index.html':path.slice(1)
     if(!/^((app|auth|question-text)\.js|study\.svg|style\.css|index\.html|add_on\/sectional-data\/figures\/[a-f0-9]+\.svg|dist\/figures\/[\w-]+\.webp)$/.test(file))return reply(404)
     try{
       const body=await readFile(new URL('public/'+file,import.meta.url))
       return reply(200,body,({svg:"image/svg+xml",js:'text/javascript',css:'text/css',html:'text/html',webp:'image/webp'})[file.split('.').pop()])
     }catch{return reply(404)}
   }
   let env={}
   try{env=parseEnv(readFileSync(envFile,'utf8'))}catch{}
   return routeApi(path.slice(5),req,res,{...process.env,...env},'http://'+host,{request,paymentClient,identify})
 })
}
if(import.meta.main)server().listen(8080,'127.0.0.1',()=>console.log('http://localhost:8080'))
