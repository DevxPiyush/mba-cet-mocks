import {server} from '../server.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'

const dir=mkdtempSync(tmpdir()+'/cet-browser-')
writeFileSync(dir+'/test.env','GROQ_API_KEY=test-only')
const app=server(async (_,opts)=>{
  const prompt=JSON.parse(opts.body).messages[1].content
  return Response.json({choices:[{message:{content:prompt.includes('Weak')?'Test drill':'Test solution'}}]})
},dir+'/test.env')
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
  for(let i=0;i<100;i++){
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
const store='JSON.parse(localStorage.getItem("cet150-mocklab-verified-v4"))'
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
  await command('Page.reload')
  await delay(250)
  await wait('!!document.querySelector(".mockgrid")')
}
try{
  const {targetId}=await command('Target.createTarget',{url:'about:blank'})
  sessionId=(await command('Target.attachToTarget',{targetId,flatten:true})).sessionId
  await command('Runtime.enable')
  await command('Page.navigate',{url})
  await wait('!!document.querySelector(".mockgrid")')
  await nav('sectionals')
  for(const s of ['QA','VA','LR','AR']){
    await click('[data-section="'+s+'"]')
    assert.equal(await js('document.querySelectorAll(".mockcard").length'),20)
  }
  console.log('PASS 80 sectional cards')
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
  await has('Test drill')
  console.log('PASS fullscreen, answer, flag, pause, reload, resume, submission, analysis and stubbed coach')
  await nav('revision')
  await click('[data-option=A]')
  await action('next-retry')
  await click('[data-option=C]')
  await action('next-retry')
  await has('1 mastered')
  await reload()
  await nav('revision')
  await has('1 mastered')
  await nav('history')
  await click('[data-id=ar-01]')
  await has('0/1 correct')
  await action('review')
  await click('[data-idx="3"]')
  await wait('document.querySelector(".option-image")?.naturalWidth>0')
  console.log('PASS revision persistence, original score, history and SVG choices')
  await action('result')
  await nav('dashboard')
  await start('1')
  await click('[data-option=A]')
  await submit()
  await has('1 of 150')
  await nav('practice')
  const wrong=await js('papers.practice.questions[0].options.split("").find(c=>c!==papers.practice.questions[0].answer)')
  await click('[data-action=practice-choose][data-option="'+wrong+'"]')
  await nav('revision')
  await wait(store+'.practiceAnswers[papers.practice.questions[0].id]==="'+wrong+'"')
  await nav('sectionals')
  await click('[data-section=QA]')
  await start('qa-01')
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
