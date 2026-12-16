import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootRelease, readRelease, saveRelease } from '../src/release.js';
import { verifyCommit, extractRelease, updater } from '../src/updates.js';

const base='a'.repeat(40), head='b'.repeat(40);
function installation(t) {
  const root=fs.mkdtempSync(join(tmpdir(),'dashboard update-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(join(root,'.updates'));
  saveRelease(root,{base,active:base});
  return root;
}

test('a failed trial falls back before importing code, a confirmed one survives restart',t=>{
  const root=installation(t);
  const installed=bootRelease(root);
  assert.throws(()=>installed.activate('../escape'));
  installed.activate(head);
  const trial=bootRelease(root);
  assert.equal(trial.directory,join(root,'.updates',head));
  assert.deepEqual(readRelease(root),{base,active:base,failed:head});
  assert.equal(bootRelease(root).sha,base);
  trial.confirm();
  assert.equal(bootRelease(root).sha,head);
  assert.deepEqual(readRelease(root),{base,active:head});
});

test('one background check, deferred while panels, actions or drafts are active',async t=>{
  const root=installation(t);
  let reloads=0,checks=0;
  const updates=updater(bootRelease(root),()=>reloads++,async()=>{checks++;return head;});
  const idle={canReload:true};
  for(let i=0;i<5;i++) updates.tick(idle);
  assert.equal(checks,1);
  await Promise.resolve();
  assert.equal(updates.info().phase,'ready');
  updates.tick(idle,1000);
  assert.equal(reloads,0);
  updates.tick({...idle,updateNotice:'shown'},2000);
  updates.tick({...idle,updateNotice:'shown'},9999);
  assert.equal(reloads,0);
  for (const busy of [{canReload:false},{side:{}},{next:{}},{optimize:{}},{action:{}},{parked:[{}]},{changes:{language:'en'}}])
    updates.tick({...idle,updateNotice:'shown',...busy},10000);
  assert.equal(reloads,0);
  updates.tick({...idle,updateNotice:'shown'},10000);
  assert.equal(reloads,1);
  assert.equal(readRelease(root).pending,head);
});

test('install now skips the notice delay but still waits for idle',async t=>{
  const root=installation(t);
  let reloads=0;
  const updates=updater(bootRelease(root),()=>reloads++,async()=>head);
  for(let i=0;i<3;i++) updates.tick({canReload:true});
  await Promise.resolve();
  updates.tick({updateNotice:'install',canReload:false});
  assert.equal(reloads,0);
  updates.tick({updateNotice:'install',canReload:true});
  assert.equal(reloads,1);
});

test('automatic checks wait six hours and manual checks remain available',async t=>{
  const start=Date.now();
  let now=start, checks=0;
  t.mock.method(Date,'now',()=>now);
  const updates=updater(bootRelease(installation(t)),()=>assert.fail(),async()=>{checks++;return null;});
  for(let i=0;i<3;i++) updates.tick({});
  await Promise.resolve();
  assert.equal(checks,1);
  now+=15*60*1000;
  updates.tick({});
  assert.equal(checks,1);
  now=start+6*60*60*1000-1;
  updates.tick({});
  assert.equal(checks,1);
  now++;
  updates.tick({});
  await Promise.resolve();
  assert.equal(checks,2);
  now+=60000;
  await updates.request();
  assert.equal(checks,3);
});

test('offline checks keep the service and throttle retry requests',async t=>{
  const root=installation(t);
  let checks=0;
  const updates=updater(bootRelease(root),()=>assert.fail(),async()=>{checks++;throw Error('offline');});
  for(let i=0;i<6;i++){
    updates.tick({canReload:true});
    void updates.request();
    await Promise.resolve();
  }
  assert.equal(checks,1);
  assert.equal(updates.info().phase,'failed');
  assert.deepEqual(readRelease(root),{base,active:base});
});

test('real Git signatures, forward history, vendor integrity and bundle preflight',async t=>{
  const root=installation(t);
  const source=fileURLToPath(new URL('..',import.meta.url));
  const repo=join(root,'repo'),key=join(root,'sign');
  fs.mkdirSync(repo);
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:repo,encoding:'utf8',
    env:{PATH:'/usr/bin:/bin',HOME:root,GIT_CONFIG_NOSYSTEM:'1'}}).trim();
  git('init','-q');
  git('config','user.name','Test');
  git('config','user.email','test@example.invalid');
  git('commit','-qm','base','--allow-empty');
  const before=git('rev-parse','HEAD');
  await assert.rejects(verifyCommit(repo,before,join(root,'unsigned')),/Missing SSH/);
  execFileSync('/usr/bin/ssh-keygen',['-q','-t','ed25519','-N','','-f',key]);
  git('config','gpg.format','ssh');
  git('config','user.signingkey',key);
  for (const file of ['src','package.json','vendor.sha256','README.md'])
    fs.cpSync(join(source,file),join(repo,file),{recursive:true});
  git('add','.');
  git('commit','-S','-qm','release');
  const release=git('rev-parse','HEAD');
  await assert.rejects(verifyCommit(repo,release,join(root,'wrong-key')));
  await verifyCommit(repo,release,join(root,'allowed'),fs.readFileSync(key+'.pub','utf8').trim());
  const stage=join(root,'stage');
  await assert.rejects(extractRelease(repo,before,release,source,stage));
  await extractRelease(repo,release,before,source,stage);
  assert.ok(fs.existsSync(join(stage,'src/service.js')));
  assert.ok(!fs.existsSync(join(stage,'README.md')));
  fs.appendFileSync(join(repo,'vendor.sha256'),'invalid');
  git('commit','-qam','changed vendor');
  await assert.rejects(extractRelease(repo,git('rev-parse','HEAD'),release,source,join(root,'bad')),/Vendor upgrade/);
  fs.symlinkSync('../package.json',join(repo,'src/link.js'));
  git('add','.');
  git('commit','-qm','symlink');
  await assert.rejects(extractRelease(repo,git('rev-parse','HEAD'),release,source,join(root,'linked')),/Unsupported/);
});
