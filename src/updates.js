import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { revision } from './release.js';

const run = promisify(execFile);
const origin = 'https://github.com/laxino23/codex-context-dashboard.git';
const publisher = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF+7qiw9rwScS4/m5e9nTDRPjjmbg+oUIGsA6m05RwJd';
const branch = 'refs/heads/main';
const automaticCheckIntervalMs = 6 * 60 * 60 * 1000;

// Do not inherit URL rewrites, hooks, credential helpers or the user's project.
async function git(cwd,...args) {
  const {stdout} = await run('/usr/bin/git',[
    '-c','core.hooksPath=/dev/null','-c','http.followRedirects=false',
    '-c','fetch.fsckObjects=true','-c','protocol.allow=never','-c','protocol.https.allow=always',
    ...args,
  ],{cwd,timeout:45000,maxBuffer:4*1024*1024,env:{
    PATH:'/usr/bin:/bin',HOME:cwd,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1',LC_ALL:'C',
  }});
  return stdout.trim();
}

export async function verifyCommit(repo,sha,allowedFile,key=publisher) {
  revision(sha);
  fs.writeFileSync(allowedFile,'dashboard '+key+'\n',{mode:0o600,flag:'wx'});
  const commit = await git(repo,'cat-file','commit',sha);
  if (!/^gpgsig -----BEGIN SSH SIGNATURE-----$/m.test(commit.split('\n\n')[0]))
    throw Error('Missing SSH commit signature');
  await git(repo,'-c','gpg.ssh.allowedSignersFile='+allowedFile,'verify-commit',sha);
}

export async function extractRelease(repo,sha,base,root,dir) {
  await git(repo,'merge-base','--is-ancestor',revision(base),revision(sha));
  const tree = await git(repo,'ls-tree','-r','-z',sha,'--','src','package.json','vendor.sha256');
  const files = tree.split('\0').filter(Boolean).map(line=>{
    const item = /^100644 blob [a-f0-9]{40}\t(src\/[a-z0-9-]+\.(?:js|cjs|css|html)|package\.json|vendor\.sha256)$/.exec(line);
    if (!item) throw Error('Unsupported dashboard file');
    return item[1];
  });
  if (!files.includes('src/service.js') || files.length>200) throw Error('Incompatible dashboard');
  await git(repo,'read-tree',sha);
  await git(repo,'checkout-index','--prefix='+dir+'/','--',...files);
  const manifest = JSON.parse(fs.readFileSync(join(dir,'package.json'),'utf8'));
  if (manifest.name!=='codex-context-dashboard' || !/^1\.\d+\.\d+$/.test(manifest.version))
    throw Error('Invalid dashboard package');
  const hashes = fs.readFileSync(join(root,'vendor.sha256'));
  if (!hashes.equals(fs.readFileSync(join(dir,'vendor.sha256')))) throw Error('Vendor upgrade required');
  fs.symlinkSync(join(root,'vendor'),join(dir,'vendor'));
  await run('/usr/bin/shasum',['-a','256','-c','vendor.sha256'],{cwd:dir,timeout:10000});
  // Import the runtime without starting any listeners, CLI jobs or desktop connections.
  await run(process.execPath,['--input-type=module','-e',`
    import { start } from './src/service.js';
    import { buildPulseBundle } from './src/pulse-bundle.js';
    if (typeof start !== 'function') process.exit(1);
    new Function('return ' + buildPulseBundle('check',{}));
  `],{cwd:dir,timeout:15000});
}

export async function stageUpdate({root,sha,state}) {
  const cache = join(root,'.updates');
  const remote = await git(cache,'ls-remote','--exit-code',origin,branch);
  const head = revision(remote.split('\t')[0]);
  if (head===sha || head===state.ancestor) return null;
  if (head===state.failed) throw Error('Previously failed build');
  const work = fs.mkdtempSync(join(cache,'stage-'));
  try {
    const repo = join(work,'repo');
    const dir = join(work,'release');
    await git(work,'init','--quiet',repo);
    await git(repo,'fetch','--no-tags','--no-recurse-submodules',origin,branch);
    if (await git(repo,'rev-parse','FETCH_HEAD')!==head) throw Error('Branch moved');
    await verifyCommit(repo,head,join(work,'allowed'));
    await extractRelease(repo,head,sha,root,dir);
    // A service restart can leave a previously staged, unactivated release.
    const target = join(cache,head);
    if (fs.existsSync(target)) fs.renameSync(target,join(work,'stale'));
    fs.renameSync(dir,target);
    return head;
  } finally { fs.rmSync(work,{recursive:true,force:true}); }
}

export function updater(release,reload,stage=stageUpdate) {
  let phase='waiting', checked=0, ready, healthy=0, installAfter;
  async function check() {
    if (phase==='checking' || ready || Date.now()-checked<30000) return;
    phase='checking';
    try {
      ready = await stage(release);
      installAfter=undefined;
      phase = ready ? 'ready' : 'current';
    } catch (err) {
      phase='failed';
      console.warn('[updates] Check failed',err.code ?? err.message.split('\n')[0]);
    } finally { checked=Date.now(); }
  }
  return {
    info:()=>({phase,checked}),
    request:check,
    tick(status,now=Date.now()) {
      if (++healthy===3) release.confirm();
      if (healthy<3) return;
      if (!ready) {
        if (now-checked>=automaticCheckIntervalMs) void check();
        return;
      }
      // Never restart on the same poll that first delivers the ready state.
      if (status.updateNotice==='shown') installAfter ??= now+8000;
      if (status.updateNotice!=='install' && (installAfter==null || now<installAfter)) return;
      if (!status.canReload || status.action || status.next || status.optimize || status.side || status.parked?.length ||
          Object.keys(status.changes || {}).length) return;
      try {
        release.activate(ready);
        reload();
      } catch {
        phase='failed';
        ready=null;
        checked=Date.now();
      }
    },
  };
}
