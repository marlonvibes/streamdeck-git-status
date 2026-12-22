const {test}=require('node:test')
const {execFileSync,execFile}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const {promisify}=require('node:util')
const assert=require('node:assert/strict')
const {connect}=require('./com.marlonvibes.gitstatus.sdPlugin/plugin')
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
for (const incoming of [false,true]) test(incoming?'Browser renders incoming commit and diff':'Stream Deck event through browser rendering', {skip:process.env.SKIP_BROWSER==='1' || !fs.existsSync(chrome)}, async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'deck-ui-'))
  const folder=path.join(dir,'sample-project')
  fs.mkdirSync(folder)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}})
  git('init','-q','-b','main')
  fs.writeFileSync(path.join(folder,'example.txt'),'Hello from Git\n<script>alert(1)</script>\n')
  if (incoming) {
    git('config','user.name','Example')
    git('config','user.email','example@example.invalid')
    git('commit','--allow-empty','-qm','initial')
    git('checkout','-qb','publisher')
    git('add','example.txt')
    git('commit','-qm','Reviewed example')
    const remote=path.join(dir,'origin.git')
    git('init','--bare','-q',remote)
    git('remote','add','origin',remote)
    git('push','-q','origin','publisher:main')
    git('checkout','-q','main')
    git('branch','--set-upstream-to=origin/main')
  }
  const sent=[]
  const ws={readyState:1,send:msg=>sent.push(JSON.parse(msg))}
  connect(ws,'demo','registerPlugin')
  t.after(()=>{
    ws.onclose()
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
  })
  const emit=event=>ws.onmessage({data:JSON.stringify({event,context:'key',payload:{settings:{folder,autoFetch:incoming}}})})
  emit('willAppear')
  emit('keyDown')
  await emit('keyUp')
  const url=sent.find(msg=>msg.event==='openUrl').payload.url
  const {stdout}=await promisify(execFile)(chrome,[
    '--headless','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run',
    '--disable-extensions','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom','--virtual-time-budget=5000',url
  ],{timeout:18000})
  assert.match(stdout,/Hello from Git/)
  assert.match(stdout,/&lt;script&gt;alert/)
  assert.match(stdout,/sample-project/)
  if (incoming) {
    assert.match(stdout,/Reviewed example/)
    assert.match(stdout,/<button class="pull">Pull 1 commit/)
    assert.match(stdout,/Fast-forward main/)
  }
})

test('dashboard switches tabs, retains the selected file and scroll, then closes a tab', {skip:process.env.SKIP_BROWSER==='1' || !fs.existsSync(chrome)},async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'deck-tabs-'))
  const plugin=path.join(dir,'plugin')
  fs.cpSync(path.join(__dirname,'com.marlonvibes.gitstatus.sdPlugin'),plugin,{recursive:true})
  // Run assertions inside an isolated copy of the page, without exposing test hooks in the package.
  fs.appendFileSync(path.join(plugin,'review/app.js'),`
    let phase=0
    const observer=new MutationObserver(()=>{
      const tabs=document.querySelectorAll('[role=tab]')
      const panel=document.querySelector('main:not([hidden])')
      if (!panel) return
      if (phase===0 && tabs.length===2 && panel.querySelectorAll('.files button').length===2) {
        phase=1
        panel.querySelectorAll('.files button')[1].click()
      } else if (phase===1 && panel.querySelector('.patch').textContent.includes('line 100')) {
        phase=2
        panel.querySelector('.patch').scrollTop=150
        tabs[0].click()
        if (!panel.hidden) return
        tabs[1].click()
        if (panel.hidden || panel.querySelector('.filename').textContent!=='second.txt' ||
            panel.querySelector('.patch').scrollTop!==150) return
        tabs[0].parentElement.querySelector('.close').click()
      } else if (phase===2 && tabs.length===1 && tabs[0].textContent==='bravo') {
        document.body.dataset.result='passed'
        observer.disconnect()
      }
    })
    observer.observe(document.body,{childList:true,subtree:true})
  `)
  const urls=[]
  const ws={readyState:1,send:msg=>{
    const event=JSON.parse(msg)
    if (event.event==='openUrl') urls.push(event.payload.url)
  }}
  require(path.join(plugin,'plugin')).connect(ws,'demo','registerPlugin')
  t.after(()=>{
    ws.onclose()
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
  })
  for (const name of ['alpha','bravo']) {
    const folder=path.join(dir,name)
    execFileSync('/usr/bin/git',['init','-q',folder],{env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}})
    fs.writeFileSync(path.join(folder,'first.txt'),'first')
    fs.writeFileSync(path.join(folder,'second.txt'),Array.from({length:200},(_,i)=>'line '+i).join('\n'))
    for (const event of ['willAppear','keyDown','keyUp']) await ws.onmessage({data:JSON.stringify({event,context:name,payload:{settings:{folder}}})})
  }
  assert.equal(urls.length,1)
  const {stdout}=await promisify(execFile)(chrome,[
    '--headless','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run',
    '--disable-extensions','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom','--virtual-time-budget=10000',urls[0]
  ],{timeout:18000})
  assert.ok(stdout.includes('data-result="passed"'))
})
