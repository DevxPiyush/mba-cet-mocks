import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099')
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8095')
export const config={FIREBASE_PROJECT_ID:'demo-cet',FIREBASE_AUTH_DOMAIN:'demo-cet.firebaseapp.com',
  FIREBASE_APP_ID:'demo',FIREBASE_API_KEY:'fake',RAZORPAY_KEY_ID:'rzp_test_demo',
  RAZORPAY_KEY_SECRET:randomUUID(),RAZORPAY_WEBHOOK_SECRET:randomUUID(),ADMIN_USER_ID:''}
export async function student(sub=randomUUID()){
  const id_token=JSON.stringify({sub,email:sub+'@example.com',email_verified:true})
  const r=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake',
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      postBody:new URLSearchParams({providerId:'google.com',id_token}).toString(),
      requestUri:'http://localhost',returnSecureToken:true})})
  assert.equal(r.status,200)
  const user=await r.json()
  return {uid:user.localId,authorization:'Bearer '+user.idToken}
}
