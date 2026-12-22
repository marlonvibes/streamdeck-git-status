const {status,directory} = require('./status')
const {reviews} = require('./review')
const escapeText = text => text.replace(/[\x00-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

function image({name,text,color,count,conflict,ahead,behind,stale,detail}) {
  const chars=Array.from(name)
  const title=chars.length>10 ? chars.slice(0,9).join('')+'…' : name
  const width=Array.from(title).reduce((total,c)=>{
    const unit=/[MW@]/.test(c) || c.codePointAt(0)>255 ? 1 : /[A-Z]/.test(c) ? 0.77 : 0.61
    return total+unit
  },0)
  const size=Math.min(48,Math.floor(134/Math.max(1,width)))
  const number=n=>n>999?'999+':String(n)
  let main='',foot=''
  if (count===undefined) main=text==='Set path'?'SET':'ERR'
  else if (count) main=number(count)
  else if (stale) main='?'
  else if (ahead===null) main='—'
  else if (ahead && behind) main='!'
  else if (ahead) main=number(ahead)
  else if (behind) main=number(behind)

  if (conflict) foot='CONFLICT'
  else if (stale) foot=detail==='Auth'?'AUTH':'STALE'
  else if (ahead===null) foot=detail==='Detached'?'DETACHED':'NO TRACK'
  else if (ahead && behind) foot='↑'+number(ahead)+'  ↓'+number(behind)
  else if (ahead) foot=count?'↑'+number(ahead)+' PUSH':'TO PUSH'
  else if (behind) foot=count?'↓'+number(behind)+' BEHIND':'BEHIND'
  else if (count) foot=count===1?'FILE':'FILES'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
  <rect width="144" height="144" fill="#09121d"/>
  <rect width="144" height="55" fill="${color}"/>
  <g text-anchor="middle" font-family="Arial" font-weight="bold">
    <text x="72" y="${28+size*.35}" font-size="${size}" fill="#07101b">${escapeText(title)}</text>
    ${main ? `<text x="72" y="${foot?108:119}" font-size="${main.length>4?39:main.length>3?48:60}" fill="${color}">${main}</text>` :
      `<path d="M37 99 L61 122 L108 73" fill="none" stroke="${color}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`}
    <text x="72" y="136" font-size="${foot.length>10?15:foot.length>8?17:21}" fill="#f3f6fc">${foot}</text>
  </g></svg>`
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')
}

function connect(ws,uuid,event) {
  const keys = new Map()
  const send = msg => ws.send(JSON.stringify(msg))
  const open = url=>send({event:'openUrl',payload:{url}})
  ws.onopen = () => send({event,uuid})
  async function refresh(context,key,pressed=false) {
    const current=()=>keys.get(context)===key && ws.readyState===1
    if (!current()) return
    if (key.busy) {
      if (pressed) key.queued=true
      return
    }
    key.busy=true
    try {
      const result=await status(key.settings,key.memory,pressed)
      if (!current()) return
      send({event:'setImage',context,payload:{image:image(result),target:0}})
      if (pressed && result.files) {
        // Each live view uses its own port so six open streams cannot exhaust
        // the browser's connection pool for the next diff request.
        key.review ??= reviews(open,async fetchNow=>{
          if (!current()) return
          const updated=await status({...key.settings,autoFetch:fetchNow || key.settings.autoFetch},key.memory,fetchNow)
          if (!current()) return
          send({event:'setImage',context,payload:{image:image(updated),target:0}})
          if (!updated.files) throw Error('Cannot refresh')
          await key.review.show(key,directory(key.settings.folder),updated,current)
        })
        await key.review.show(key,directory(key.settings.folder),result,current)
        if (current()) send({event:'showOk',context})
      } else if (pressed) send({event:'showAlert',context})
    } catch {
      if (current()) send({event:'showAlert',context})
    } finally {
      key.busy=false
      if (key.queued) {
        key.queued=false
        refresh(context,key,true)
      }
    }
  }
  ws.onmessage = ({data}) => {
    const {event,context,payload} = JSON.parse(data)
    const old = keys.get(context)
    if (event==='keyDown' && old) return refresh(context,old,true)
    if (!['willAppear','didReceiveSettings','willDisappear'].includes(event)) return
    if (old) {
      old.review?.close()
      clearTimeout(old.timer)
      keys.delete(context)
    }
    if (event==='willAppear' || (event==='didReceiveSettings' && old)) {
      const key = {settings:payload.settings || {},memory:{}}
      keys.set(context,key)
      key.timer = setTimeout(()=>refresh(context,key),event==='willAppear'?0:400)
    }
  }
  const timer = setInterval(()=>keys.forEach((key,context)=>refresh(context,key)),30000)
  ws.onclose = () => {
    clearInterval(timer)
    for (const key of keys.values()) {
      clearTimeout(key.timer)
      key.review?.close()
    }
    keys.clear()

  }
}
if (require.main === module) {
  const arg = flag => process.argv[process.argv.indexOf(flag)+1]
  connect(new WebSocket('ws://127.0.0.1:'+arg('-port')),arg('-pluginUUID'),arg('-registerEvent'))
}
module.exports = {connect,image}
