import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { SessionMonitor, readFinalReply } from '../src/session-parser.js';
import { activeSession } from '../src/local-tools.js';
import { draftNext, NextPrompt, NextPrompts } from '../src/next-prompt.js';

function fixture(t) {
  const sessionsDir=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-log-'));
  t.after(()=>fs.rmSync(sessionsDir,{recursive:true,force:true}));
  const thread=randomUUID(),turn=randomUUID(),scope=randomUUID();
  const file=path.join(sessionsDir,'rollout-test-'+thread+'.jsonl');
  const monitor=new SessionMonitor({sessionsDir});
  const append=(type,id=turn,more={})=>fs.appendFileSync(file,JSON.stringify({
    type:'event_msg',payload:{type,turn_id:id,...more},
  })+'\r\n');
  const read=()=>{monitor.scan(thread);return activeSession(monitor,thread);};
  fs.writeFileSync(file,JSON.stringify({type:'session_meta',payload:{id:thread,cwd:sessionsDir}})+'\r\n');
  append('task_started','old');
  append('task_complete','old',{last_agent_message:'prior answer'});
  append('task_started');
  append('user_message',turn,{message:'private question'});
  append('task_complete','old',{last_agent_message:'late answer'});
  append('task_complete',turn,{last_agent_message:'latest answer'});
  append('token_count');
  return {read,append,scope,request:{id:randomUUID(),turn,scope,start:true,language:'en'}};
}

test('only the final answer is dereferenced, never cached, and stale logs fail closed',t=>{
  const {read,append}=fixture(t);
  const entry=read();
  assert.equal(readFinalReply(entry),'latest answer');
  assert.doesNotMatch(JSON.stringify(entry),/answer|private question/);
  append('task_started','new');
  assert.throws(()=>readFinalReply(entry),/changed/);
  assert.equal(readFinalReply(read()),null);
  append('task_complete','old',{last_agent_message:'wrong'});
  assert.equal(readFinalReply(read()),null);
  append('turn_aborted','new');
  assert.equal(readFinalReply(read()),null);
  append('task_started','failed');
  append('task_complete','failed',{error:true,last_agent_message:'partial'});
  assert.equal(readFinalReply(read()),null);
  append('task_started','blank');
  append('task_complete','blank',{last_agent_message:' '});
  assert.equal(readFinalReply(read()),null);
});

const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('one generation per click, bound to the active turn and connection, with late results discarded',async t=>{
  const {read,scope,request,append}=fixture(t);
  const calls=[];
  const next=new NextPrompt((text,language,signal)=>new Promise(resolve=>calls.push({text,language,signal,resolve})));
  const poll=packet=>next.poll(read(),scope,packet);
  const check={...request,start:false};
  assert.equal(poll(null),null);
  assert.equal(poll({...request,scope:randomUUID()}),null);
  assert.equal(poll({...request,turn:randomUUID()}),null);
  assert.equal(poll(check).error,true);
  assert.equal(calls.length,0);
  assert.equal(poll(request).pending,true);
  assert.equal(poll(request).pending,true);
  assert.equal(poll(check).pending,true);
  assert.equal(calls.length,1);
  assert.equal(calls[0].text,'latest answer');
  assert.equal(calls[0].language,'en');
  poll(null);
  assert.ok(calls[0].signal.aborted);
  const second={...request,id:randomUUID()};
  poll(second);
  calls[0].resolve('late');
  await settle();
  assert.equal(poll(second).pending,true);
  calls[1].resolve('draft');
  await settle();
  assert.deepEqual(poll(second),{id:second.id,draft:'draft'});
  poll({...request,id:randomUUID()});
  append('task_started','new');
  assert.equal(poll(request),null);
  assert.ok(calls[2].signal.aborted);
});

test('Codex errors are contained without returning the raw error or retrying on poll',async t=>{
  const {read,scope,request}=fixture(t);
  let attempts=0;
  const next=new NextPrompt(async()=>{attempts++;throw Error('private');});
  next.poll(read(),scope,request);
  await settle();
  assert.deepEqual(next.poll(read(),scope,request),{id:request.id,error:true});
  assert.equal(attempts,1);
});

test('drafts use isolated read-only stdin, preserve the ending and reject commands or multiline output',async()=>{
  let output='Create a CSV and verify the number of rows.';
  let input,dir;
  const launch=(_cli,args,{cwd})=>{
    dir=cwd;
    assert.ok(dir.startsWith(os.tmpdir()));
    for (const flag of ['--ephemeral','read-only','--ignore-user-config','shell_tool','model_reasoning_effort="low"'])
      assert.ok(args.includes(flag));
    assert.doesNotMatch(args.join(' '),/private/);
    const child=new EventEmitter();
    child.stdin=new PassThrough();
    child.stdout=new PassThrough();
    input='';
    child.stdin.on('data',chunk=>{input+=chunk;});
    child.stdin.on('end',()=>{
      child.stdout.end(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:output}})+'\n{"type":"turn.completed"}\n');
      setImmediate(()=>child.emit('close',0));
    });
    return child;
  };
  const run=language=>draftNext('private start'+'a'.repeat(4000)+'middle'+'b'.repeat(6000)+'offer CSV<oai-mem-citation>metadata',language,new AbortController().signal,launch);
  assert.equal(await run('en'),output);
  assert.equal(fs.existsSync(dir),false);
  assert.match(input,/English/);
  assert.match(input,/private start.*offer CSV/);
  assert.doesNotMatch(input,/middle|metadata/);
  for (output of ['/compact','two\nlines','x'.repeat(601)]) await assert.rejects(run('zh-CN'),/Invalid draft/);
  assert.match(input,/Simplified Chinese/);
});

test('Next survives immediate navigation and isolates background results by chat and turn',async t=>{
  const a=fixture(t), b=fixture(t);
  const entries=new Map([['A',a.read()],['B',b.read()]]);
  const calls=[];
  const pool=new NextPrompts(thread=>entries.get(thread),(text,language,signal)=>
    new Promise(resolve=>calls.push({signal,resolve})));
  const first={...a.request,scope:pool.poll('A').nextScope};
  const second={...b.request,scope:pool.poll('B',null,[first]).nextScope};
  const check={...first,start:false};
  assert.equal(calls.length,1);
  assert.equal(pool.poll('B',second,[check]).suggestion.pending,true);
  assert.equal(calls.length,2);
  assert.equal(calls[0].signal.aborted,false);
  calls[0].resolve('Only A');
  await settle();
  assert.equal(pool.poll(null,null,[check,second]).suggestion,undefined);
  assert.equal(pool.poll('B',second,[check]).suggestion.pending,true);
  assert.deepEqual(pool.poll('A',check,[second]).suggestion,{id:first.id,draft:'Only A'});
  assert.equal(calls.length,2);
  pool.poll('A',null,[second]);
  assert.equal(calls[1].signal.aborted,false);
  b.append('task_started','new');
  entries.set('B',b.read());
  assert.equal(pool.poll('B',second).suggestion,null);
  assert.equal(calls[1].signal.aborted,true);
  pool.poll('A',{...first,id:randomUUID(),scope:pool.poll('A').nextScope});
  pool.close();
  assert.equal(calls[2].signal.aborted,true);
  assert.equal(pool.poll('A',check).suggestion,null);
});

test('a parked click cannot launch for a changed project or an unrelated scope',t=>{
  const a=fixture(t);
  const entry=a.read();
  let calls=0;
  const pool=new NextPrompts(()=>entry,async()=>{calls++;return 'wrong';});
  const first={...a.request,scope:pool.poll('A').nextScope};
  entry.parsed.cwd='/changed';
  pool.poll(null,null,[first]);
  pool.poll('B',first);
  assert.equal(calls,0);
});
