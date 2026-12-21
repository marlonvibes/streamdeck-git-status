const http = require('node:http')
const {randomBytes} = require('node:crypto')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const {commits,patches} = require('./status')

// Only the plugin can create a session. The browser never supplies a repository or a path.
function reviews(open) {
  const sessions = new Map()
  const assets = new Map([['/','text/html'],['/app.js','text/javascript'],['/style.css','text/css']])
  let origin, listening
  const server = http.createServer(async (req,res)=>{
    const end = (code,body='',type='text/plain')=>{
      res.writeHead(code,{'Content-Type':type+'; charset=utf-8'})
      res.end(body)
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    if ('http://'+req.headers.host!==origin || req.method!=='GET' ||
        (req.headers.origin && req.headers.origin!==origin)) return end(403)
    try {
      if (assets.has(req.url)) {
        const file = req.url==='/'?'index.html':req.url.slice(1)
        return end(200,readFileSync(join(__dirname,'review',file)),assets.get(req.url))
      }
      const session=sessions.get(req.headers['x-review'])
      if (!session) return end(403)
      if (req.url==='/events') {
        res.writeHead(200,{'Content-Type':'application/x-ndjson'})
        session.clients.add(res)
        res.on('close',()=>session.clients.delete(res))
        res.write(session.line)
        return
      }
      const match=req.url.match(/^\/diff\/(\d+)\/(\d+)$/)
      if (!match || Number(match[1])!==session.version) return end(409)
      const file=session.files[Number(match[2])]
      if (!file) return end(404)
      const result=await patches(session.cwd,file)
      end(200,JSON.stringify(result),'application/json')
    } catch { end(422) }
  })
  function listen() {
    if (!listening) listening=new Promise((resolve,reject)=>{
      server.once('error',reject)
      server.listen(0,'127.0.0.1',()=>{
        origin='http://127.0.0.1:'+server.address().port
        resolve()
      })
    })
    return listening
  }
  function forget(key) {
    const session=sessions.get(key.token)
    if (!session) return
    sessions.delete(key.token)
    for (const res of session.clients) res.end()
  }
  async function show(key,cwd,data,current) {
    const pending=await commits(cwd,data).catch(()=>null)
    if (!current()) return
    await listen()
    if (!current()) return
    if (!key.token) key.token=randomBytes(32).toString('hex')
    let session=sessions.get(key.token)
    if (!session) {
      session={cwd,clients:new Set(),version:0,lastOpened:0}
      sessions.set(key.token,session)
    }
    session.files=data.files
    session.line=JSON.stringify({...data,pending,version:++session.version,time:Date.now()})+'\n'
    for (const res of session.clients) res.write(session.line)
    if (!session.clients.size && Date.now()-session.lastOpened>2000) {
      session.lastOpened=Date.now()
      open(origin+'/#'+key.token)
    }
  }
  function close() {
    for (const token of sessions.keys()) forget({token})
    server.close()
    server.closeAllConnections()
  }
  return {show,forget,close}
}
module.exports={reviews}
