import {dispatch} from './accounts.mjs'
export async function routeApi(route,req,res,env,origin,services){
  const json=(status,body)=>{
    res.statusCode=status
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(body))
  }
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST'){
    res.setHeader('Allow','POST')
    return json(405,{error:'POST required.'})
  }
  if(route!=='webhook'&&(!req.headers.host||!/^https?:\/\//.test(origin||'')||req.headers.origin!==origin))
    return json(403,{error:'Invalid origin.'})
  if(req.headers['content-type']?.split(';')[0]!=='application/json')
    return json(415,{error:'JSON required.'})
  let raw=req.body
  if(raw===undefined){
    try{
      raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        raw+=chunk
        if(raw.length>3000000)return json(413,{error:'Request too large.'})
      }
    }catch{return json(400,{error:'Invalid body.'})}
  }
  if(Buffer.isBuffer(raw))raw=raw.toString('utf8')
  const [status,result,delay]=await dispatch(route,req.headers,raw,env,services)
  if(status===429)res.setHeader('Retry-After',result)
  if(delay)res.setHeader('X-Coach-Wait',delay)
  if(typeof result!=='string')return json(status,result)
  res.setHeader('Content-Type','text/plain; charset=utf-8')
  res.statusCode=status
  res.end(result)
}
