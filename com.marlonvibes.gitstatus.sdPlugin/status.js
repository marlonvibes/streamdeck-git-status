const {execFile} = require('node:child_process')
const {promisify} = require('node:util')
const {homedir} = require('node:os')
const path = require('node:path')
const run = promisify(execFile)
const {runtime}=require('./runtime')
const {git:program,env}=runtime()

function parse(output) {
  const files = []
  let conflict = false, tracking = 'No upstream', branch = '', upstream = ''
  let oid = '', ahead = null, behind = null
  const records = output.split('\0')
  for (let i=0; i<records.length; i++) {
    const record = records[i]
    if (!record) continue
    if (record.startsWith('# branch.oid ')) oid=record.slice(13)
    if (record.startsWith('# branch.head ')) {
      branch = record.slice(14)
      if (branch === '(detached)') tracking = 'Detached'
    }
    if (record.startsWith('# branch.upstream ')) upstream = record.slice(18)
    if (record.startsWith('# branch.ab ')) {
      const match = record.match(/\+(\d+) -(\d+)/)
      ahead = Number(match[1])
      behind = Number(match[2])
      tracking = !ahead && !behind ? 'In sync' : '↑'+ahead+'  ↓'+behind
    }
    if (record.startsWith('# ')) continue
    // Porcelain v2 has a fixed number of fields before the raw path.
    const fields = {'1':8,'2':9,u:10,'?':1}[record[0]]
    if (!fields) throw Error('Unexpected Git record')
    const name = record.split(' ').slice(fields).join(' ')
    const xy = record[0] === '?' ? '??' : record.slice(2,4)
    if (record[0] === 'u') conflict = true
    files.push({name,xy,original:record[0] === '2' ? records[++i] : undefined})
  }
  return {oid,count:files.length, files, conflict, tracking, branch, upstream, ahead, behind}
}

function directory(folder='') {
  return folder.trim().replace(/^~\//, () => homedir()+'/')
}
function shortName(folder,label='',short=true) {
  const base = path.basename(directory(folder)) || 'Git'
  const words = base.split(/[-_.\s]+/).filter(Boolean)
  const auto = words.length>1 ? words.map(w=>w[0]).join('') : base.slice(0,4)
  return label.trim() || (short ? auto.toUpperCase() : base)
}
async function git(cwd,args,{fetch=false,patch=false}={}) {
  if (!program) throw Error('Git unavailable')
  try {
    const result = await run(program,
      ['--no-optional-locks','-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null',...args],
      {cwd,windowsHide:true, timeout:fetch?20000:8000, maxBuffer:patch?1024*1024:16*1024*1024,env})
    return result.stdout
  } catch (e) {
    if (patch && args.includes('--no-index') && e.code===1) return e.stdout
    throw e
  }
}
async function inspect(cwd) {
  if (!path.isAbsolute(cwd) || await git(cwd,['rev-parse','--show-prefix']) !== '\n') throw Error('Invalid root')
  return parse(await git(cwd,['status','--porcelain=v2','--branch','--ahead-behind','-z',
    '--untracked-files=all','--ignore-submodules=none']))
}

// Only update the configured remote tracking ref. Never merge or touch the working tree.
async function remoteInfo(cwd,branch) {
  const ref = 'refs/heads/'+branch
  const format = '%(refname)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream)'
  const [local,remote,source,dest] = (await git(cwd,['for-each-ref','--format='+format,ref])).trim().split('\0')
  if (local!==ref || !remote || remote==='.' || !source.startsWith('refs/heads/') ||
      !dest.startsWith('refs/remotes/')) throw Error('No remote tracking branch')
  return {remote,source,dest}
}
async function updateRemote(cwd,branch,tracking,pinResult=false) {
  const {remote,source,dest}=tracking || await remoteInfo(cwd,branch)
  // A symbolic tracking ref could redirect fetch into another branch.
  const symbolic=await git(cwd,['symbolic-ref','-q',dest]).catch(error=>{
    if (error.code!==1) throw error
  })
  if (symbolic) throw Error('Symbolic fetch destination')
  const output=await git(cwd,['fetch',...(pinResult?['--porcelain','--verbose']:[]),
    '--no-tags','--no-recurse-submodules','--no-write-fetch-head',
    '--no-auto-maintenance','--refmap=','--',remote,'+'+source+':'+dest],{fetch:true})
  if (pinResult) {
    // Porcelain starts with a one-character flag (possibly a space).
    const [old,target,ref,...extra]=output.slice(1).trim().split(/\s+/)
    if (!old || ref!==dest || extra.length || !/^[a-f0-9]+$/.test(target)) throw Error('Unexpected fetch result')
    return target
  }
}

async function status({folder='',label='',short=true,autoFetch=false},memory={},force=false) {
  const cwd = directory(folder)
  const name = shortName(folder,label,short)
  if (!program) return {name,text:'Missing Git',detail:'Git unavailable',color:'#abb5c7'}
  if (!cwd) return {name,text:'Set path',detail:'Select key',color:'#94acc8'}
  try {
    let data = await inspect(cwd)
    const target = JSON.stringify([cwd,data.branch,data.upstream])
    if (autoFetch && data.upstream) {
      if (force || memory.target!==target || Date.now()-memory.attempt>=600000) {
        memory.target=target
        memory.attempt=Date.now()
        try {
          await updateRemote(cwd,data.branch)
          memory.checked=Date.now()
          memory.failed=false
          memory.problem=''
        } catch (error) {
          memory.failed=true
          memory.problem=fetchProblem(error)
        }
        data=await inspect(cwd)
        if (target!==JSON.stringify([cwd,data.branch,data.upstream])) memory.failed=true
      }
      data.stale=memory.failed
      if (data.stale) data.problem=memory.problem
      if (!data.stale) data.checked=memory.checked
    }
    const {count,conflict,tracking,ahead,behind,stale}=data
    const color = conflict || (ahead && behind) ? '#ff7379' : count ? '#ffc05b' :
      stale || ahead===null ? '#abb5c7' : ahead || behind ? '#8fc5ff' : '#61eabb'
    return {...data,name,repo:path.basename(cwd),text:count ? count+' file'+(count===1?'':'s') : 'Clean',
      detail:conflict?'Conflict':/authentication/i.test(data.problem)?'Auth':tracking,color}
  } catch { return {name,text:'Check path',detail:'Unavailable',color:'#abb5c7'} }
}

async function commits(cwd,data) {
  if (!data.ahead) return []
  const output=await git(cwd,['log','-100','--no-show-signature','--format=%h %s','@{upstream}..HEAD','--'])
  return output.trimEnd().split('\n').filter(Boolean)
}
async function patches(cwd,file) {
  const args=['diff','--no-color','--no-ext-diff','--no-textconv','--no-relative']
  const diff = extra=>git(cwd,[...args,...extra],{patch:true})
  const {name,xy,original}=file
  if (xy==='??') return [['Untracked',await diff(['--no-index','--','/dev/null',name])]]
  const result=[]
  const paths=original?[original,name]:[name]
  if (xy[0]!=='.' && !['DD','AU','UD','UA','DU','AA','UU'].includes(xy))
    result.push(['Staged',await diff(['--cached','--',...paths])])
  if (xy[1]!=='.') result.push(['Working tree',await diff(['--',...paths])])
  return result
}
function fetchProblem(error) {
  const message=error.stderr || error.message || ''
  if (/credential[^\n]*not a git command|not found.*credential|: (?:command )?not found|cannot run .*credential|is not recognized/i.test(message))
    return 'Authentication helper unavailable. Check your Git credential helper path and restart Stream Deck.'
  if (/publickey|host key verification/i.test(message))
    return 'SSH authentication failed. Verify the host and your SSH agent in a terminal.'
  if (/authenticat|askpass|username|permission denied|terminal prompts|repository not found/i.test(message))
    return 'Authentication failed. Check repository access and the Git credential helper.'
  if (/could not resolve|connection|timed out|connect to/i.test(message) || error.killed)
    return 'Remote unavailable. Check your connection and try again.'
  if (/remote ref|tracking branch/i.test(message)) return 'Check the upstream branch and remote configuration.'
  return 'Fetch failed. Check the remote in your terminal.'
}
module.exports={git,inspect,remoteInfo,updateRemote,fetchProblem,status,parse,directory,shortName,commits,patches}
