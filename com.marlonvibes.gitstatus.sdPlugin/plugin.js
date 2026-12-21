const {status} = require('./status')
const escapeText = text => text.replace(/[\x00-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function image({name,text,detail,color}) {
  const chars = Array.from(name)
  const title = chars.length>11 ? chars.slice(0,10).join('')+'…' : name
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
  <rect width="144" height="144" fill="#101825"/>
  <rect x="22" y="9" width="100" height="6" rx="3" fill="${color}"/>
  <g text-anchor="middle" font-family="Arial" font-weight="bold">
    <text x="72" y="45" font-size="${title.length>8?17:21}" fill="#f3f6fc">${escapeText(title)}</text>
    <text x="72" y="87" font-size="${text.length>7?21:30}" fill="${color}">${escapeText(text)}</text>
    <text x="72" y="121" font-size="18" fill="#c6d6ee">${escapeText(detail)}</text>
  </g></svg>`
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')
}

function connect(ws,uuid,event) {
  const keys = new Map()
  const send = msg => ws.send(JSON.stringify(msg))
  ws.onopen = () => send({event,uuid})
  async function refresh(context,key) {
    if (key.busy || keys.get(context)!==key) return
    key.busy = true
    const result = await status(key.settings)
    key.busy = false
    if (keys.get(context)===key && ws.readyState===1)
      send({event:'setImage',context,payload:{image:image(result),target:0}})
  }
  ws.onmessage = ({data}) => {
    const {event,context,payload} = JSON.parse(data)
    const old = keys.get(context)
    if (event==='keyDown' && old) return refresh(context,old)
    if (event==='willDisappear') {
      clearTimeout(old?.timer)
      keys.delete(context)
    }
    if (event==='willAppear' || (event==='didReceiveSettings' && old)) {
      clearTimeout(old?.timer)
      const key = {settings:payload.settings || {}}
      keys.set(context,key)
      key.timer = setTimeout(()=>refresh(context,key),event==='willAppear'?0:400)
    }
  }
  const timer = setInterval(()=>keys.forEach((key,context)=>refresh(context,key)),30000)
  ws.onclose = () => {
    clearInterval(timer)
    for (const key of keys.values()) clearTimeout(key.timer)
    keys.clear()
  }
}
if (require.main === module) {
  const arg = flag => process.argv[process.argv.indexOf(flag)+1]
  connect(new WebSocket('ws://127.0.0.1:'+arg('-port')),arg('-pluginUUID'),arg('-registerEvent'))
}
module.exports = {connect,image}
