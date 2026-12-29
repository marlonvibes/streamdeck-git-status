const http = require('node:http')
const {randomBytes} = require('node:crypto')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const {patches} = require('./status')

// Only the plugin can create a session. The browser never supplies a repository or a path.
const {incoming,incomingPatch,pull}=require('./incoming')
const {outgoing,changedFiles,outgoingPatch}=require('./outgoing')
function reviews(open,refresh,idleMs=60000) {
  const clients=new Set()
  let secret, idle, lastOpened=0, active, newestPress=0, stopped=false
  const send=message=>{
    for (const client of clients) client.write(JSON.stringify(message)+'\n')
  }
  function armIdle() {
    clearTimeout(idle)
    if (!clients.size && listening && !stopped) idle=setTimeout(shutdown,idleMs)
  }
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
    if ('http://'+req.headers.host!==origin ||
        (req.headers.origin && req.headers.origin!==origin)) return end(403)
    try {
      const authorized=secret && req.headers['x-review']===secret
      const session=authorized && sessions.get(req.headers['x-tab'])
      if (req.method==='POST') {
        if (!session || req.headers.origin!==origin || !refresh) return end(403)
        const action=req.url.match(/^\/(pull|fetch|close)\/(\d+)$/)
        if (!action || Number(action[2])!==session.version || session.busy || !clients.size) return end(409)
        if (action[1]==='close') {
          forget(session.key)
          return end(200)
        }
        const version=session.version
        const current=()=>session.version===version && sessions.get(session.id)===session && clients.size>0
        session.busy=true
        let error=''
        try {
          if (action[1]==='pull') {
            try { await pull(session.cwd,session.review,current) }
            catch (e) {
              error=e.code ? 'Git stopped the update. Check your working tree.' : e.message
            }
          }
          if (current()) await refresh(session.key,current,action[1]==='fetch' || !!error)
          return end(error?409:200,error || (action[1]==='pull'?'Fast-forward complete.':''))
        } finally { session.busy=false }
      }
      if (req.method!=='GET') return end(405)
      if (assets.has(req.url)) {
        const file = req.url==='/'?'index.html':req.url.slice(1)
        return end(200,readFileSync(join(__dirname,'review',file)),assets.get(req.url))
      }
      if (!authorized) return end(403)
      if (req.url==='/events') {
        clearTimeout(idle)
        clients.add(res)
        res.on('close',()=>{
          clients.delete(res)
          if (!clients.size) {
            lastOpened=0
            armIdle()
          }
        })
        res.writeHead(200,{'Content-Type':'application/x-ndjson'})
        res.write(JSON.stringify({type:'init',tabs:Array.from(sessions.values(),s=>s.snapshot),active})+'\n')
        return
      }
      if (!session) return end(403)
      const match=req.url.match(/^\/(diff|incoming|outgoing|commit)\/(\d+)\/(\d+)(?:\/(\d+))?$/)
      if (!match || Number(match[2])!==session.version) return end(409)
      const [,kind,,index,item]=match
      const {cwd,review,pending}=session
      let result
      if (kind==='commit') {
        const entry=pending.entries[Number(index)]
        if (!entry) return end(404)
        if (item===undefined) {
          entry.files??=await changedFiles(cwd,[entry.oid])
          result={files:entry.files}
        } else {
          const file=entry.files?.[Number(item)]
          if (!file) return end(404)
          result=await outgoingPatch(cwd,pending,file,entry)
        }
      } else {
        if (item!==undefined) return end(409)
        const files={diff:session.files,incoming:review.files,outgoing:pending.files}
        const file=files[kind]?.[Number(index)]
        if (!file) return end(404)
        if (kind==='outgoing') result=await outgoingPatch(cwd,pending,file)
        else if (kind==='incoming') result=await incomingPatch(cwd,review,file)
        else result=await patches(cwd,file)
      }
      if (sessions.get(session.id)!==session || session.version!==Number(match[2])) return end(409)
      end(200,JSON.stringify(result),'application/json')
    } catch { end(422) }
  })
  function listen() {
    if (!listening) listening=new Promise((resolve,reject)=>{
      secret=randomBytes(32).toString('hex')
      server.once('error',reject)
      server.listen(0,'127.0.0.1',()=>{
        server.off('error',reject)
        origin='http://127.0.0.1:'+server.address().port
        resolve()
      })
    }).catch(error=>{ listening=null; throw error })
    return listening
  }
  // Request the window before a queued or slow remote fetch. Only a physical
  // review gesture may request it, never a timer or a completed background job.
  async function reveal(current) {
    if (stopped || !current()) return
    await listen()
    armIdle()
    if (stopped || !current()) return
    if (clients.size) {
      send({type:'focus'})
    } else if (Date.now()-lastOpened>5000) {
      lastOpened=Date.now()
      open(origin+'/#'+secret)
    }
  }
  function forget(key) {
    if (!sessions.delete(key.tabId)) return
    if (active===key.tabId) active=Array.from(sessions.keys()).at(-1)
    send({type:'remove',id:key.tabId})
  }
  function update(key,data) {
    const session=sessions.get(key.tabId)
    if (!session) return
    session.snapshot.indicator={color:data.color,text:data.text,detail:data.detail}
    send({type:'status',id:key.tabId,...session.snapshot.indicator})
  }
  async function show(key,cwd,data,current,order=newestPress+1) {
    const review=await incoming(cwd,data).catch(()=>({reason:'Cannot compare this upstream. Check its history and tracking settings.'}))
    const pending=await outgoing(cwd,data,review)
    if (!current() || stopped) return
    await listen()
    armIdle()
    if (!current() || stopped) return
    let session=sessions.get(key.tabId)
    if (!session) {
      if (!order) return
      key.tabId=randomBytes(16).toString('hex')
      session={id:key.tabId,key,cwd,version:0}
      sessions.set(session.id,session)
    }
    session.review=review
    session.pending=pending
    const {entries,files,reason,pin}=review
    session.files=data.files
    session.snapshot={...data,id:session.id,incoming:{entries,files,reason,target:pin?.target},
      outgoing:{entries:pending.entries.map(({sha,subject})=>({sha,subject})),files:pending.files,reason:pending.reason},
      version:++session.version,time:Date.now()}
    // Slow fetches must not steal focus from a later key press.
    const activate=!!order && order>=newestPress
    if (activate) {
      newestPress=order
      active=session.id
    }
    send({type:'review',tab:session.snapshot,activate})
  }
  function shutdown() {
    clearTimeout(idle)
    sessions.clear()
    newestPress=0
    active=null
    secret=null
    lastOpened=0
    listening=null
    for (const client of clients) client.end()
    clients.clear()
    server.close()
    server.closeAllConnections()
  }
  function close() {
    stopped=true
    shutdown()
  }
  return {reveal,show,forget,update,close}
}
module.exports={reviews}
