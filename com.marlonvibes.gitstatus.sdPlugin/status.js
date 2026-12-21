const {execFile} = require('node:child_process')
const {promisify} = require('node:util')
const {homedir} = require('node:os')
const path = require('node:path')
const run = promisify(execFile)

function parse(output) {
  let count = 0, conflict = false, tracking = 'No upstream'
  const records = output.split('\0')
  for (let i=0; i<records.length; i++) {
    const record = records[i]
    if (!record) continue
    if (record.startsWith('# branch.head (detached)')) tracking = 'Detached'
    if (record.startsWith('# branch.ab ')) {
      const [,ahead,behind] = record.match(/\+(\d+) -(\d+)/)
      tracking = ahead === '0' && behind === '0' ? 'In sync' : '↑'+ahead+'  ↓'+behind
    }
    if (record.startsWith('# ')) continue
    if (!/^[12u?] /.test(record)) throw Error('Unexpected Git record')
    if (record[0] === '2') i++ // Original path of a rename or copy.
    if (record[0] === 'u') conflict = true
    count++
  }
  return {count, conflict, tracking}
}

async function status({folder='',label=''}) {
  const cwd = folder.trim().replace(/^~\//, () => homedir()+'/')
  const name = label.trim() || path.basename(cwd) || 'Git'
  if (!cwd) return {name, text:'Set path', detail:'Select key',color:'#94acc8'}
  const unavailable = {name,text:'Check path',detail:'Unavailable',color:'#abb5c7'}
  if (!path.isAbsolute(cwd)) return unavailable
  const git = async args => (await run('/usr/bin/git',
    ['--no-optional-locks','-c','core.fsmonitor=false',...args],
    {cwd, timeout:8000, maxBuffer:16*1024*1024,
     env:{HOME:homedir(),PATH:'/usr/bin:/bin',GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1'}})).stdout
  try {
    if (await git(['rev-parse','--show-prefix']) !== '\n') return unavailable
    const {count, conflict, tracking} = parse(await git([
      'status','--porcelain=v2','--branch','-z','--untracked-files=all','--ignore-submodules=none']))
    return {name,text:count ? count+' file'+(count===1?'':'s') : 'Clean',
      detail:conflict?'Conflict':tracking,
      color:conflict?'#ff7379':count?'#ffc05b':tracking==='In sync'?'#61eabb':'#8fc5ff'}
  } catch { return unavailable }
}
module.exports = {status,parse}
