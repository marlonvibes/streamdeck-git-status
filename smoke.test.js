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

async function dashboard(t,names,setup,script) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'deck-ui-'))
  const plugin=path.join(dir,'plugin')
  fs.cpSync(path.join(__dirname,'com.marlonvibes.gitstatus.sdPlugin'),plugin,{recursive:true})
  // Run assertions inside an isolated copy of the page, without exposing test hooks in the package.
  fs.appendFileSync(path.join(plugin,'review/app.js'),script)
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
  for (const name of names) {
    const folder=path.join(dir,name)
    fs.mkdirSync(folder)
    const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}})
    git('init','-q','-b','main')
    setup(folder,git,dir)
    for (const event of ['willAppear','keyDown','keyUp']) await ws.onmessage({data:JSON.stringify({event,context:name,payload:{settings:{folder}}})})
  }
  assert.equal(urls.length,1)
  const {stdout}=await promisify(execFile)(chrome,[
    '--headless','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run',
    '--disable-extensions','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom','--virtual-time-budget=10000',urls[0]
  ],{timeout:18000})
  assert.ok(stdout.includes('data-result="passed"'))
}

test('dashboard switches tabs, retains the selected file and scroll, then closes a tab', {skip:process.env.SKIP_BROWSER==='1' || !fs.existsSync(chrome)},async t=>{
  await dashboard(t,['alpha','bravo'],folder=>{
    fs.writeFileSync(path.join(folder,'first.txt'),'first')
    fs.writeFileSync(path.join(folder,'second.txt'),Array.from({length:200},(_,i)=>'line '+i).join('\n'))
  },`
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
})

test('clean ahead branch opens the net diff and supports file and commit selection', {skip:process.env.SKIP_BROWSER==='1' || !fs.existsSync(chrome)},async t=>{
  await dashboard(t,['demo'],(folder,git,dir)=>{
    git('config','user.name','Example')
    git('config','user.email','example@example.invalid')
    const write=value=>fs.writeFileSync(path.join(folder,'a.md'),value+'\n')
    write('original')
    git('add','a.md')
    git('commit','-qm','Initial')
    const remote=path.join(dir,'origin.git')
    git('init','--bare','-q',remote)
    git('remote','add','origin',remote)
    git('push','-qu','origin','main')
    write('draft')
    git('commit','-qam','Add a draft')
    write('finished '+'word '.repeat(130))
    fs.writeFileSync(path.join(folder,'b.txt'),'<b>second file</b>\n')
    git('add','b.txt')
    git('commit','-qam','Finish <b>draft</b>')
  },`
    let phase=0
    const observer=new MutationObserver(()=>{
      const panel=document.querySelector('main:not([hidden])')
      if (!panel?.querySelector('.patch pre')) return
      const patch=panel.querySelector('.patch')
      const text=patch.textContent
      const files=panel.querySelectorAll('.outgoing button')
      const [all,latest,first]=panel.querySelectorAll('.pending button')
      if (phase===0 && text.includes('+finished') && text.includes('-original')) {
        if (files.length!==2 || !files[0].matches('[aria-current=true]') || patch.scrollWidth>patch.clientWidth ||
            panel.querySelector('.outgoingSummary .plus').textContent!=='+2' ||
            panel.querySelector('.outgoingSummary .minus').textContent!=='−1') return
        phase++
        files[1].click()
      } else if (phase===1 && text.includes('+<b>second file</b>') && !panel.querySelector('b')) {
        phase++
        first.click()
      } else if (phase===2 && text.includes('+draft') && files.length===1) {
        phase++
        latest.click()
      } else if (phase===3 && text.includes('-draft') && text.includes('+finished')) {
        phase++
        all.click()
      } else if (phase===4 && text.includes('-original') && text.includes('+finished')) {
        document.body.dataset.result='passed'
        observer.disconnect()
      }
    })
    observer.observe(document.body,{childList:true,subtree:true})
  `)
})
