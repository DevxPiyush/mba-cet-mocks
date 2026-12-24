module.exports = async function handler(req,res) {
  const {routeApi} = await import('../routes.mjs')
  return routeApi('verify-payment',req,res,process.env,'https://'+req.headers.host)
}
