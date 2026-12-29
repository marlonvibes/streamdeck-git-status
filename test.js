const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {status,parse} = require('./com.marlonvibes.gitstatus.sdPlugin/status')
const {connect} = require('./com.marlonvibes.gitstatus.sdPlugin/plugin')
test('read-only status in disposable working trees',async t=>{
  const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'git key '))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  const git = (...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,
    env:{PATH:'/usr/bin:/bin',HOME:folder,GIT_CONFIG_NOSYSTEM:'1'}})
  const read = ()=>status({folder})
  git('init','-q','-b','main')
  git('config','user.name','Test')
  git('config','user.email','test@example.invalid')
  assert.equal((await read()).text,'Clean')
  const write = (name,content)=>fs.writeFileSync(path.join(folder,name),content)
  write('demo','hello')
  assert.equal((await read()).text,'1 file')
  git('add','demo')
  write('demo','changed')
  assert.equal((await read()).text,'1 file')
  git('commit','-qam','initial')
  git('branch','baseline')
  git('branch','--set-upstream-to=baseline')
  assert.equal((await read()).detail,'In sync')
  git('mv','demo','new\nname')
  assert.equal((await read()).text,'1 file')
  git('commit','-qm','move')
  assert.equal((await read()).detail,'↑1  ↓0')
  fs.mkdirSync(path.join(folder,'nested'))
  write('nested/a','a')
  write('nested/b','b')
  assert.equal((await read()).text,'2 files')
  assert.equal((await status({folder:folder+'/nested'})).detail,'Unavailable')
  git('worktree','add','-q','linked','baseline')
  assert.equal((await status({folder:folder+'/linked'})).text,'Clean')
})
test('conflicts and missing paths',async ()=>{
  assert.equal(parse('u UU file\0').conflict,true)
  assert.equal((await status({folder:'/nonexistent/example'})).detail,'Unavailable')
})
test('registration, SVG, refresh and disappearance',async t=>{
  const sent=[]
  const ws={readyState:1,send:s=>sent.push(JSON.parse(s))}
  connect(ws,'example','registerPlugin')
  t.after(()=>ws.onclose())
  ws.onopen()
  assert.deepEqual(sent.shift(),{event:'registerPlugin',uuid:'example'})
  const emit = event=>ws.onmessage({data:JSON.stringify({event,context:'a',payload:{settings:{label:'A&B'}}})})
  emit('willAppear')
  emit('keyDown')
  await emit('keyUp')
  assert.equal(sent[0].event,'setImage')
  assert.match(Buffer.from(sent[0].payload.image.split(',')[1],'base64').toString(),/A&amp;B/)
  emit('willDisappear')
  emit('keyDown')
  await emit('keyUp')
  assert.deepEqual(sent.map(msg=>msg.event),['setImage','showAlert'])
})

const {shortName,patches}=require('./com.marlonvibes.gitstatus.sdPlugin/status')
const {outgoing}=require('./com.marlonvibes.gitstatus.sdPlugin/outgoing')
const {image}=require('./com.marlonvibes.gitstatus.sdPlugin/plugin')
const {reviews}=require('./com.marlonvibes.gitstatus.sdPlugin/review')
function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'review-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const folder=path.join(root,'demo-app')
  fs.mkdirSync(folder)
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:folder,encoding:'utf8',
    env:{HOME:root,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}})
  const write=(file,content)=>fs.writeFileSync(path.join(folder,file),content)
  git('init','-q','-b','main')
  git('config','user.name','Example')
  git('config','user.email','example@example.invalid')
  write('demo file','base\n')
  git('add','.')
  git('commit','-qm','initial')
  return {folder,git,write,root}
}
test('short names, manual overrides and check mark',()=>{
  assert.equal(shortName('/demo/lunar-cafe'),'LC')
  assert.equal(shortName('/demo/lunar-cafe','',false),'lunar-cafe')
  assert.equal(shortName('/demo/lunar-cafe','Cafe'),'Cafe')
  const decode=state=>Buffer.from(image({name:'LC',color:'#abcdef',...state}).split(',')[1],'base64').toString()
  assert.match(decode({count:0,ahead:0,behind:0}),/<path/)
  for (const state of [{count:1},{count:0,stale:true},{count:0,ahead:null},{count:0,ahead:2}])
    assert.doesNotMatch(decode(state),/<path/)
})
test('real diffs for staged, unstaged, untracked, renamed and binary files',async t=>{
  const {folder,git,write}=fixture(t)
  write('demo file','staged\n')
  git('add','demo file')
  write('demo file','working\n')
  write('-untracked <tag>','new\n')
  write('binary',Buffer.from([0,5,0]))
  const data=await status({folder})
  const get=name=>patches(folder,data.files.find(f=>f.name===name))
  const [index,work]=await get('demo file')
  assert.match(index[1],/\+staged/)
  assert.match(work[1],/\+working/)
  assert.match((await get('-untracked <tag>'))[0][1],/\+new/)
  assert.match((await get('binary'))[0][1],/Binary/)
  git('restore','--staged','--worktree','demo file')
  git('mv','demo file','with spaces')
  const rename=(await status({folder})).files.find(f=>f.name==='with spaces')
  assert.equal(rename.original,'demo file')
  assert.match((await patches(folder,rename))[0][1],/rename to/)
})
test('opt-in fetch detects drift and marks failure without merging or pushing',async t=>{
  const {folder,git,write,root}=fixture(t)
  const remote=path.join(root,'origin.git')
  git('init','--bare','-q',remote)
  git('remote','add','origin',remote)
  git('push','-qu','origin','main')
  git('checkout','-qb','other')
  write('other','theirs')
  git('add','other')
  git('commit','-qm','remote commit')
  git('push','-q','origin','other:main')
  git('checkout','-q','main')
  git('update-ref','refs/remotes/origin/main','HEAD')
  write('local','mine')
  git('add','local')
  git('commit','-qm','local change')
  const original=git('rev-parse','HEAD')
  assert.equal((await status({folder})).behind,0)
  const memory={}
  const check=force=>status({folder,autoFetch:true},memory,force)
  const data=await check(false)
  assert.equal(data.stale,false)
  assert.equal(data.ahead,1)
  assert.equal(data.behind,1)
  assert.equal((await outgoing(folder,data)).entries[0].subject,'local change')
  fs.renameSync(remote,remote+'.offline')
  assert.equal((await check(false)).stale,false)
  assert.equal((await check(true)).stale,true)
  assert.equal(git('rev-parse','HEAD'),original)
})
function events(reader) {
  const decoder=new TextDecoder()
  let buffer=''
  return async()=>{
    while (!buffer.includes('\n')) {
      const {value,done}=await reader.read()
      if (done) throw Error('Dashboard disconnected')
      buffer+=decoder.decode(value,{stream:true})
    }
    const newline=buffer.indexOf('\n')
    const message=JSON.parse(buffer.slice(0,newline))
    buffer=buffer.slice(newline+1)
    return message
  }
}
test('review opens once, streams updates, scopes file access and revokes closed keys',async t=>{
  const {folder,write}=fixture(t)
  const urls=[]
  const server=reviews(url=>urls.push(url))
  t.after(()=>server.close())
  const key={}
  const show=async()=>{
    await server.reveal(()=>true)
    await server.show(key,folder,await status({folder}),()=>true)
  }
  write('demo file','review this')
  await show()
  const url=new URL(urls[0])
  const headers={'X-Review':url.hash.slice(1)}
  const get=route=>fetch(url.origin+route,{headers})
  assert.equal((await fetch(url.origin+'/events')).status,403)
  assert.equal((await fetch(url.origin+'/events',{headers:{...headers,Origin:'https://example.com'}})).status,403)
  assert.equal((await get('/')).status,200)
  const stream=(await get('/events')).body.getReader()
  const next=events(stream)
  const init=await next()
  assert.equal(init.tabs[0].count,1)
  headers['X-Tab']=init.active
  assert.match(await (await get('/diff/1/0')).text(),/review this/)
  assert.equal((await get('/diff/1/3')).status,404)
  write('another','more')
  await show()
  assert.equal((await next()).type,'focus')
  assert.equal((await next()).tab.count,2)
  assert.equal(urls.length,1)
  assert.equal((await get('/diff/1/0')).status,409)
  server.forget(key)
  assert.equal((await next()).type,'remove')
  assert.equal((await get('/diff/2/0')).status,403)
})
test('six keys share one launch, port and stream, with isolated file lists',async t=>{
  const urls=[]
  const ws={readyState:1,send:raw=>{
    const msg=JSON.parse(raw)
    if (msg.event==='openUrl') urls.push(new URL(msg.payload.url))
  }}
  connect(ws,'demo','registerPlugin')
  t.after(()=>ws.onclose())
  const repos=Array.from({length:6},(_,i)=>{
    const {folder,write}=fixture(t)
    write('demo file','unique-'+i)
    return {folder,label:'K'+i}
  })
  const emit=(event,i)=>ws.onmessage({data:JSON.stringify({event,context:'key'+i,payload:{settings:repos[i]}})})
  await Promise.all(repos.map(async (_,i)=>{
    emit('willAppear',i)
    emit('keyDown',i)
    await emit('keyUp',i)
  }))
  assert.equal(urls.length,1)
  const [url]=urls
  const headers={'X-Review':url.hash.slice(1),Origin:url.origin}
  const reader=(await fetch(url.origin+'/events',{headers})).body.getReader()
  const next=events(reader)
  const {tabs,active}=await next()
  assert.equal(tabs.find(tab=>tab.id===active).name,'K5')
  assert.equal(tabs.length,6)
  assert.equal(new Set(tabs.map(tab=>tab.id)).size,6)
  for (const tab of tabs) {
    const response=await fetch(url.origin+'/diff/1/0',{headers:{...headers,'X-Tab':tab.id}})
    assert.match(await response.text(),new RegExp('unique-'+tab.name.slice(1)))
  }
  emit('keyDown',2)
  await emit('keyUp',2)
  assert.equal((await next()).type,'focus')
  assert.equal((await next()).type,'status')
  const {tab}=await next()
  assert.equal(tab.version,2)
  assert.equal(tab.id,tabs.find(t=>t.name==='K2').id)
  const scoped={...headers,'X-Tab':tab.id}
  assert.equal((await fetch(url.origin+'/close/2',{method:'POST',headers:scoped})).status,200)
  assert.equal((await next()).id,tab.id)
  assert.equal((await fetch(url.origin+'/diff/2/0',{headers:scoped})).status,403)
  emit('keyDown',2)
  await emit('keyUp',2)
  assert.equal((await next()).type,'focus')
  assert.notEqual((await next()).tab.id,tab.id)
  assert.equal(urls.length,1)
  for (const i of repos.keys()) emit('willDisappear',i)
  await reader.cancel()
})

test('dashboard stays open for viewers, shuts down when idle and restarts with a new secret',async t=>{
  const {folder}=fixture(t)
  const urls=[]
  const server=reviews(url=>urls.push(new URL(url)),null,160)
  t.after(()=>server.close())
  const key={}
  const show=async()=>{
    await server.reveal(()=>true)
    await server.show(key,folder,await status({folder}),()=>true)
  }
  await show()
  const url=urls[0]
  const headers={'X-Review':url.hash.slice(1)}
  const stream=async()=>(await fetch(url.origin+'/events',{headers})).body.getReader()
  const first=await stream()
  const second=await stream()
  await first.cancel()
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  await delay(240)
  assert.equal((await fetch(url.origin)).status,200)
  await second.cancel()
  await delay(50)
  const third=await stream()
  await delay(220)
  assert.equal((await fetch(url.origin)).status,200)
  await third.cancel()
  await delay(300)
  await assert.rejects(fetch(url.origin))
  await show()
  assert.equal(urls.length,2)
  assert.notEqual(urls[1].hash,url.hash)
  assert.equal((await fetch(urls[1].origin+'/events',{headers})).status,403)
})

const {incoming,pull}=require('./com.marlonvibes.gitstatus.sdPlugin/incoming')
async function reviewSession(t,folder) {
  let url
  const server=reviews(value=>{url=new URL(value)})
  t.after(()=>server.close())
  const key={}
  const show=async()=>server.show(key,folder,await status({folder}),()=>true)
  await server.reveal(()=>true)
  await show()
  const headers={'X-Review':url.hash.slice(1)}
  const get=(route,extra)=>fetch(url.origin+route,{headers:{...headers,...extra}})
  const next=events((await get('/events')).body.getReader())
  const [data]=(await next()).tabs
  headers['X-Tab']=data.id
  return {data,get,close:()=>server.forget(key),refresh:async()=>{await show();return (await next()).tab}}
}
test('clean ahead reviews pin outgoing files, counts and commit patches to one snapshot',async t=>{
  const {folder,git,write,root}=fixture(t)
  git('init','--bare','-q',path.join(root,'origin.git'))
  git('remote','add','origin',path.join(root,'origin.git'))
  git('push','-qu','origin','main')
  const odd='-name\t[1]\n*.txt'
  write(odd,'literal\n')
  write('demo file','first\n')
  git('add','.')
  git('commit','-qm','first subject')
  const first=git('rev-parse','--short','HEAD').trim()
  write('demo file','second\nline\n')
  write('binary',Buffer.from([0,5]))
  git('add','.')
  git('commit','-qm','second subject')
  const {data,get,refresh,close}=await reviewSession(t,folder)
  assert.equal(data.count,0)
  assert.equal(data.ahead,2)
  assert.deepEqual(data.outgoing.entries.map(c=>c.subject),['second subject','first subject'])
  assert.equal(data.outgoing.entries[1].sha,first)
  assert.deepEqual(data.outgoing.files,[
    {xy:'A',name:odd,added:1,deleted:0},
    {xy:'A',name:'binary',added:null,deleted:null},
    {xy:'M',name:'demo file',added:2,deleted:1}
  ])
  assert.equal((await get('/outgoing/1/0',{'X-Tab':'other'})).status,403)
  assert.equal((await get('/commit/1/0',{'X-Review':'other'})).status,403)
  assert.equal((await get('/outgoing/1/3')).status,404)
  assert.equal((await get('/commit/1/2')).status,404)
  assert.equal((await get('/commit/1/1/2')).status,404)
  assert.equal((await get('/outgoing/1/HEAD')).status,409)
  write('demo file','unreviewed\n')
  git('commit','-qam','later')
  git('update-ref','refs/remotes/origin/main','HEAD')
  assert.match((await (await get('/outgoing/1/0')).json())[0][1],/\+literal/)
  assert.match((await (await get('/outgoing/1/1')).json())[0][1],/Binary/)
  const [[title,patch]]=await (await get('/outgoing/1/2')).json()
  assert.equal(title,'Pending push')
  assert.match(patch,/-base\n\+second\n\+line/)
  assert.doesNotMatch(patch,/unreviewed/)
  const {files}=await (await get('/commit/1/1')).json()
  assert.deepEqual(files.map(f=>f.name),[odd,'demo file'])
  const [[commit,change]]=await (await get('/commit/1/1/1')).json()
  assert.equal(commit,'Commit '+first)
  assert.match(change,/-base\n\+first/)
  assert.equal((await get('/commit/1/1/2')).status,404)
  const updated=await refresh()
  assert.equal(updated.ahead,0)
  assert.deepEqual(updated.outgoing.files,[])
  for (const route of ['/outgoing/1/0','/commit/1/1','/commit/1/1/1'])
    assert.equal((await get(route)).status,409)
  close()
  assert.equal((await get('/outgoing/2/0')).status,403)
})
test('local upstream with a reverted change retains individual commit previews',async t=>{
  const {folder,git,write}=fixture(t)
  git('branch','baseline')
  git('branch','--set-upstream-to=baseline')
  write('demo file','temporary\n')
  git('commit','-qam','temporary')
  write('demo file','base\n')
  git('commit','-qam','undo')
  const {data,get}=await reviewSession(t,folder)
  assert.deepEqual(data.outgoing.files,[])
  assert.equal(data.outgoing.entries.length,2)
  assert.equal((await (await get('/commit/1/0')).json()).files[0].name,'demo file')
  assert.match((await (await get('/commit/1/0/0')).json())[0][1],/-temporary\n\+base/)
})
test('merge preview uses its first parent and keeps renamed files as deletion and addition',async t=>{
  const {folder,git,write}=fixture(t)
  git('branch','baseline')
  git('branch','--set-upstream-to=baseline')
  git('checkout','-qb','side')
  git('mv','demo file','new name')
  git('commit','-qm','move file')
  git('checkout','-q','main')
  write('main only','first parent\n')
  git('add','.')
  git('commit','-qm','first parent')
  git('merge','-q','--no-edit','side')
  const {data,get}=await reviewSession(t,folder)
  assert.equal(data.outgoing.files.length,3)
  assert.deepEqual((await (await get('/commit/1/0')).json()).files,[
    {xy:'D',name:'demo file',added:0,deleted:1},
    {xy:'A',name:'new name',added:1,deleted:0}
  ])
  assert.match((await (await get('/commit/1/0/0')).json())[0][1],/-base/)
})
function behindFixture(t) {
  const repo=fixture(t)
  const {root,git,write}=repo
  const remote=path.join(root,'origin.git')
  git('init','--bare','-q',remote)
  git('remote','add','origin',remote)
  git('push','-qu','origin','main')
  const head=git('rev-parse','HEAD').trim()
  git('checkout','-qb','publisher')
  write('demo file','incoming revision\n')
  git('commit','-qam','update demo')
  git('push','-q','origin','publisher:main')
  const target=git('rev-parse','HEAD').trim()
  git('checkout','-q','main')
  return {...repo,head,target,remote}
}
test('diverged outgoing review excludes upstream, staged, unstaged and untracked content',async t=>{
  const {folder,git,write}=behindFixture(t)
  write('local','mine\n')
  git('add','local')
  git('commit','-qm','add local')
  write('local','staged\n')
  git('add','local')
  write('local','unstaged\n')
  write('untracked','secret')
  const {data,get}=await reviewSession(t,folder)
  assert.deepEqual(data.incoming.files.map(f=>f.name),['demo file'])
  assert.deepEqual(data.outgoing.files.map(f=>f.name),['local'])
  assert.match(data.incoming.reason,/diverged/)
  const [[,patch]]=await (await get('/outgoing/1/0')).json()
  assert.match(patch,/\+mine/)
  assert.doesNotMatch(patch,/incoming|staged|secret/)
})
test('review displays pinned incoming changes and applies a single approved fast-forward',async t=>{
  const {folder,git,head,target}=behindFixture(t)
  const sent=[]
  const ws={readyState:1,send:msg=>sent.push(JSON.parse(msg))}
  connect(ws,'demo','registerPlugin')
  t.after(()=>ws.onclose())
  const emit=event=>ws.onmessage({data:JSON.stringify({event,context:'key',payload:{settings:{folder,autoFetch:true}}})})
  emit('willAppear')
  emit('keyDown')
  await emit('keyUp')
  // A slow remote must not delay the browser until after status and fetch.
  assert.equal(sent[0].event,'openUrl')
  assert.equal(sent.filter(msg=>msg.event==='openUrl').length,1)
  const url=new URL(sent[0].payload.url)
  const headers={'X-Review':url.hash.slice(1),Origin:url.origin}
  const get=route=>fetch(url.origin+route,{headers})
  const post=(route,h=headers)=>fetch(url.origin+route,{headers:h,method:'POST'})
  const reader=(await get('/events')).body.getReader()
  const next=events(reader)
  const data=(await next()).tabs[0]
  headers['X-Tab']=data.id
  assert.equal(data.incoming.reason,'')
  assert.equal(data.incoming.target,target)
  assert.equal(data.incoming.entries[0].author,'Example')
  assert.equal(data.incoming.entries[0].subject,'update demo')
  assert.equal(data.incoming.files[0].name,'demo file')
  assert.match(await (await get('/incoming/1/0')).text(),/\+incoming revision/)
  assert.equal((await post('/pull/1',{...headers,Origin:'https://example.com'})).status,403)
  assert.equal((await post('/pull/1',{Origin:url.origin})).status,403)
  assert.equal((await get('/pull/1')).status,409)
  assert.equal(git('rev-parse','HEAD').trim(),head)
  const responses=await Promise.all([post('/pull/1'),post('/pull/1')])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const updated=(await next()).tab
  assert.equal(updated.behind,0)
  assert.equal(updated.count,0)
  assert.equal(git('rev-parse','HEAD').trim(),target)
  assert.equal((await post('/pull/1')).status,409)
  assert.match(Buffer.from(sent.filter(m=>m.event==='setImage').at(-1).payload.image.split(',')[1],'base64').toString(),/<path/)
  await reader.cancel()
})
test('pull refuses changed work, changed branches, in-progress Git operations and revoked sessions',async t=>{
  const {folder,git,head,write}=behindFixture(t)
  const read=async()=>incoming(folder,await status({folder,autoFetch:true}))
  const review=await read()
  const attempt=()=>pull(folder,review,()=>true)
  write('untracked','mine')
  assert.match((await read()).reason,/local changes/)
  await assert.rejects(attempt,/branch changed/)
  git('add','untracked')
  await assert.rejects(attempt,/branch changed/)
  git('restore','--staged','untracked')
  fs.unlinkSync(path.join(folder,'untracked'))
  write('demo file','unstaged')
  await assert.rejects(attempt,/branch changed/)
  git('restore','demo file')
  git('checkout','-qb','another')
  await assert.rejects(attempt,/branch changed/)
  git('checkout','-q','main')
  write('.git/CHERRY_PICK_HEAD',head)
  await assert.rejects(attempt,/branch changed/)
  fs.unlinkSync(path.join(folder,'.git/CHERRY_PICK_HEAD'))
  await assert.rejects(()=>pull(folder,review,()=>false),/Revision changed/)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})
test('remote advancing between review and approval requires another review',async t=>{
  const {folder,git,head,remote,target}=behindFixture(t)
  const review=await incoming(folder,await status({folder,autoFetch:true}))
  const next=git('commit-tree',target+'^{tree}','-p',target,'-m','new change').trim()
  git('--git-dir='+remote,'fetch','-q',folder,next)
  git('--git-dir='+remote,'update-ref','refs/heads/main',next)
  await assert.rejects(()=>pull(folder,review,()=>true),/Revision changed/)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})
test('divergence, cached comparisons and failed checks disable Pull',async t=>{
  const {folder,git,write,remote}=behindFixture(t)
  assert.match((await incoming(folder,await status({folder}))).reason,/Fetch before/)
  write('side','local')
  git('add','side')
  git('commit','-qm','own commit')
  const read=async()=>incoming(folder,await status({folder,autoFetch:true}))
  assert.match((await read()).reason,/diverged/)
  fs.renameSync(remote,remote+'-offline')
  assert.match((await read()).reason,/failed/)
})
test('failed re-fetch at approval never updates HEAD',async t=>{
  const {folder,remote,head,git}=behindFixture(t)
  const review=await incoming(folder,await status({folder,autoFetch:true}))
  fs.renameSync(remote,remote+'-offline')
  await assert.rejects(()=>pull(folder,review,()=>true),/failed/)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})

const {runtime}=require('./com.marlonvibes.gitstatus.sdPlugin/runtime')
const {fetchProblem}=require('./com.marlonvibes.gitstatus.sdPlugin/status')
test('macOS GUI launch discovers Git and both Homebrew helper directories',()=>{
  const {git,env}=runtime('darwin',{PATH:'::.:relative:/tools/bin',SSH_AUTH_SOCK:'/example/agent',
    GIT_DIR:'/unexpected',EXAMPLE_SECRET:'ignored'},'/example',file=>file==='/tools/bin/git')
  assert.equal(git,'/tools/bin/git')
  assert.equal(env.PATH,'/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:/tools/bin')
  assert.equal(env.SSH_AUTH_SOCK,'/example/agent')
  assert.equal(env.GIT_DIR,undefined)
  assert.equal(env.EXAMPLE_SECRET,undefined)
  assert.equal(env.GIT_TERMINAL_PROMPT,'0')
  assert.equal(runtime('darwin',{},'/example',()=>false).git,undefined)
})
test('Windows discovery handles drive letters, spaces and a user install',()=>{
  const home='C:/Users/Example'
  const {git,env}=runtime('win32',{Path:'C:\\tools;.;relative',ProgramFiles:'C:/Program Files',
    LOCALAPPDATA:home+'/AppData/Local',SystemRoot:'C:/Windows'},home,file=>file.includes('AppData'))
  assert.equal(git,'C:\\Users\\Example\\AppData\\Local\\Programs\\Git\\cmd\\git.exe')
  assert.ok(env.PATH.includes('C:\\Program Files\\GitHub CLI'))
  assert.ok(env.PATH.endsWith(';C:\\tools'))
  assert.equal(env.SystemRoot,'C:/Windows')
})
test('fetch errors distinguish missing helpers and SSH failures without echoing details',()=>{
  assert.match(fetchProblem({stderr:'gh: command not found'}),/helper unavailable/)
  assert.match(fetchProblem({stderr:'Permission denied (publickey)'}),/SSH agent/)
  assert.doesNotMatch(fetchProblem({stderr:'authentication failed for private-example'}),/private-example/)
})

const {keyPull}=require('./com.marlonvibes.gitstatus.sdPlugin/incoming')
function deck(t,settings) {
  let time=0
  const sent=[]
  const ws={readyState:1,send:s=>sent.push(JSON.parse(s))}
  connect(ws,'demo','registerPlugin',()=>time)
  t.after(()=>ws.onclose())
  const emit=(event,extra={})=>ws.onmessage({data:JSON.stringify({event,context:'demo',payload:{settings,...extra}})})
  emit('willAppear')
  const advance=ms=>{ time+=ms }
  const press=ms=>{ emit('keyDown'); advance(ms); return emit('keyUp') }
  const svg=()=>Buffer.from(sent.filter(m=>m.event==='setImage').at(-1).payload.image.split(',')[1],'base64').toString()
  return {emit,advance,press,sent,svg}
}

test('release selects one gesture, fetches and pins a fast-forward only when configured',async t=>{
  const {folder,git,head,target}=behindFixture(t)
  git('update-ref','refs/remotes/origin/main',head)
  const {emit,advance,press,sent,svg}=deck(t,{folder,longAction:'pull'})
  await press(699)
  assert.equal(sent.filter(m=>m.event==='openUrl').length,1)
  assert.equal(git('rev-parse','HEAD').trim(),head)
  emit('keyDown')
  advance(700)
  emit('keyDown')
  await emit('keyUp')
  await press(16000)
  assert.equal(git('rev-parse','HEAD').trim(),head)
  const running=press(700)
  await emit('keyUp')
  await press(800)
  await running
  assert.match(svg(),/PULLED/)
  assert.equal(git('rev-parse','HEAD').trim(),target)
  assert.equal(sent.filter(m=>m.event==='showAlert').length,1)
  await press(750)
  assert.match(svg(),/UP TO DATE/)
  assert.equal(sent.filter(m=>m.event==='showOk').length,1)
})

test('legacy hold reviews, settings and disappearance cancel pending approvals',async t=>{
  const {folder,git,head}=behindFixture(t)
  const settings={folder}
  const {emit,advance,press,sent}=deck(t,settings)
  await press(1000)
  assert.equal(sent.filter(m=>m.event==='openUrl').length,1)
  settings.longAction=settings.shortAction='pull'
  emit('didReceiveSettings')
  for (const event of ['didReceiveSettings','willDisappear']) {
    emit('keyDown')
    advance(900)
    emit(event)
    await emit('keyUp')
  }
  emit('willAppear')
  const pending=press(10)
  emit('willDisappear')
  await pending
  assert.equal(git('rev-parse','HEAD').trim(),head)
})

test('none, refresh and fetch never approve a working tree update',async t=>{
  const {folder,git,head,target}=behindFixture(t)
  git('update-ref','refs/remotes/origin/main',head)
  const settings={folder,shortAction:'none',longAction:'refresh',autoFetch:true}
  const {emit,press,sent}=deck(t,settings)
  await press(10)
  assert.equal(sent.length,0)
  await press(800)
  assert.equal(git('rev-parse','@{u}').trim(),head)
  settings.shortAction='fetch'
  emit('didReceiveSettings')
  await press(10)
  assert.equal(git('rev-parse','@{u}').trim(),target)
  assert.equal(git('rev-parse','HEAD').trim(),head)
  assert.ok(!sent.some(m=>m.event==='openUrl'))
})

test('key approvals refuse unsafe states, stale context, and concurrent browser pull',async t=>{
  const {folder,git,write,head,target,remote}=behindFixture(t)
  const attempt=()=>keyPull(folder,()=>true)
  const review=await incoming(folder,await status({folder,autoFetch:true}))
  write('mine','untracked')
  assert.equal(await attempt(),'SKIPPED')
  git('add','mine')
  assert.equal(await attempt(),'SKIPPED')
  git('restore','--staged','mine')
  fs.unlinkSync(path.join(folder,'mine'))
  write('.git/MERGE_HEAD',target)
  assert.equal(await attempt(),'SKIPPED')
  fs.unlinkSync(path.join(folder,'.git/MERGE_HEAD'))
  git('checkout','-q','--detach')
  assert.equal(await attempt(),'SKIPPED')
  git('checkout','-q','main')
  git('branch','--unset-upstream')
  assert.equal(await attempt(),'SKIPPED')
  git('branch','--set-upstream-to=origin/main')
  let checks=0
  const pending=keyPull(folder,()=>++checks<3)
  await assert.rejects(pull(folder+'/.',review,()=>true),/already running/)
  await assert.rejects(pending,/Revision changed/)
  assert.equal(git('rev-parse','HEAD').trim(),head)
  git('commit','--allow-empty','-qm','diverge')
  const local=git('rev-parse','HEAD')
  assert.equal(await attempt(),'SKIPPED')
  fs.renameSync(remote,remote+'-offline')
  await assert.rejects(attempt)
  assert.equal(git('rev-parse','HEAD'),local)
})

test('inspector defaults to review and preserves existing settings when enabling pull',()=>{
  const html=fs.readFileSync(path.join(__dirname,'com.marlonvibes.gitstatus.sdPlugin/settings.html'),'utf8')
  const controls=Array.from(html.matchAll(/<(?:input|select) [^>]*id="(\w+)"/g),([,id])=>({
    id,options:[],add(option){ this.options.push(option.value) }
  }))
  const find=id=>controls.find(c=>c.id===id)
  const sent=[]
  const context={
    document:{getElementById:find,querySelectorAll:()=>controls},
    Option:class { constructor(name,value){ this.value=value } },
    WebSocket:class { send(data){ sent.push(JSON.parse(data)) } }
  }
  require('node:vm').runInNewContext(html.split('<script>')[1].split('</script>')[0],context)
  const settings={folder:'/example/demo',label:'Demo',short:false,autoFetch:true,other:42}
  context.connectElgatoStreamDeckSocket(1,'id','register',null,JSON.stringify({payload:{settings}}))
  for (const id of ['shortAction','longAction']) {
    assert.equal(find(id).value,'review')
    assert.deepEqual(find(id).options,['review','pull','refresh','fetch','none'])
  }
  find('longAction').value='pull'
  find('longAction').oninput()
  assert.deepEqual(sent[0].payload,{...settings,shortAction:'review',longAction:'pull'})
})

test('key pull rechecks a switched branch even at the same commit and upstream',async t=>{
  const {folder,git,head}=behindFixture(t)
  git('branch','--track','alternate','origin/main')
  git('branch','-f','alternate',head)
  let calls=0
  await assert.rejects(keyPull(folder,()=>{
    if (++calls===2) git('checkout','-q','alternate')
    return true
  }),/branch changed/)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})

test('multi actions and inconsistent gesture settings cannot approve a pull',async t=>{
  const {folder,git,head}=behindFixture(t)
  const {emit,sent}=deck(t,{folder,shortAction:'pull'})
  for (const extra of [{isInMultiAction:true},{settings:{folder}},{settings:{folder:folder+'-other',shortAction:'pull'}}]) {
    emit('keyDown',extra)
    await emit('keyUp')
    emit('keyDown')
    await emit('keyUp',extra)
  }
  emit('willDisappear')
  assert.equal(sent.length,0)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})

test('fetch cannot follow a symbolic tracking ref into another local branch',async t=>{
  const {folder,git,head}=behindFixture(t)
  git('branch','other',head)
  git('symbolic-ref','refs/remotes/origin/main','refs/heads/other')
  await assert.rejects(keyPull(folder,()=>true),/Symbolic fetch destination/)
  assert.equal(git('rev-parse','other').trim(),head)
  assert.equal(git('rev-parse','HEAD').trim(),head)
})
