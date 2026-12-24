module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  const reply = (status, text = '', delay) => {
    if (status === 429) res.setHeader('Retry-After', text)
    if (delay) res.setHeader('X-Coach-Wait', delay)
    res.statusCode = status
    res.end(text)
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return reply(405)
  }
  if (!req.headers.host || req.headers.origin !== 'https://' + req.headers.host) return reply(403)
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415)
  const { coach } = await import('../coach.mjs')
  return coach(req.body, process.env.GROQ_API_KEY?.trim(), reply)
}
