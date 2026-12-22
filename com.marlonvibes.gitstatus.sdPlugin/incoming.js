const {git,inspect,remoteInfo,updateRemote,fetchProblem}=require('./status')
const {existsSync}=require('node:fs')
const {join}=require('node:path')

async function snapshot(cwd,branch) {
  const {remote,source,dest}=await remoteInfo(cwd,branch)
  const head=(await git(cwd,['rev-parse','--verify','HEAD'])).trim()
  const target=(await git(cwd,['rev-parse','--verify',dest+'^{commit}'])).trim()
  return {branch,head,target,remote,source,dest}
}
async function inProgress(cwd) {
  const dir=(await git(cwd,['rev-parse','--absolute-git-dir'])).trimEnd()
  return ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-apply','rebase-merge','sequencer','BISECT_LOG','index.lock']
    .some(name=>existsSync(join(dir,name)))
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
async function pull(cwd,review,current) {
  if (!review?.pin || review.reason || active.has(cwd)) throw Error('Pull unavailable. Refresh the review.')
  active.add(cwd)
  try {
    const pin=review.pin
    async function check() {
      const now=await inspect(cwd)
      if (now.count || now.branch!==pin.branch || now.ahead!==0 || !now.behind || await inProgress(cwd))
        throw Error('Working tree or branch changed. Review again.')
      if (JSON.stringify(await snapshot(cwd,now.branch))!==JSON.stringify(pin) || !current())
        throw Error('Revision changed. Review the latest changes before pulling.')
    }
    await check()
    try { await updateRemote(cwd,pin.branch) }
    catch (e) { throw Error(fetchProblem(e)) }
    await check()
    // Never pass a moving branch name to the operation that updates files.
    await git(cwd,['-c','submodule.recurse=false','merge','--ff-only','--no-autostash',
      '--no-overwrite-ignore','--no-edit',pin.target])
    if ((await git(cwd,['rev-parse','HEAD'])).trim()!==pin.target)
      throw Error('HEAD changed. Check the repository.')
  } finally { active.delete(cwd) }
}
module.exports={incoming,incomingPatch,pull}
