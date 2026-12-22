const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')

// Only search absolute directories. Never resolve a program from the checkout.
function runtime(platform=process.platform,source=process.env,home=os.homedir(),canRun=executable) {
  const windows=platform==='win32'
  const paths=windows ? path.win32 : path.posix
  const inherited=(source.PATH || source.Path || '').split(paths.delimiter)
  const defaults=windows ? [
    source.SystemRoot && paths.join(source.SystemRoot,'System32'),
    source.ProgramFiles && paths.join(source.ProgramFiles,'Git','cmd'),
    source.ProgramFiles && paths.join(source.ProgramFiles,'GitHub CLI'),
    source.LOCALAPPDATA && paths.join(source.LOCALAPPDATA,'Programs','Git','cmd')
  ] : ['/usr/bin','/bin','/opt/homebrew/bin','/usr/local/bin']
  const dirs=[...new Set([...defaults,...inherited].filter(dir=>dir &&
    paths.isAbsolute(dir) && (!windows || /^[A-Za-z]:[\\/]/.test(dir))))]
  const git=dirs.map(dir=>paths.join(dir,windows?'git.exe':'git')).find(canRun)
  const env={HOME:home,PATH:dirs.join(paths.delimiter),LC_ALL:'C',
    GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_LITERAL_PATHSPECS:'1',
    GIT_SSH_COMMAND:'ssh -o BatchMode=yes -o StrictHostKeyChecking=yes',
    GIT_ASKPASS:'',GCM_INTERACTIVE:'Never'}
  const pass=['SSH_AUTH_SOCK','XDG_CONFIG_HOME']
  if (windows) pass.push('SystemRoot','WINDIR','COMSPEC','PATHEXT','USERPROFILE',
    'APPDATA','LOCALAPPDATA','ProgramFiles','ProgramData','TEMP','TMP')
  for (const key of pass) if (source[key]) env[key]=source[key]
  return {git,env}
}
function executable(file) {
  try {
    fs.accessSync(file,fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch { return false }
}
module.exports={runtime}
