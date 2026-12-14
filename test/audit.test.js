import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {PreviewServer} from '../src/preview-server.js';
import {PrefsStore} from '../src/prefs-store.js';
import {validTarget} from '../src/cdp-client.js';
import {AgyMetricsAdapter} from '../src/agy-adapter.js';
import {parseSessionFile,SessionMonitor} from '../src/session-parser.js';
import {buildPulseBundle} from '../src/pulse-bundle.js';

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'codex-review-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('loopback callers cannot read usage or trigger refresh before pairing',async t=>{
  let reads=0;
  const s = new PreviewServer({port:0,getState:()=>({version:'unit',snapshot:{private:true},cdp:{mounted:true,connected:true}}),
    getPreview:()=>({private:true}), onRead:()=>reads++,onRefresh:()=>reads++,getBundleCode:()=>''});
  const base='http://127.0.0.1:'+await s.start();
  t.after(()=>s.stop());
  for (const name of ['metrics','preview','refresh']) {
    const r=await fetch(base+'/api/'+name,{method:name==='refresh'?'POST':'GET'});
    assert.equal(r.status,401);
  }
  assert.equal(reads,0);
  const response=await fetch(base+'/api/status');
  assert.deepEqual(await response.json(),{version:'unit',cdp:{mounted:true,connected:true}});
  const page=await fetch(base);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /script-src 'unsafe-inline'/);
});

test('store rejects invalid setting types, unrelated fields and invalid colors',t=>{
  const p=path.join(temp(t),'prefs.json');
  fs.writeFileSync(p,JSON.stringify({language:'zh-CN',unknownField:'unrelated',turnFooter:42}));
  const prefs=new PrefsStore(p);
  assert.equal(prefs.get().unknownField,undefined);
  assert.equal(prefs.get().turnFooter,true);
  const value=prefs.set({language:'not a language',turnFooter:false,barColors:{speed:'invalid',quota:'#112233'}});
  assert.equal(value.language,'zh-CN');
  assert.deepEqual(value.barColors,{quota:'#112233'});
  assert.equal(value.turnFooter,false);
  assert.equal(fs.statSync(p).mode & 0o777,0o600);
});

test('serialized UI preferences cannot terminate the preview script',()=>{
  const code=buildPulseBundle('unit',{language:'abc</script>xyz'});
  assert.doesNotMatch(code.slice(-180),/<\/script>/i);
});

test('only the expected app entry is eligible for the dashboard',()=>{
  const page={type:'page',url:'app://-/other.html',webSocketDebuggerUrl:'ws://127.0.0.1:9222/devtools/page/abc'};
  assert.equal(validTarget(page,9222),false);
});

test('unknown thread never borrows a visible turn from a different thread',()=>{
  const adapter=new AgyMetricsAdapter({monitor:{scan:()=>[{threadId:'other',completedTurns:[{id:'visible'}],context:{}}]}});
  const m=adapter.buildMetrics({conversationId:'current',domTelemetry:{visibleTurnIds:['visible']}});
  assert.deepEqual(m.speed.turns,[]);
});

test('vanished active log is evicted without waiting for a sweep',t=>{
  const dir=temp(t),file=path.join(dir,'rollout-example.jsonl');
  fs.writeFileSync(file,JSON.stringify({type:'session_meta',payload:{id:'example'}}));
  const m=new SessionMonitor({sessionsDir:dir});
  assert.equal(m.scan('example').length,1);
  fs.unlinkSync(file);
  assert.equal(m.scan('example').length,0);
});

test('a turn without recorded output does not inherit the last turn speed',t=>{
  const file=path.join(temp(t),'minimal.jsonl');
  const payloads=[{type:'task_started',turn_id:'a'}, {type:'token_count',info:{last_token_usage:{output_tokens:10},total_token_usage:{output_tokens:10}}},
    {type:'task_complete',turn_id:'a',duration_ms:1000},{type:'task_started',turn_id:'b'},{type:'task_complete',turn_id:'b',duration_ms:500}];
  fs.writeFileSync(file,payloads.map(payload=>JSON.stringify({type:'event_msg',timestamp:new Date().toISOString(),payload})).join('\n'));
  const s=parseSessionFile(file);
  assert.equal(s.speed.lastTurnTps,null);
  assert.equal(s.speed.lastTurnOutputTokens,0);
});

import {previewAccess} from '../src/preview-access.js';
test('private preview keys rotate and expire without affecting public status',async t=>{
  let now=100;
  const access=previewAccess(1234,temp(t),()=>now);
  const s=new PreviewServer({port:0,access,getPreview:()=>({active:true})});
  const url='http://127.0.0.1:'+await s.start()+'/api/preview';
  t.after(()=>s.stop());
  const read=async key=>(await fetch(url,{headers:{Authorization:'Bearer '+key}})).status;
  const first=access.issue();
  assert.equal(await read(first),200);
  const second=access.issue();
  assert.equal(await read(first),401);
  assert.equal(await read(second),200);
  now+=900000;
  assert.equal(await read(second),401);
});
