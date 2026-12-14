import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SessionMonitor } from '../src/session-parser.js';
import { buildInsights, checkHealth } from '../src/insights.js';
import { buildUsageOverview } from '../src/agy-adapter.js';
import { PrefsStore } from '../src/prefs-store.js';

const now=Date.parse('2026-12-14T08:00:00Z');
const state={
  thread:'private-id',monitor:{readable:true,indexTime:now-3000},
  cdp:{connected:true,mounted:true},quota:{windows:[{minutes:300,remaining:75,reset:now/1000+200}],updated:now-10000},
};
const all={sections:['overview','sessions','requests','models','health'],range:'all',seq:123};
function fixture(t,records){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-usage-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const rows=[
    {type:'session_meta',payload:{cwd:dir,id:state.thread}},
    {type:'turn_context',payload:{model:'gpt-6',effort:'high'}},
    {type:'response_item',payload:{type:'message',content:'private prompt'}},...records,
  ];
  const file=path.join(dir,'rollout-private-id.jsonl');
  fs.writeFileSync(file,rows.map(r=>JSON.stringify({timestamp:new Date(now).toISOString(),...r})).join('\n'));
  return new SessionMonitor({sessionsDir:dir}).scan(state.thread);
}
const usage={input_tokens:80,cached_input_tokens:60,output_tokens:10,total_tokens:90};
const record=(ms,values=usage)=>({type:'token_usage_record',timestamp:new Date(ms).toISOString(),
  payload:{usage:values,turn_token_usage:{total_tokens:9000},extra:'private data'}});
const cumulative={type:'event_msg',payload:{type:'token_count',info:{total_token_usage:usage}}};

test('date filters split chats at UTC+8 midnight and exclude cumulative events from request rows', t=>{
  const midnight=Date.parse('2026-12-13T16:00:00Z');
  const sessions=fixture(t,[record(midnight-1),{type:'turn_context',payload:{model:'gpt-6.3-astra'}},
    record(midnight),cumulative]);
  const today=buildInsights(sessions,{...all,range:'today'},state,now);
  assert.equal(today.seq,123);
  assert.equal(today.trend.length,1);
  assert.equal(today.summary.total,90);
  assert.equal(today.requests.rows.length,1);
  assert.equal(today.requests.rows[0].model,'GPT-6.3 Astra');
  const full=buildInsights(sessions,all,state,now);
  assert.equal(full.summary.total,buildUsageOverview(sessions).totalTokens);
  assert.equal(full.summary.total,180);
  assert.equal(full.summary.input,160);
  assert.equal(full.summary.cached,120);
  assert.equal(full.models.count,2);
  assert.equal(full.sessions.count,1);
  assert.equal(full.sessions.rows[0].current,true);
  assert.equal(full.requests.count,2);
  assert.doesNotMatch(JSON.stringify(full),/private|rollout|jsonl|\/Users\/|cwd|threadId|filePath/);
});

test('only visible sections are materialized and session filters never fall through to unrelated records',t=>{
  const sessions=fixture(t,Array.from({length:25},(_,i)=>record(now-i*1000)));
  sessions.push({...sessions[0],threadId:'another',filePath:'other'});
  const chats=buildInsights(sessions,{sections:['sessions']},state,now);
  assert.equal(chats.requests,undefined);
  assert.equal(chats.models,undefined);
  assert.equal(chats.trend,undefined);
  const id=chats.sessions.rows[0].id;
  const selected=buildInsights(sessions,{...all,session:id,requestsPage:99},state,now);
  assert.equal(selected.requests.current,2);
  assert.equal(selected.requests.count,25);
  assert.equal(selected.requests.rows.length,5);
  assert.ok(selected.requests.rows.every(item=>item.id===id && item.current));
  assert.equal(selected.requests.rows[0].at,now-20000);
  assert.equal(buildInsights(sessions.slice(1),{...all,session:id},state,now).requests.count,0);
  const healthOnly=buildInsights(sessions,{sections:['health']},state,now);
  assert.deepEqual(Object.keys(healthOnly),['seq','health']);
});

test('old cumulative logs contribute totals once and never create fake requests',t=>{
  const sessions=fixture(t,[cumulative,cumulative]);
  const report=buildInsights(sessions,all,state,now);
  assert.equal(report.summary.fallback,1);
  assert.equal(report.summary.requests,0);
  assert.equal(report.summary.total,90);
  assert.equal(report.requests.count,0);
  assert.equal(report.sessions.rows[0].rollup,true);
});

test('invalid numeric telemetry cannot poison the usage chart',t=>{
  const sessions=fixture(t,[record(now,{input_tokens:'private'}),record(now,{output_tokens:-1}),record(now,{input_tokens:2})]);
  const report=buildInsights(sessions,all,state,now);
  assert.equal(report.summary.total,2);
  assert.equal(report.requests.count,1);
  assert.equal(report.requests.rows[0].cached,null);
});

test('diagnostics flag expired quota windows, stale timestamps, partial scans and missing matches',()=>{
  const check=overrides=>checkHealth({...state,matched:true,...overrides},now);
  assert.equal(check({}).syncAge,10);
  assert.equal(check({}).quota,'ok');
  assert.equal(check({quota:{...state.quota,failed:true}}).quota,'failed');
  assert.equal(check({quota:{windows:[],pending:true}}).quota,'pending');
  assert.equal(check({quota:{...state.quota,updated:now-126000}}).quota,'stale');
  assert.equal(check({quota:{...state.quota,windows:[{reset:now/1000}]}}).quota,'stale');
  assert.equal(check({monitor:{...state.monitor,indexTime:now-46000}}).logs,'stale');
  assert.equal(check({monitor:{...state.monitor,skippedFiles:1}}).logs,'partial');
  assert.equal(check({monitor:{readable:false}}).logs,'missing');
  assert.equal(check({matched:false}).match,'missing');
  assert.equal(check({thread:null}).match,'idle');
  assert.equal(check({cdp:null}).connected,false);
});

test('layout and independent expanded sections persist and reject unsupported values',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-prefs-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'prefs.json');
  const store=new PrefsStore(file);
  store.set({usageLayout:'scroll',usageExpanded:['requests','health','health']});
  store.set({usageLayout:'invalid',usageExpanded:['__proto__']});
  const prefs=new PrefsStore(file).get();
  assert.equal(prefs.usageLayout,'scroll');
  assert.deepEqual(prefs.usageExpanded,['requests','health']);
  store.set({usageExpanded:[]});
  assert.deepEqual(new PrefsStore(file).get().usageExpanded,[]);
});

test('month and week filters use calendar boundaries and clamp the selected page', t=>{
  const sessions=fixture(t,[record(now),record(now-6*86400000),record(now-7*86400000),
    record(now-13*86400000),record(now-14*86400000)]);
  for(const [range,expected] of [['today',1],['week',2],['month',4],['all',5]]) {
    const report=buildInsights(sessions,{...all,range,requestsPage:-3},state,now);
    assert.equal(report.requests.count,expected);
    assert.equal(report.requests.current,0);
    assert.equal(report.summary.total,expected*90);
    assert.equal(report.summary.requests,expected);
    assert.equal(report.trend.length,range==='today'?1:7);
  }
  assert.equal(buildInsights(sessions,{...all,session:'invalid'},state,now).requests.count,0);
});
