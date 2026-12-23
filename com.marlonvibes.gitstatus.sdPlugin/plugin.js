const {keyPull}=require('./incoming')
const {status,directory} = require('./status')
const {reviews} = require('./review')
const escapeText = text => text.replace(/[\x00-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

function image({name,text,color,count,conflict,ahead,behind,stale,detail},notice) {
  const chars=Array.from(name)
  const title=chars.length>10 ? chars.slice(0,9).join('')+'…' : name
  const width=Array.from(title).reduce((total,c)=>{
    const unit=/[MW@]/.test(c) || c.codePointAt(0)>255 ? 1 : /[A-Z]/.test(c) ? 0.77 : 0.61
    return total+unit
  },0)
  const size=Math.min(48,Math.floor(134/Math.max(1,width)))
  const number=n=>n>999?'999+':String(n)
  let main='',foot=''
  if (detail==='Git unavailable') { main='GIT'; foot='MISSING' }
  else if (count===undefined) main=text==='Set path'?'SET':'ERR'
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
  if (notice) {
    const ok=notice==='PULLED' || notice==='UP TO DATE'
    color=ok?'#61eabb':'#ffc05b'
    main=ok?'✓':'!'
    foot=notice
  }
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

function connect(ws,uuid,event,clock=()=>performance.now()) {
  const keys = new Map()
  let pressOrder=0
  const send = msg => ws.send(JSON.stringify(msg))
  const open = url=>send({event:'openUrl',payload:{url}})
  const dashboard=reviews(open,async (key,current,fetchNow)=>{
    const updated=await status({...key.settings,autoFetch:fetchNow || key.settings.autoFetch},key.memory,fetchNow)
    if (!current()) return
    send({event:'setImage',context:key.context,payload:{image:image(updated),target:0}})
    if (!updated.files) throw Error('Cannot refresh')
    await dashboard.show(key,directory(key.settings.folder),updated,current,false)
  })
  ws.onopen = () => send({event,uuid})
  async function refresh(context,key,action='monitor',order=0) {
    const current=()=>keys.get(context)===key && ws.readyState===1
    if (!current()) return
    if (key.busy) {
      if (action==='review') {
        key.queuedReview=order
        return
      }
      // Never replay an approval later against a potentially different state.
      if (action!=='monitor') send({event:'showAlert',context})
      return
    }
    key.busy=true
    clearTimeout(key.notice)
    const paint=(result,notice)=>send({event:'setImage',context,payload:{image:image(result,notice),target:0}})
    try {
      let notice
      if (action==='pull') {
        try { notice=await keyPull(directory(key.settings.folder),current) }
        catch { notice='FAILED' }
        if (!current()) return
        key.memory={}
      }
      const autoFetch=action==='fetch' || (['monitor','review'].includes(action) && key.settings.autoFetch)
      const result=await status({...key.settings,autoFetch},key.memory,action==='review' || action==='fetch')
      if (!current()) return
      paint(result,notice)
      dashboard.update(key,result)
      if (notice) {
        key.notice=setTimeout(()=>{ if (current()) paint(result) },2500)
      } else if (action==='review' && result.files) {
        await dashboard.show(key,directory(key.settings.folder),result,current,order)
      }
      if (!notice && action!=='monitor' && current()) {
        const ok=result.files && (action!=='fetch' || result.checked)
        send({event:ok?'showOk':'showAlert',context})
      }
    } catch {
      if (current()) send({event:'showAlert',context})
    } finally {
      key.busy=false
      if (key.queuedReview) {
        const next=key.queuedReview
        delete key.queuedReview
        return refresh(context,key,'review',next)
      }
    }
  }
  ws.onmessage = ({data}) => {
    const {event,context,payload} = JSON.parse(data)
    const old = keys.get(context)
    if (old && (event==='keyDown' || event==='keyUp')) {
      const settings=payload?.settings
      // An approval needs a physical gesture and consistent key settings.
      const changed=['folder','shortAction','longAction'].some(k=>settings?.[k]!==old.settings[k])
      if (payload?.isInMultiAction || changed) {
        delete old.down
        return
      }
    }
    if (event==='keyDown' && old) {
      // A missing release must never turn the next tap into a long approval.
      old.down=old.down===undefined ? clock() : null
      return
    }
    if (event==='keyUp' && old && old.down!==undefined) {
      const elapsed=old.down===null ? -1 : clock()-old.down
      delete old.down
      if (elapsed<0 || elapsed>15000) return
      const action=old.settings[elapsed>=700?'longAction':'shortAction'] ?? 'review'
      if (!['review','pull','refresh','fetch'].includes(action)) return
      const order=++pressOrder
      if (action==='review' && directory(old.settings.folder)) {
        const current=()=>keys.get(context)===old && ws.readyState===1
        const launch=dashboard.reveal(current).catch(()=>{
          if (current()) send({event:'showAlert',context})
        })
        return Promise.all([launch,refresh(context,old,action,order)])
      }
      return refresh(context,old,action,order)
    }
    if (!['willAppear','didReceiveSettings','willDisappear'].includes(event)) return
    if (old) {
      dashboard.forget(old)
      clearTimeout(old.timer)
      clearTimeout(old.notice)
      keys.delete(context)
    }
    if (event==='willAppear' || (event==='didReceiveSettings' && old)) {
      const key = {context,settings:payload.settings || {},memory:{}}
      keys.set(context,key)
      key.timer = setTimeout(()=>refresh(context,key),event==='willAppear'?0:400)
    }
  }
  const timer = setInterval(()=>keys.forEach((key,context)=>refresh(context,key)),30000)
  ws.onclose = () => {
    clearInterval(timer)
    for (const key of keys.values()) { clearTimeout(key.timer); clearTimeout(key.notice) }
    keys.clear()
    dashboard.close()
  }
}
if (require.main === module) {
  const arg = flag => process.argv[process.argv.indexOf(flag)+1]
  connect(new WebSocket('ws://127.0.0.1:'+arg('-port')),arg('-pluginUUID'),arg('-registerEvent'))
}
module.exports = {connect,image}
