import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function githubName(remote) {
  const match = /^(?:git@github\.com:|(?:https?|ssh):\/\/(?:[^/\s@]+@)?github\.com\/)([a-z0-9-]{1,39}\/[a-z0-9_.-]{1,104})\/?$/i.exec(remote);
  const name=match?.[1].replace(/\.git$/i,'');
  return name && !/\/\.+$/.test(name) ? name : null;
}

function git(cwd,...args) {
  return execFileSync('/usr/bin/git',['--no-optional-locks','-c','core.fsmonitor=false',
    '-c','core.hooksPath=/dev/null','-c','submodule.recurse=false',...args], {
    cwd,encoding:'utf8',timeout:args.includes('switch')?30000:2500,maxBuffer:8*1024*1024,stdio:['ignore','pipe','ignore'],
    env:{HOME:process.env.HOME,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
      GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',LC_ALL:'C'},
  }).replace(/\n$/,'');
}

// Repository-defined conversion filters can run while Git compares tracked files.
// Avoid automatic status reads and branch changes when a project requires them.
function hasFilters(cwd) {
  try {
    git(cwd,'config','--local','--includes','--name-only','--get-regexp','^filter\\..*\\.(clean|smudge|process)$');
    return true;
  } catch (e) { return e.status!==1; }
}

export function parseStatus(raw) {
  const rows=raw.split('\0');
  let dirty=0,ahead=null,behind=null;
  for (let i=0;i<rows.length;i++) {
    const row=rows[i];
    if (/^[12u?] /.test(row)) dirty++;
    if (row.startsWith('2 ')) i++;
    const ab=/^# branch\.ab \+(\d+) -(\d+)$/.exec(row);
    if (ab) {ahead=Number(ab[1]);behind=Number(ab[2]);}
  }
  return {dirty,ahead,behind};
}

export function repository(cwd) {
  if (!cwd) return null;
  let root;
  try { root=git(cwd,'rev-parse','--show-toplevel'); }
  catch (e) {
    if (e.status!==128) return null;
    for (let dir=cwd;dir!==path.dirname(dir);dir=path.dirname(dir)) {
      if (fs.existsSync(path.join(dir,'.git'))) return null;
    }
    return {git:false,branch:'',github:null};
  }
  try {
    const key=createHash('sha256').update(root).digest('hex').slice(0,24);
    const name=path.basename(root).replace(/\p{C}/gu,'');
    let branch='HEAD';
    try { branch=git(cwd,'symbolic-ref','--short','-q','HEAD'); } catch {}
    if (/[\p{C}]/u.test(branch)) return null;
    const refs=git(cwd,'for-each-ref','--format=%(refname:strip=2)%09%(upstream:remotename)%09%(worktreepath)','refs/heads');
    let upstream;
    const branches=[];
    for (const line of refs.split('\n')) {
      const [ref,remote,tree]=line.split('\t');
      if (!ref || /[\p{C}]/u.test(ref)) continue;
      if (ref===branch) upstream=remote;
      branches.push({ref,busy:!!tree && ref!==branch});
    }
    if (branch!=='HEAD' && !branches.some(x=>x.ref===branch)) branches.unshift({ref:branch,busy:false});
    let entries='';
    try { entries=git(cwd,'config','--local','--no-includes','--get-regexp','^remote\\..*\\.url$'); }
    catch (e) { if (e.status!==1) return null; }
    const remotes=new Map();
    for (const line of entries.split('\n')) {
      const m=/^remote\.(.+?)\.url (.+)$/.exec(line);
      if (m && githubName(m[2])) remotes.set(m[1],githubName(m[2]));
    }
    const github=remotes.get(upstream)||remotes.get('origin')||[...remotes.values()][0]||null;
    let dirty=null, sync=null;
    try {
      if (hasFilters(cwd)) throw Error('Manual Git check required');
      const raw=git(cwd,'status','--porcelain=v2','-z','--branch','--untracked-files=all','--ignore-submodules=dirty');
      const counts=parseStatus(raw);
      dirty=counts.dirty;
      if (github && remotes.has(upstream) && counts.ahead!==null) {
        const files=git(cwd,'diff','--name-only','--no-ext-diff','--no-textconv','--find-renames','-z','HEAD','@{upstream}','--');
        sync={ahead:counts.ahead,behind:counts.behind,files:files.split('\0').length-1};
      }
    } catch { /* An unknown count must not be rendered as zero. */ }
    return {git:true,key,name,branch,branches,github,dirty,sync};
  } catch { return null; }
}

export function switchBranch(cwd,action,language='zh-CN') {
  const tr=(zh,en)=>language==='en'?en:zh;
  const repo=repository(cwd);
  if (!repo?.git || repo.key!==action.key || repo.branch!==action.from) return tr('仓库状态已变化，请刷新','Repository changed. Refresh and try again.');
  if (repo.dirty===null) return tr('无法安全检查工作区，请手动处理分支','Cannot safely inspect this checkout. Manage branches manually.');
  const target=action.target;
  if (typeof target!=='string'||!target||target.length>255||/^[\-@]|[\p{C}]/u.test(target)) return tr('分支名无效','Invalid branch name');
  const selected=repo.branches.find(x=>x.ref===target);
  if (action.kind==='switch') {
    if (!selected || selected.busy) return tr('分支不存在或已被其他工作树使用','Branch missing or in use by another worktree');
    if (repo.dirty!==0) return tr('请先处理未提交改动，再切换分支','Commit or resolve local changes before switching branches.');
  } else if (action.kind!=='create' || selected) return tr('请使用未占用的分支名','Choose an unused branch name.');
  try {
    if (git(cwd,'check-ref-format','--branch',target)!==target) return tr('分支名无效','Invalid branch name');
    git(cwd,'switch','--no-guess','--no-overwrite-ignore',action.kind==='create'?'-c':'--',target);
    return tr('已切换到 ','Switched to ')+target;
  } catch { return tr('操作未完成，请检查分支名和工作区状态','Check the branch name and working tree.'); }
}

export function repositoryLookup() {
  let previous,expires=0,value;
  return (cwd,action,language)=>{
    if (!cwd) return {repository:null};
    const notice=action && action.kind!=='refresh' ? switchBranch(cwd,action,language) : null;
    if (action || previous!==cwd || Date.now()>=expires) {
      previous=cwd;
      value=repository(cwd);
      expires=Date.now()+10000;
    }
    return {repository:value,notice:action?.kind==='refresh'?(language==='en'?'Local status refreshed':'已刷新本地状态'):notice};
  };
}
