import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readRelease, saveRelease, revision } from '../src/release.js';
import { verifyCommit } from '../src/updates.js';

export async function verifyUpgrade(repo, root, allowed, key) {
  const git=(...args)=>execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null',...args],{
    cwd:repo,encoding:'utf8',env:{PATH:'/usr/bin:/bin',HOME:repo,GIT_CONFIG_NOSYSTEM:'1',
      GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0'}
  }).trim();
  const state=readRelease(root);
  if (!state || state.pending) throw Error('Expected an enabled installation without a pending trial');
  const sha=revision(git('rev-parse','HEAD'));
  if (git('status','--porcelain','--untracked-files=all')) throw Error('Use a clean signed checkout');
  await verifyCommit(repo,sha,allowed,key);
  git('merge-base','--is-ancestor',revision(state.active),sha);
  if (sha===state.active) throw Error('Already installed');
  const active=state.active===state.base ? root : path.join(root,'.updates',state.active);
  const versionAt=dir=>/vendor\/agy-(\d+\.\d+\.\d+)\//.exec(
    fs.readFileSync(path.join(dir,'src/pulse-bundle.js'),'utf8'))?.[1];
  const before=versionAt(active), after=versionAt(repo);
  const newer=(a,b)=>{
    if (!a || !b) return false;
    const x=a.split('.').map(Number), y=b.split('.').map(Number);
    for(let i=0;i<3;i++) if(x[i]!==y[i]) return x[i]>y[i];
    return false;
  };
  if (!newer(after,before)) throw Error('Expected a newer renderer version');
  return sha;
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [root,allowed,stage]=process.argv.slice(2);
  const sha=await verifyUpgrade(process.cwd(),root,allowed);
  fs.mkdirSync(path.join(stage,'.updates'),{recursive:true});
  saveRelease(stage,{base:sha,active:sha});
  console.log(sha);
}
