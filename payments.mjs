import Razorpay from 'razorpay'
import {createHmac, randomUUID, timingSafeEqual} from 'node:crypto'

const amount = 10000, currency = 'INR'
const invalid = [400,{error:'Invalid checkout details.'}]
const orderId = /^order_[a-zA-Z0-9]+$/
const paymentId = /^pay_[a-zA-Z0-9]+$/

export async function payment(action, body, env, client) {
  const key_id = env.RAZORPAY_KEY_ID?.trim()
  const key_secret = env.RAZORPAY_KEY_SECRET?.trim()
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid
  if (!key_id || !key_secret) return [503,{error:'Payments are not configured.'}]
  try {
    const api = client || new Razorpay({key_id,key_secret})
    if (action === 'create-order') {
      const requested = body.amount === undefined ? amount : body.amount
      if (!Number.isSafeInteger(requested) || requested < 100 || requested !== amount ||
          (body.currency !== undefined && body.currency !== currency)) return invalid
      const receipt = 'cet_' + randomUUID()
      const order = await api.orders.create({amount,currency,receipt})
      if (!orderId.test(order.id) || order.amount !== amount || order.currency !== currency)
        throw Error('Unexpected order')
      return [200,{order_id:order.id,amount,currency,key_id}]
    }

    const {razorpay_payment_id:pid,razorpay_order_id:oid,razorpay_signature:sig} = body
    if (action !== 'verify-payment' || typeof pid !== 'string' || !paymentId.test(pid) ||
        typeof oid !== 'string' || !orderId.test(oid) ||
        typeof sig !== 'string' || !/^[a-f0-9]{64}$/i.test(sig)) return invalid
    const expected = createHmac('sha256',key_secret).update(oid+'|'+pid).digest()
    if (!timingSafeEqual(expected,Buffer.from(sig,'hex'))) return invalid

    // Check the merchant's original order and capture before reporting success.
    const [order,paid] = await Promise.all([api.orders.fetch(oid),api.payments.fetch(pid)])
    if (order.id !== oid || !/^cet_[a-f0-9-]{36}$/.test(order.receipt) ||
        paid.id !== pid || paid.order_id !== order.id ||
        [order,paid].some(item=>item.amount !== amount || item.currency !== currency)) return invalid
    if (paid.status !== 'captured' || order.status !== 'paid' || paid.amount_refunded > 0)
      return [409,{error:'Payment is not confirmed. Check its status before paying again.'}]
    return [200,{success:true,payment_id:pid}]
  } catch (error) {
    if (error?.statusCode === 401 || error?.response?.status === 401)
      return [401,{error:'Razorpay authentication failed.'}]
    return [500,{error:'Unable to contact Razorpay. Please try again.'}]
  }
}
