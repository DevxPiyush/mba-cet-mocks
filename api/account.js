import {routeApi} from '../routes.mjs'
export default async function handler(req,res) {
  return routeApi('account',req,res,process.env,'https://'+req.headers.host)
}
