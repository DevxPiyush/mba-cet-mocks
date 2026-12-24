import {initializeApp} from 'firebase/app'
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged,connectAuthEmulator,signOut} from 'firebase/auth'

const root=document.querySelector('#app')
let client, profile, timer, saving, pending, conflict=false
const cacheKey=()=> 'cet150-mocklab-verified-v4:'+profile.id

async function authorized(url,options){
  const session=client.currentUser
  if(!session || (profile && session.uid!==profile.id))throw Error('Sign in again.')
  return fetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+await session.getIdToken()}})
}
async function account(action,details={}){
  const post=action==='config'?fetch:authorized
  const res=await post('/api/account',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,...details})})
  const result=await res.json().catch(()=>null)
  if(!res.ok||!result){
    const error=Error(result?.error||(location.port==='5500'?'Start the app with node server.mjs, then open http://localhost:8080. Live Server cannot run the sign-in or payment backend.':'Account API unavailable. Check the serverless deployment and try again.'))
    error.status=res.status
    throw error
  }
  return result
}

function warn(text){
  const notice=document.querySelector('#sync-warning')
  notice.textContent=text
  notice.hidden=!text
}
function persist(snapshot){
  try{localStorage.setItem(cacheKey()+':pending',JSON.stringify({revision:profile.revision,progress:snapshot}))}catch{}
}
function save(state){
  pending=JSON.parse(JSON.stringify(state))
  persist(pending)
  clearTimeout(timer)
  if(!conflict)timer=setTimeout(flush,600)
}
async function flush(){
  clearTimeout(timer)
  if(saving)return saving
  if(conflict)return false
  saving=(async()=>{
    while(pending){
      const progress=pending
      pending=null
      try{
        const row=await account('save',{progress,revision:profile.revision})
        profile.revision=row.revision
        if(pending)persist(pending)
        else try{localStorage.removeItem(cacheKey()+':pending')}catch{}
        warn('')
      }catch(error){
        pending ||= progress
        conflict=error.status===409
        warn(conflict?error.message:'Cloud save paused. Reconnect to sync your progress.')
        if(!conflict)timer=setTimeout(flush,15000)
        return false
      }
    }
    return true
  })()
  try{return await saving}finally{saving=null}
}
function login(message=''){
  root.innerHTML=`<main class="study"><section class="name-card">
    <strong>✎ CET 150</strong><h1>Your study desk</h1>
    <div>Try a full mock and four sectional tests for free. Unlock the complete collection for ₹100.</div>
    <button class="primary" id="google">Continue with Google</button>
    <small role="status"></small></section></main>`
  const status=root.querySelector('[role=status]')
  status.textContent=message
  root.querySelector('#google').onclick=async()=>{
    try{
      status.textContent='Opening Google sign-in…'
      await signInWithPopup(client,new GoogleAuthProvider())
      location.reload()
    }catch(error){status.textContent=error.message}
  }
}
async function logout(){
  if(!await flush()&&!confirm('Some progress is unsynced. Sign out anyway?'))return
  await signOut(client)
  location.replace('/')
}
async function boot(){
  const config=await account('config')
  client=getAuth(initializeApp(config))
  if(config.emulator){connectAuthEmulator(client,'http://127.0.0.1:9099',{disableWarnings:true});client.useDeviceLanguage()}
  await client.authStateReady()
  const user=client.currentUser
  if(!user)return login()
  profile=await account('profile')
  if(profile.id!==user.uid)throw Error('Please sign in again.')
  onAuthStateChanged(client,next=>{
    if(!next||next.uid!==profile.id)location.replace('/')
  })
  const groups=await Promise.all(['full','lr','qa','va','ar'].map(group=>account('bank',{group})))
  window.papers=groups.shift()
  window.sectionalTests=Object.assign({},...groups)
  let state=profile.progress
  try{
    const dirty=JSON.parse(localStorage.getItem(cacheKey()+':pending'))
    if(dirty?.revision===profile.revision && dirty.progress)state=dirty.progress
    localStorage.setItem(cacheKey(),JSON.stringify(state))
  }catch{}
  window.cet={profile,account,authorized,state,save,flush,logout,key:cacheKey()}
  window.addEventListener('online',flush)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
  const script=document.createElement('script')
  script.src='/app.js?v=14'
  document.body.append(script)
}
boot().catch(error=>{
  root.innerHTML='<main class="study"><section class="name-card"><strong>CET 150</strong><h1>Couldn’t open your desk</h1><p></p><button class="primary">Try again</button><button class="secondary">Sign out</button></section></main>'
  root.querySelector('p').textContent=error.message
  root.querySelector('.primary').onclick=()=>location.reload()
  root.querySelector('.secondary').onclick=async()=>{if(client)await signOut(client);location.replace('/')}
})
