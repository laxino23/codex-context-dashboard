import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SideChats } from '../src/local-tools.js';

function fixture() {
  const calls = [];
  const dirs = new Map([['A','/project'],['B','/project'],['C','/different']]);
  const pool = new SideChats(thread=>dirs.get(thread), (cwd,history,question,signal)=>new Promise(resolve=>{
    calls.push({cwd,history:structuredClone(history),question,signal,resolve});
  }));
  const poll = (thread,side,parked=[])=>pool.poll(thread,dirs.get(thread),side,parked);
  const open = (thread,parked=[])=>({scope:poll(thread,null,parked).sideScope,id:randomUUID(),seq:1});
  return {pool,poll,calls,dirs,open};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('A and B have independent histories and background replies, including in one project',async()=>{
  const {calls,poll,open}=fixture();
  const a=open('A');
  poll('A',{...a,question:'A1'});
  poll(null,null,[a]);
  const b=open('B',[a]);
  poll('B',{...b,question:'B1'},[a]);
  assert.notEqual(a.scope,b.scope);
  assert.equal(calls[0].signal.aborted,false);
  assert.deepEqual(calls[1].history,[]);
  calls[0].resolve('A answer');
  calls[1].resolve('B answer');
  await settle();
  assert.equal(poll('B',b,[a]).reply.answer,'B answer');
  assert.equal(poll('A',null,[a,b]).sideScope,a.scope);
  assert.equal(poll('A',a,[b]).reply.answer,'A answer');
  poll('A',{...a,seq:2,question:'A2'},[b]);
  assert.deepEqual(calls[2].history,[{question:'A1',answer:'A answer'}]);
  poll('B',{...b,seq:2,question:'B2'},[a]);
  assert.deepEqual(calls[3].history,[{question:'B1',answer:'B answer'}]);
  poll('B',null,[a]);
  assert.equal(calls[2].signal.aborted,false);
  assert.equal(calls[3].signal.aborted,true);
  poll('A',null);
  assert.equal(calls[2].signal.aborted,true);
});

test('a send just before switching is dispatched once to its original directory',async()=>{
  const {poll,open,calls,pool}=fixture();
  const a={...open('A'),question:'sent before tick'};
  poll('C',null,[a]);
  poll('C',null,[a]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].cwd,'/project');
  calls[0].resolve('ready');
  await settle();
  assert.equal(poll('A',a).reply.answer,'ready');
  pool.close();
  assert.equal(poll('A',a).reply,null);
  assert.equal(calls.length,1);
});

test('unavailable logs suspend restoration, a different directory invalidates old scopes',()=>{
  const {calls,poll,open,dirs}=fixture();
  const a=open('A');
  poll('A',{...a,question:'pending'});
  dirs.delete('A');
  poll('A',null,[a]);
  assert.equal(calls[0].signal.aborted,false);
  dirs.set('A','/different');
  const fresh=poll('A',{...a,question:'stale'},[a]);
  assert.notEqual(fresh.sideScope,a.scope);
  assert.equal(fresh.reply,null);
  assert.equal(calls[0].signal.aborted,true);
  assert.equal(calls.length,1);
});

test('inactive chats cannot dispatch into another directory and late responses stay retired',async()=>{
  const {calls,poll,open,dirs,pool}=fixture();
  const a=open('A');
  dirs.set('A','/moved');
  const b=open('B',[{...a,question:'stale'}]);
  assert.equal(calls.length,0);
  poll('B',{...b,question:'pending'});
  poll('B',null);
  calls[0].resolve('late');
  await settle();
  assert.equal(poll('B',b).reply,null);
  const c=open('C');
  poll('C',{...c,question:'C'});
  pool.close();
  assert.equal(calls[1].signal.aborted,true);
});

test('a missing composer during navigation is not a transport disconnect',async()=>{
  const {CdpClient}=await import('../src/cdp-client.js');
  const {calls,poll,open,pool}=fixture();
  const a=open('A');
  poll('A',{...a,question:'pending'});
  let gap=false;
  const client=new CdpClient({
    onStatusChange:()=>{},
    onMissingComposer:()=>{gap=true;},
    onUnmount:()=>pool.close(),
    version:'test',
  });
  client.connected=client.mounted=true;
  client.ws={close(){}};
  client.evaluate=async()=>({mounted:false,version:'test'});
  client.startReconnectLoop();
  await settle();
  try {
    assert.equal(gap,true);
    assert.equal(calls[0].signal.aborted,false);
  } finally {
    await client.cleanup();
  }
  assert.equal(calls[0].signal.aborted,true);
});
