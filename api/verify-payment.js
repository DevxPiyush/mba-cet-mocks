import {routeApi} from '../routes.mjs'
export default async function handler(req,res) {
  return routeApi('verify-payment',req,res,process.env,'https://'+req.headers.host)
}
