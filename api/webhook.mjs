import {routeApi} from '../routes.mjs'
export const config={api:{bodyParser:false}}
export default function handler(req,res){
  return routeApi('webhook',req,res,process.env,null)
}
