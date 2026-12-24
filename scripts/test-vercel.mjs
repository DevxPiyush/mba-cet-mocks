import handler from '../api/account.js'
import {config} from './demo.mjs'
import assert from 'node:assert/strict'
const host='mba-cet-mocks.vercel.app'
const headers={host,origin:'https://'+host,'content-type':'application/json'}
async function call(action,body={},overrides={}){
 const res={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},end(text){this.text=text}}
 await handler({headers,method:'POST',body:{action,...body},...overrides},res)
 return res
}
const previous={...process.env}
Object.assign(process.env,{...config,FIREBASE_PROJECT_ID:'demo-cet'})
try{
 const configResult=await call('config')
 assert.equal(configResult.statusCode,200)
 assert.equal(JSON.parse(configResult.text).projectId,'demo-cet')
 assert.equal((await call('profile')).statusCode,401)
 assert.equal((await call('save',{revision:0,progress:{attempts:{}}})).statusCode,401)
 assert.equal((await call('admin')).statusCode,401)
 assert.equal((await call('x',{},{method:'GET'})).statusCode,405)
 assert.equal((await call('config',{},{headers:{...headers,origin:'https://evil.test'}})).statusCode,403)
 delete process.env.FIREBASE_PROJECT_ID
 assert.equal((await call('config')).statusCode,503)
 console.log('Firebase serverless routes passed')
}finally{for(const key of Object.keys(config))delete process.env[key];Object.assign(process.env,previous)}
