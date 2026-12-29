const {git}=require('./status')

// Two pinned revisions give the net push. A single ID compares that commit
// with its first parent, or the empty tree for a root commit.
const diff=['diff-tree','--root','--no-commit-id','--diff-merges=first-parent','-r',
  '--no-color','--no-renames','--no-relative','--no-ext-diff','--no-textconv','--submodule=short','--ignore-submodules=none']

async function changedFiles(cwd,revisions) {
  const raw=await git(cwd,[...diff,'--raw','--numstat','-z',...revisions,'--'])
  const records=raw.split('\0'), files=[]
  // Git emits status/path pairs, then line counts with the same literal paths.
  let i=0
  while (records[i]?.startsWith(':')) {
    files.push({xy:records[i++].at(-1),name:records[i++]})
  }
  for (const file of files) {
    const stats=records[i++]?.match(/^(\d+|-)\t(\d+|-)\t(.*)$/s)
    if (!stats || stats[3]!==file.name) throw Error('Unexpected Git statistics')
    file.added=stats[1]==='-'?null:Number(stats[1])
    file.deleted=stats[2]==='-'?null:Number(stats[2])
  }
  return files
}

async function outgoing(cwd,data,review={}) {
  const result={entries:[],files:[]}
  if (!data.ahead) {
    if (data.ahead===null) result.reason='No upstream comparison available.'
    return result
  }
  try {
    // A local tracking branch can be reviewed even though Pull requires a remote.
    const head=data.oid
    const target=review.pin?.target ||
      (await git(cwd,['rev-parse','--verify','--end-of-options',data.branch+'@{upstream}^{commit}'])).trim()
    const log=await git(cwd,['log','-100','--no-show-signature','--no-notes','--format=%H%x00%h%x00%s','-z',target+'..'+head,'--'])
    const fields=log.split('\0')
    for (let i=0;i+2<fields.length;i+=3) {
      result.entries.push({oid:fields[i],sha:fields[i+1],subject:fields[i+2]})
    }
    const base=review.pin?.head===head?review.base:(await git(cwd,['merge-base',head,target])).trim()
    result.revisions=[base,head]
    result.files=await changedFiles(cwd,result.revisions)
  } catch {
    result.reason=result.entries.length?'Combined diff unavailable. Select a commit.':'Unable to read outgoing commits.'
  }
  return result
}

async function outgoingPatch(cwd,review,file,entry) {
  const revisions=entry?[entry.oid]:review.revisions
  const patch=await git(cwd,[...diff,'-p','--diff-filter='+file.xy,...revisions,'--',file.name],{patch:true})
  return [[entry?'Commit '+entry.sha:'Pending push',patch]]
}

module.exports={outgoing,changedFiles,outgoingPatch}
