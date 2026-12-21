const {test}=require('node:test')
const {execFileSync,execFile}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const {promisify}=require('node:util')
const assert=require('node:assert/strict')
const {connect}=require('./com.marlonvibes.gitstatus.sdPlugin/plugin')
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
test('Stream Deck event through browser rendering', {skip:!fs.existsSync(chrome)}, async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'deck-ui-'))
  const folder=path.join(dir,'sample-project')
  fs.mkdirSync(folder)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}})
  git('init','-q','-b','main')
  fs.writeFileSync(path.join(folder,'example.txt'),'Hello from Git\n<script>alert(1)</script>\n')
  const sent=[]
  const ws={readyState:1,send:msg=>sent.push(JSON.parse(msg))}
  connect(ws,'demo','registerPlugin')
  t.after(()=>{
    ws.onclose()
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
  })
  const emit=event=>ws.onmessage({data:JSON.stringify({event,context:'key',payload:{settings:{folder}}})})
  emit('willAppear')
  await emit('keyDown')
  const url=sent.find(msg=>msg.event==='openUrl').payload.url
  const {stdout}=await promisify(execFile)(chrome,[
    '--headless','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run',
    '--disable-extensions','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom','--virtual-time-budget=5000',url
  ],{timeout:18000})
  assert.match(stdout,/Hello from Git/)
  assert.match(stdout,/&lt;script&gt;alert/)
  assert.match(stdout,/sample-project/)
})
