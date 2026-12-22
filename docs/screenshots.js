// Render only generated examples. Never read a user's Stream Deck profile.
const {execFileSync,execFile}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const {promisify}=require('node:util')
const {connect,image}=require('../com.marlonvibes.gitstatus.sdPlugin/plugin')
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function run(){
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'deck-docs-'))
  const folder=path.join(root,'lunar-cafe')
  const env={HOME:root,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',
    GIT_AUTHOR_DATE:'2026-03-04T10:00:00Z',GIT_COMMITTER_DATE:'2026-03-04T10:00:00Z'}
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,env})
  const write=(file,text)=>fs.writeFileSync(path.join(folder,file),text)
  const capture=async (name,size,url)=>promisify(execFile)(chrome,[
    '--headless','--disable-background-networking','--disable-sync','--no-default-browser-check',
    '--no-first-run','--disable-extensions','--hide-scrollbars','--user-data-dir='+path.join(root,'browser'),
    '--window-size='+size,'--virtual-time-budget=5000','--screenshot='+path.join(__dirname,'images',name+'.png'),url
  ],{timeout:20000})
  const ws={readyState:1,send:msg=>{
    const event=JSON.parse(msg)
    if(event.event==='openUrl') ws.url=event.payload.url
  }}
  connect(ws,'demo','registerPlugin')
  try {
    fs.mkdirSync(folder)
    git('init','-q','-b','main')
    git('config','user.name','Alex Example')
    git('config','user.email','alex@example.invalid')
    write('menu.json','{\n  "drinks": [\n    "Espresso",\n    "Flat white"\n  ]\n}\n')
    git('add','menu.json')
    git('commit','-qm','Open the cafe')
    git('checkout','-qb','preview')
    write('menu.json','{\n  "drinks": [\n    "Espresso",\n    "Flat white",\n    "Iced matcha",\n    "Cold brew"\n  ]\n}\n')
    write('menu.test.js','// Check seasonal drink availability.\n')
    git('add','.')
    git('commit','-qm','Add summer drinks to the menu')
    git('init','--bare','-q',path.join(root,'origin.git'))
    git('remote','add','origin',path.join(root,'origin.git'))
    git('push','-q','origin','preview:main')
    git('checkout','-q','main')
    git('branch','--set-upstream-to=origin/main')
    const emit=(event,context='demo',dir=folder)=>ws.onmessage({data:JSON.stringify({event,context,payload:{settings:{folder:dir,autoFetch:true}}})})
    for (const project of ['orbit-api','field-notes']) {
      const dir=path.join(root,project)
      git('clone','-q','-b','main',path.join(root,'origin.git'),dir)
      if (project==='field-notes') fs.writeFileSync(path.join(dir,'draft.md'),'Ideas')
      emit('willAppear',project,dir)
      await emit('keyDown',project,dir)
    }
    emit('willAppear')
    await emit('keyDown')
    await capture('review','1220,880',ws.url)
    const keys=[
      ['API',0,0,0,'#61eabb'],['WEB',3,0,0,'#ffc05b'],['DOC',0,2,0,'#8fc5ff'],
      ['LC',0,0,1,'#8fc5ff'],['APP',0,1,2,'#ff7379'],['LAB',0,null,null,'#abb5c7']
    ]
    const html='<style>body{display:flex;align-items:center;justify-content:center;gap:22px;margin:0;height:100vh;background:#171b20}img{border-radius:16px;box-shadow:0 0 0 5px #05080c,0 6px 12px #0008}</style>'+
      keys.map(([name,count,ahead,behind,color])=>'<img src="'+image({name,count,ahead,behind,color})+'">').join('')
    write('keys.html',html)
    await capture('keys','1040,212',require('node:url').pathToFileURL(path.join(folder,'keys.html')).href)
  } finally {
    ws.onclose()
    fs.rmSync(root,{recursive:true,force:true,maxRetries:3})
  }
}
run().catch(()=>{console.error('Screenshot capture failed. Check Git and Chrome availability.');process.exitCode=1})
