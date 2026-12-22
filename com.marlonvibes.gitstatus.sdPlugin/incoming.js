const {git,inspect,remoteInfo,updateRemote,fetchProblem}=require('./status')
const {realpathSync,statSync}=require('node:fs')
const {join,isAbsolute}=require('node:path')

async function snapshot(cwd,branch) {
  const {remote,source,dest}=await remoteInfo(cwd,branch)
  const head=(await git(cwd,['rev-parse','--verify','HEAD'])).trim()
  const target=(await git(cwd,['rev-parse','--verify',dest+'^{commit}'])).trim()
  return {branch,head,target,remote,source,dest}
}
async function inProgress(cwd) {
  const dir=(await git(cwd,['rev-parse','--absolute-git-dir'])).trimEnd()
  return ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','sequencer','BISECT_LOG','index.lock']
    .some(name=>{
      try { statSync(join(dir,name)); return true }
      catch (error) { if (error.code!=='ENOENT') throw error; return false }
    })
}
async function incoming(cwd,data) {
  if (!data.upstream) return {reason:'No upstream configured.'}
  const pin=await snapshot(cwd,data.branch)
  const {head,target}=pin
  const base=(await git(cwd,['merge-base',head,target])).trim()
  const log=await git(cwd,['log','--no-show-signature','--format=%h%x00%an%x00%aI%x00%s','-z',head+'..'+target,'--'])
  const fields=log.split('\0'), entries=[]
  for (let i=0;i+3<fields.length;i+=4) {
    const [sha,author,date,subject]=fields.slice(i,i+4)
    entries.push({sha,author,date,subject})
  }
  const names=(await git(cwd,['diff','--no-ext-diff','--no-textconv','--no-renames','--name-status','-z',base,target,'--'])).split('\0')
  const files=[]
  for (let i=0;i+1<names.length;i+=2) files.push({xy:names[i],name:names[i+1]})
  let reason=''
  if (data.stale) reason=data.problem || 'Fetch failed. Refresh before pulling.'
  else if (!entries.length) reason='No incoming commits.'
  else if (base!==head || data.ahead) reason='Branches diverged. Resolve manually.'
  else if (data.count) reason='Commit or set aside local changes first.'
  else if (await inProgress(cwd)) reason='Finish the current Git operation first.'
  else if (!data.checked) reason='Fetch before pulling.'
  return {pin,base,entries,files,reason}
}
async function incomingPatch(cwd,review,file) {
  return [['Incoming',await git(cwd,['diff','--no-color','--no-ext-diff','--no-textconv','--no-renames',
    review.base,review.pin.target,'--',file.name],{patch:true})]]
}
const active=new Set()
async function exclusive(cwd,run) {
  const root=realpathSync(cwd)
  if (active.has(root)) throw Error('Pull already running.')
  active.add(root)
  try { return await run(root) }
  finally { active.delete(root) }
}
async function check(cwd,pin,current) {
  const now=await inspect(cwd)
  if (now.count || now.branch!==pin.branch || now.ahead!==0 || !now.behind || await inProgress(cwd))
    throw Error('Working tree or branch changed. Review again.')
  if (now.oid!==pin.head || JSON.stringify(await snapshot(cwd,now.branch))!==JSON.stringify(pin) ||
      (await git(cwd,['symbolic-ref','HEAD'])).trim()!=='refs/heads/'+pin.branch || !current())
    throw Error('Revision changed. Review the latest changes before pulling.')
}
async function fastForward(cwd,pin,current) {
  await check(cwd,pin,current)
  // Never pass a moving branch name to the operation that updates files.
  await git(cwd,['-c','submodule.recurse=false','merge','--ff-only','--no-autostash',
    '--no-squash','--no-overwrite-ignore','--no-edit',pin.target])
  const after=await inspect(cwd)
  if (after.oid!==pin.target || after.branch!==pin.branch)
    throw Error('HEAD changed. Check the repository.')
}
async function pull(cwd,review,current) {
  if (!review?.pin || review.reason) throw Error('Pull unavailable. Refresh the review.')
  return exclusive(cwd,async root=>{
    const pin=review.pin
    await check(root,pin,current)
    try { await updateRemote(root,pin.branch,pin) }
    catch (e) { throw Error(fetchProblem(e)) }
    await fastForward(root,pin,current)
  })
}

// A configured gesture approves the tip fetched now. Browser approvals stay
// bound to the previously displayed tip, even if the remote advances.
async function keyPull(cwd,current) {
  if (!isAbsolute(cwd)) throw Error('Invalid root')
  return exclusive(cwd,async root=>{
    const {branch,oid:head,count,upstream}=await inspect(root)
    if (count || !upstream || !branch || branch==='(detached)' || await inProgress(root)) return 'SKIPPED'
    const tracking=await remoteInfo(root,branch)
    if (!current()) return 'SKIPPED'
    const fetched=await updateRemote(root,branch,tracking,true)
    const pin=await snapshot(root,branch)
    const now=await inspect(root)
    if (pin.target!==fetched || pin.head!==head || now.oid!==head || now.branch!==branch || now.count ||
        Object.keys(tracking).some(k=>pin[k]!==tracking[k]) || !current()) return 'SKIPPED'
    if (pin.target===head) return 'UP TO DATE'
    if (now.ahead!==0 || !now.behind) return 'SKIPPED'
    await fastForward(root,pin,current)
    return 'PULLED'
  })
}
module.exports={incoming,incomingPatch,pull,keyPull}
