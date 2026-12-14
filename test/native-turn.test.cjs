const { test } = require('node:test');
const assert = require('node:assert/strict');
const create = require('../src/codex-surface.cjs');

test('numeric desktop notifications stay with the thread and do not double count', () => {
  const id = '12345678-1234-4321-8765-123456789012';
  let notify;
  global.window = {location:{href:'app://local/'+id,origin:'app://local'},addEventListener(type,fn){notify=fn;}};
  global.document = {head:{append(){}},createElement:()=>({}),documentElement:{getAttribute:()=> 'light'}, querySelectorAll:()=>[], getElementById:()=>null};
  const surface = create();
  const send = (method, params) => notify({source:window,origin:window.location.origin,data:{type:'mcp-notification',method,params:{threadId:id,...params}}});
  const counts = (inputTokens, outputTokens, cachedInputTokens) => ({inputTokens,outputTokens,cachedInputTokens,totalTokens:inputTokens+outputTokens});
  const initial = counts(100,20,30);
  const emitUsage = (turnId,total,last) => send('thread/tokenUsage/updated',{turnId,tokenUsage:{total,last,modelContextWindow:1000}});
  emitUsage('a',initial,initial);
  send('turn/started',{turn:{id:'b'}});
  const next = counts(400,70,110);
  emitUsage('b',next,counts(300,50,80));
  emitUsage('b',next,counts(300,50,80));
  send('model/rerouted',{turnId:'b',toModel:'rerouted-model'});
  send('turn/completed',{turn:{id:'b',status:'completed'}});
  const snap=surface.readDomTelemetry().native;
  assert.equal(snap.total.totalTokens,470);
  assert.equal(snap.turns.length,1);
  assert.equal(snap.turns[0].inputTokens,300);
  assert.equal(snap.turns[0].outputTokens,50);
  assert.equal(snap.turns[0].hitRate,80/300);
  assert.equal(snap.turns[0].model,'rerouted-model');
  assert.equal(snap.rate,null);
});

test('one ribbon recovers from blocked, shrinks to icons and expands after repeated resizes', () => {
  global.window = {addEventListener(){}};
  const stylesheet = {};
  global.document = {head:{append(){}},createElement:()=>stylesheet};
  global.getComputedStyle = () => ({visibility:'visible'});
  const surface = create();
  assert.doesNotMatch(stylesheet.textContent, /grid-row:\s*3|data-dashboard-wrapped/);
  const style = () => {
    const props = new Map();
    return {getPropertyValue:k=>props.get(k), setProperty:(k,v)=>props.set(k,v)};
  };
  let width = 740;
  const rect = (left,right) => ({left,right,width:right-left});
  const mic = {getBoundingClientRect:()=>rect(width-84,width-42),contains:()=>false,
    isConnected:true,closest:()=>null,getClientRects:()=>[{}]};
  const row = {style:style(),getBoundingClientRect:()=>rect(0,width),
    querySelector:()=>({querySelectorAll:()=>[mic]})};
  const found = {nativeRow:true,row,branch:{getBoundingClientRect:()=>rect(0,32)},
    model:{contains:()=>false,getBoundingClientRect:()=>rect(38,38+Math.min(116,parseFloat(row.style.getPropertyValue('--dashboard-model-cap'))||116))}};
  const classes = new Set(['native-no-room']);
  const node = {style:style(),dataset:{layout:'blocked'},inert:true,
    classList:{remove:(...keys)=>keys.forEach(k=>classes.delete(k)),toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
    getBoundingClientRect:()=>rect(0,Math.min(bar.scrollWidth,parseFloat(node.style.getPropertyValue('--pulse-native-room'))))};
  const bar = {get scrollWidth(){return classes.has('icons-only')?102:295;},querySelectorAll:()=>Array(4)};
  for (const [w,mode] of [[450,'icons'],[760,'full'],[320,'icons'],[460,'icons'],[1000,'full'],[360,'icons'],[760,'full']]) {
    width=w;
    assert.equal(surface.sizeRibbon(found,node,bar,false),true);
    assert.equal(node.dataset.density,mode);
    assert.equal(node.dataset.layout,'ready');
    assert.equal(node.inert,false);
    assert.equal(classes.has('native-no-room'),false);
    assert.equal(classes.has('icons-only'),mode==='icons');
    const half=node.getBoundingClientRect().width/2;
    const center=w/2+parseFloat(node.style.getPropertyValue('--dashboard-shift'));
    assert.ok(center-half >= found.model.getBoundingClientRect().right+5);
    assert.ok(center+half <= mic.getBoundingClientRect().left-5);
    if(mode==='full')assert.equal(center,w/2);
  }
});
