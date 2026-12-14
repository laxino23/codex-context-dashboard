import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {SessionMonitor,parseSessionFile} from '../src/session-parser.js';
import {AgyMetricsAdapter} from '../src/agy-adapter.js';
import {SideSession} from '../src/local-tools.js';
import {validTarget} from '../src/cdp-client.js';
import {PreviewServer} from '../src/preview-server.js';
import {previewAccess} from '../src/preview-access.js';

function fixture(t,...records) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-regression-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'rollout-sample.jsonl');
  const lines=[{type:'session_meta',payload:{id:'sample',cwd:dir}},...records];
  fs.writeFileSync(file,lines.map((record,i)=>JSON.stringify({timestamp:new Date(Date.now()-10000+i*100),...record})).join('\n'));
  return {dir,file,monitor:new SessionMonitor({sessionsDir:dir})};
}
const event=(type,id,extra={})=>({type:'event_msg',payload:{type,turn_id:id,...extra}});
const start=event('task_started','new',{model_context_window:1000});
const context={type:'turn_context',payload:{turn_id:'new',model:'gpt-6'}};
const finish=event('task_complete','new',{duration_ms:1100,time_to_first_token_ms:100});
const usage={input_tokens:50,output_tokens:30,cached_input_tokens:20,total_tokens:80};
const request=(id,u=usage)=>({type:'token_usage_record',payload:{turn_id:id,usage:u}});
const count=id=>event('token_count',id,{info:{last_token_usage:usage,total_token_usage:usage}});

test('a cached live rate expires even if the log never changes again',t=>{
  const {monitor}=fixture(t,start,context,request('new'));
  assert.equal(monitor.scan('sample')[0].speed.isGenerating,true);
  const clock=Date.now;
  t.mock.method(Date,'now',()=>clock()+60000);
  const result=monitor.scan('sample')[0].speed;
  assert.equal(result.isGenerating,false);
  assert.equal(result.liveTps,null);
});

test('late counters from another turn cannot fill an empty report',t=>{
  const {file}=fixture(t,start,context,request('old'),count('old'),finish);
  const result=parseSessionFile(file);
  assert.equal(result.completedTurns[0].requests,0);
  assert.equal(result.speed.lastTurnTps,null);
  assert.equal(result.context.usedTokens,0);
});

test('per-request usage without a turn total is summed once for the report',t=>{
  const {file}=fixture(t,start,context,request('new'),request('new'),finish);
  const result=parseSessionFile(file);
  const report=result.completedTurns[0];
  assert.equal(report.inputTokens,100);
  assert.equal(report.outputTokens,60);
  assert.equal(report.hitRate,0.4);
  assert.equal(report.tps,60);
  assert.equal(result.speed.lastTurnTps,60);
});

test('a cumulative turn total supersedes request deltas without double counting',t=>{
  const total={...usage,output_tokens:70};
  const {file}=fixture(t,start,context,request('new'),{type:'token_usage_record',payload:{turn_id:'new',usage,turn_token_usage:total}},finish);
  const result=parseSessionFile(file);
  assert.equal(result.completedTurns[0].outputTokens,70);
  assert.equal(result.completedTurns[0].requests,2);
});

test('a turn with no measured duration or tokens does not lower measured session speed',t=>{
  const {monitor}=fixture(t,start,context,{type:'token_usage_record',payload:{turn_id:'new',usage,turn_token_usage:usage}},finish,event('task_started','next'),event('task_complete','next',{duration_ms:1000}));
  const {speed}=new AgyMetricsAdapter({monitor}).buildMetrics({conversationId:'sample'});
  assert.equal(speed.tps,30);
  assert.equal(speed.e2eTps,27.3);
});

test('a linked session file is ignored at read time',t=>{
  const {file,dir}=fixture(t,start,context);
  const link=path.join(dir,'alias.jsonl');
  fs.symlinkSync(file,link);
  assert.throws(()=>parseSessionFile(link));
});

test('the same question is not rerun on a different directory or thread',async()=>{
  let calls=0;
  const side=new SideSession(async()=>{calls++;return 'done';});
  const request={id:randomUUID(),seq:1,question:'fixture'};
  side.poll('thread','/dir',request);
  await new Promise(resolve=>setImmediate(resolve));
  side.poll('thread','/elsewhere',request);
  assert.equal(calls,1);
  assert.equal(side.active,null);
});

test('desktop target rejects unrelated application routes even when encoded',()=>{
  const page={type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/qa'};
  assert.equal(validTarget({...page,url:'app://-/index.html?initialRoute=%2F%6fverlay'},9222),false);
});

test('expired access cannot return a snapshot after a long refresh',async t=>{
  let now=0;
  const {dir}=fixture(t);
  const access=previewAccess(1209,dir,()=>now);
  const token=access.issue();
  const server=new PreviewServer({access,port:0,onRefresh:async()=>{now=900001},getState:()=>({private:true})});
  const port=await server.start();
  t.after(()=>server.stop());
  const result=await fetch('http://127.0.0.1:'+port+'/api/refresh',{method:'POST',headers:{authorization:'Bearer '+token}});
  assert.equal(result.status,401);
  assert.equal((await result.json()).private,undefined);
});

import {CdpClient} from '../src/cdp-client.js';
import {execFileSync} from 'node:child_process';
import {repository,switchBranch} from '../src/repository.js';
import {PrefsStore} from '../src/prefs-store.js';

test('desktop disconnect cancels a side request even before the next polling tick',()=>{
  let signal;
  const side=new SideSession((cwd,history,q,s)=>{signal=s;return new Promise(()=>{});});
  const client=new CdpClient({onUnmount:()=>side.close()});
  client.connected=client.mounted=true;
  side.poll('thread','/project',{id:randomUUID(),seq:1,question:'example'});
  client.disconnect();
  assert.equal(signal.aborted,true);
  assert.equal(side.active,null);
});

test('real temporary repository counts files independently of commit counts and rejects stale actions',t=>{
  const {dir}=fixture(t);
  const cwd=path.join(dir,'project');
  fs.mkdirSync(cwd);
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd,env:{HOME:dir,PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1'}});
  const commit=()=>git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','Fixture');
  git('init','-qb','main');
  fs.writeFileSync(path.join(cwd,'index'),'v1');
  git('add','index');commit();
  git('remote','add','origin','git@github.com:example/sandbox.git');
  git('update-ref','refs/remotes/origin/main','HEAD');
  git('branch','--set-upstream-to=origin/main');
  const repo=repository(cwd);
  assert.equal(repo.sync.files,0);
  fs.mkdirSync(path.join(cwd,'nested'));
  fs.writeFileSync(path.join(cwd,'nested','first'),'a');
  fs.writeFileSync(path.join(cwd,'nested','second'),'b');
  assert.equal(repository(cwd).dirty,2);
  git('add','nested');commit();
  assert.deepEqual(repository(cwd).sync,{files:2,ahead:1,behind:0});
  const action={kind:'create',key:repo.key,from:'other',target:'unwanted'};
  assert.match(switchBranch(cwd,action),/刷新/);
  assert.match(switchBranch(cwd,{...action,from:'main',key:'different-directory'}),/刷新/);
  assert.equal(repository(cwd).branches.some(b=>b.ref===action.target),false);
});

test('settings survive reload, and a replaced settings symlink is left untouched',t=>{
  const {dir}=fixture(t);
  const file=path.join(dir,'prefs.json');
  const store=new PrefsStore(file);
  store.set({turnFooter:false,speedStyle:'bolt',barHidden:['speed']});
  const read=new PrefsStore(file);
  assert.equal(read.get().turnFooter,false);
  assert.deepEqual(read.get().barHidden,['speed']);
  const original=path.join(dir,'original');
  fs.renameSync(file,original);fs.symlinkSync(original,file);
  read.set({turnFooter:true});
  assert.equal(fs.lstatSync(file).isSymbolicLink(),true);
  assert.equal(new PrefsStore(original).get().turnFooter,false);
  assert.equal(new PrefsStore(file).get().turnFooter,true);
});
