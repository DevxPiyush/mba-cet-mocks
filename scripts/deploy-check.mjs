import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
const config=JSON.parse(readFileSync('vercel.json'))
for(const route of ['account','create-order','verify-payment']){
 assert.ok(config.functions['api/'+route+'.js'])
 assert.match(readFileSync('api/'+route+'.js','utf8'),/routeApi/)
}
assert.ok(config.functions['api/webhook.mjs'])
assert.ok(config.functions['api/coach.js'])
assert.ok(existsSync('api/health.js'))
for(const file of ['auth.js','app.js','index.html','style.css','study.svg','dist/figures'])
 assert.ok(existsSync('public/'+file),'missing public/'+file)
for(const file of ['papers.js','sectionals.js'])
 assert.ok(!existsSync('public/'+file),'Question bank leaked into public/'+file)
const env={...process.env,...(await import('node:fs')).readFileSync('.env','utf8').split(/\r?\n/).filter(x=>x.includes('=')).reduce((a,line)=>{const i=line.indexOf('=');a[line.slice(0,i)]=line.slice(i+1);return a},{})}
for(const key of ['FIREBASE_PROJECT_ID','FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_APP_ID','FIREBASE_CLIENT_EMAIL','FIREBASE_PRIVATE_KEY','RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET'])
 assert.ok(env[key]||key==='RAZORPAY_WEBHOOK_SECRET',key+' missing from deployment environment')
assert.ok(!readFileSync('public/auth.js','utf8').includes(env.FIREBASE_PRIVATE_KEY||'not-present'))
console.log('PASS deployment routes, private bank assets and environment checks')
