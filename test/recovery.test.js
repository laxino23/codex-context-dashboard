import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDesktop, restartReminder } from '../src/recovery.js';

const app='/Applications/ChatGPT.app/Contents/MacOS/ChatGPT';
const line='  728 Mon Dec 14 13:43:54 2026     '+app;
const first={pid:728,started:'Mon Dec 14 13:43:54 2026'};
test('only a single original ChatGPT process can receive a restart offer',()=>{
  assert.deepEqual(parseDesktop(line),first);
  for(const s of [line+' Helper',line+'\n'+line.replace('728','2001'),line.replace('Applications','tmp'),'']) {
    assert.equal(parseDesktop(s),null);
  }
});
test('a stable disconnected process is offered one restart, even across reconnects',async()=>{
  const calls=[];
  let desktop=first;
  const check=restartReminder(async()=>desktop,async pid=>calls.push(pid));
  await check(true);
  assert.deepEqual(calls,[]);
  await check(true); await check(true); await check(false); await check(true); await check(true);
  assert.deepEqual(calls,[728]);
  desktop=null; await check(true);
  desktop={...first,pid:2700};
  await check(true); await check(true);
  assert.deepEqual(calls,[728,2700]);
});
test('brief losses and process changes never trigger a prompt',async()=>{
  const calls=[];
  let desktop=first;
  const check=restartReminder(async()=>desktop,async pid=>calls.push(pid));
  await check(true); await check(false); await check(true);
  desktop={...first,pid:1500}; await check(true);
  desktop=null; await check(true); await check(true);
  assert.deepEqual(calls,[]);
});
