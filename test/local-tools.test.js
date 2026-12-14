import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { githubName, repository, switchBranch } from '../src/repository.js';
import { activeDirectory, SideSession } from '../src/local-tools.js';
import { commands } from '../src/commands.js';

test('local repository detection works without fetching a remote or exposing credentials',t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'local-git-'));
  t.after(()=>fs.rmSync(cwd,{force:true,recursive:true}));
  assert.equal(repository(cwd).git,false);
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd,env:{HOME:cwd,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}});
  git('init','-q','-b','main');
  assert.equal(repository(cwd).branch,'main');
  git('remote','add','origin','https://example:secret@github.com/example/fixture.git');
  const first=repository(cwd);
  assert.equal(first.github,'example/fixture');
  assert.doesNotMatch(JSON.stringify(first),/secret/);
  fs.writeFileSync(path.join(cwd,'a'),'a');
  git('add','a');
  fs.appendFileSync(path.join(cwd,'a'),'b');
  assert.equal(repository(cwd).dirty,1);
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qam','Initial');
  git('update-ref','refs/remotes/origin/main','HEAD');
  git('branch','--set-upstream-to=origin/main');
  assert.deepEqual(repository(cwd).sync,{ahead:0,behind:0,files:0});
  git('mv','a','b');
  assert.equal(repository(cwd).dirty,1);
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','Rename');
  assert.deepEqual(repository(cwd).sync,{ahead:1,behind:0,files:1});
  const create={kind:'create',target:'feat/test',from:'main',key:first.key};
  assert.match(switchBranch(cwd,{...create,target:'--force'}),/无效/);
  assert.match(switchBranch(cwd,create),/已切换/);
  const back={...create,kind:'switch',from:'feat/test',target:'main'};
  fs.writeFileSync(path.join(cwd,'untracked'),'test');
  assert.match(switchBranch(cwd,back),/未提交/);
  assert.equal(repository(cwd).branch,'feat/test');
  fs.unlinkSync(path.join(cwd,'untracked'));
  assert.match(switchBranch(cwd,back),/已切换/);
  assert.equal(repository(cwd).branch,'main');
  assert.equal(githubName('git@github.com:example/fixture.git'),'example/fixture');
  for (const value of ['https://github.com.example.org/owner/repo','https://github.com@other.org/a/b','https://github.com/org/<div>'])
    assert.equal(githubName(value),null);
});

test('active directory requires matching session path and metadata',()=>{
  const id=randomUUID(),file='rollout-example-'+id+'.jsonl';
  const parsed={threadId:id,cwd:process.cwd()};
  const cache=new Map([[file,{parsed}]]);
  assert.equal(activeDirectory({cache},id),process.cwd());
  assert.equal(activeDirectory({cache},randomUUID()),null);
  parsed.threadId=randomUUID();
  assert.equal(activeDirectory({cache},id),null);
});

test('temporary questions are deduplicated, scoped to a directory and aborted on close',async()=>{
  const requests=[];
  const side=new SideSession((cwd,history,question,signal)=>new Promise(resolve=>{
    requests.push({cwd,history:history.slice(),question,signal,resolve});
  }));
  const id=randomUUID(),req={id,seq:1,question:'Question one',cwd:'/ignored'};
  const poll=payload=>side.poll('a','/project',payload);
  assert.equal(poll(req).pending,true);
  poll(req);
  assert.equal(requests.length,1);
  assert.equal(requests[0].cwd,'/project');
  requests[0].resolve('Reply one');
  await new Promise(r=>setImmediate(r));
  assert.equal(poll(req).answer,'Reply one');
  poll({...req,seq:2,question:'Question two'});
  assert.deepEqual(requests[1].history,[{question:'Question one',answer:'Reply one'}]);
  assert.equal(side.poll('b','/project',{id:randomUUID(),seq:0}),null);
  assert.equal(requests[1].signal.aborted,true);
  assert.deepEqual(side.active.history,[]);
  side.poll('b','/project',null);
  assert.equal(side.active,null);
});

test('all 14 menu entries are present, with distinct handoff and clean semantics',()=>{
  const thread=randomUUID(),items=commands(thread,{git:true,branch:'private',github:'account/secret'});
  assert.deepEqual(items.groups.map(group=>group[2].length),[3,3,2,3]);
  assert.deepEqual(items.pinned.map(row=>row[0]),['HANDOFF','CLEAN','BTW']);
  assert.match(items.pinned[0][3],/create_thread.*wait_threads.*set_thread_archived/s);
  assert.ok(items.pinned[0][3].includes(thread));
  assert.doesNotMatch(items.pinned[1][3],/set_thread_archived/);
  assert.doesNotMatch(items.github,/private|secret/);
  assert.match(commands(thread,{git:false}).git,/初始化/);
});

test('custom conversion filters disable unattended status and branch actions',t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-filter-'));
  t.after(()=>fs.rmSync(cwd,{force:true,recursive:true}));
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd,env:{HOME:cwd,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}});
  git('init','-q','-b','main');
  git('config','--local','filter.sample.clean','cat');
  const repo=repository(cwd);
  assert.equal(repo.dirty,null);
  assert.match(switchBranch(cwd,{key:repo.key,kind:'create',from:'main',target:'test'}),/手动/);
  assert.equal(repository(cwd).branch,'main');
});
