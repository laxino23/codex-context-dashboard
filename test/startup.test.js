import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

// Exercise real Workspace notifications and normal quits against a disposable app.
// Neither the installed launcher nor ChatGPT is called by these tests.
test('login, cold starts and restart limits on macOS', {skip:process.platform!=='darwin',timeout:60000}, async t=>{
  const root=fs.mkdtempSync('/private/tmp/dashboard-startup-');
  const bundle='local.test.dashboard.'+root.split('-').at(-1);
  const app=join(root,'Desktop.app');
  const bin=join(app,'Contents/MacOS/Desktop');
  const file=name=>join(root,name);
  const run=(exe,...args)=>execFileSync(exe,args,{cwd:root,encoding:'utf8'});
  const write=(name,text)=>fs.writeFileSync(file(name),text);
  const read=name=>fs.existsSync(file(name))?fs.readFileSync(file(name),'utf8'):'';
  const wait=async condition=>{
    for(let i=0;i<120;i++) {
      if(condition()) return;
      await sleep(100);
    }
    assert.fail('Timed out: '+condition+'\n'+read('events')+read('errors'));
  };
  const events=name=>read('events').split('\n').filter(line=>line===name).length;
  const markReady=(pid,date=new Date())=>{
    const stamp=date.toISOString();
    const dir='Library/Logs/'+bundle+'/'+stamp.slice(0,10).replaceAll('-','/');
    fs.mkdirSync(file(dir),{recursive:true});
    write(`${dir}/codex-desktop-fixture-${pid.trim()}-t0-i1-173031-0.log`,
      `${stamp} info [startup] [3.584] Host startup critical-path phases completed startupElapsedMs=3752\n`);
  };
  let agent;
  const stopAgent=async()=>{
    if (agent && agent.exitCode==null && agent.signalCode==null) {
      const stopped=once(agent,'exit');
      agent.kill();
      await stopped;
    }
  };
  const startAgent=()=>{
    agent=spawn(file('Startup'),[],{cwd:root,stdio:['ignore','ignore','pipe']});
    agent.stderr.on('data',chunk=>fs.appendFileSync(file('errors'),chunk));
  };
  const alive=()=> {
    const pid=read('pid').trim();
    if (!/^\d+$/.test(pid)) return false;
    try { return run('/bin/ps','-p',pid,'-o','comm=').trim()===bin; } catch { return false; }
  };
  const close=async()=>{
    if (alive()) process.kill(Number(read('pid')),'SIGTERM');
    await wait(()=>!alive());
  };
  t.after(async()=>{
    await stopAgent();
    await close();
    fs.rmSync(root,{recursive:true,force:true});
  });

  fs.mkdirSync(join(app,'Contents/MacOS'),{recursive:true});
  write('Desktop.app/Contents/Info.plist',`<plist version="1.0"><dict>
    <key>CFBundleExecutable</key><string>Desktop</string>
    <key>CFBundleIdentifier</key><string>${bundle}</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>LSUIElement</key><false/></dict></plist>`);
  write('desktop.swift',`import AppKit
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    try String(getpid()).write(toFile:"${file('pid')}",atomically:true,encoding:.utf8)
    app.run()
  `);
  run('/usr/bin/swiftc','desktop.swift','-o',bin);
  run('/usr/bin/codesign','-s','-','--force',app);
  write('helper',`cd "${root}"
    echo "$1" >> events
    case "$1" in
      --check) cat status ;;
      --dock) /usr/bin/open -g -a "${app}" ;;
      *) exit 1 ;;
    esac`);
  const source=fs.readFileSync(new URL('../scripts/dock/startup.swift',import.meta.url),'utf8')
    .replace('com.openai.codex',bundle).replace('/Applications/ChatGPT.app',app)
    .replace('/Contents/MacOS/ChatGPT','/Contents/MacOS/Desktop')
    .replace('FileManager.default.homeDirectoryForCurrentUser',`URL(fileURLWithPath: "${root}")`)
    .replace('Applications/Codex Dashboard.app/Contents/Resources/launch-codex-dashboard.command','helper')
    .replace('Library/Application Support/Codex Dashboard/startup.json','startup.json')
    // Simulate LaunchServices retaining the previous app after its PID is gone.
    .replace('guard running().allSatisfy', 'let stale = exited.map { [$0] } ?? []; guard (running() + stale).allSatisfy');
  assert.ok(source.includes('running() + stale'));
  assert.doesNotMatch(source,/com\.openai|ChatGPT\.app|Codex Dashboard\.app|homeDirectoryForCurrentUser/);
  write('startup.swift',source);
  run('/usr/bin/swiftc','startup.swift','-o','Startup');
  write('status','Dashboard mounted.');
  startAgent();
  await wait(()=>events('--dock')===1 && alive());
  await close();
  await stopAgent();
  startAgent();
  await sleep(1200);
  assert.equal(events('--dock'),1,'a service restart must not reopen the app');
  assert.ok(!alive());
  write('status','Service ready, ChatGPT started without the dashboard, restart required.');
  run('/usr/bin/open','-g','-a',app,'--args','--remote-debugging-port=9222');
  await wait(alive);
  markReady(read('pid'));
  await sleep(2400);
  assert.equal(events('--dock'),1,'an existing flag must prevent quit even with a late listener');
  assert.ok(alive());
  await close();
  const checks=events('--check');
  run('/usr/bin/open','-g','-a',app);
  await wait(()=>events('--check')>checks);
  markReady(read('pid'));
  write('status','Dashboard mounted.');
  await sleep(8000);
  assert.equal(events('--dock'),1,'a single missing-port observation is insufficient');
  await stopAgent();
  write('status','Service ready, ChatGPT started without the dashboard, restart required.');
  startAgent();
  await sleep(2400);
  assert.equal(events('--dock'),1,'an old session must stay open when the agent starts');
  assert.ok(alive());
  await close();
  run('/usr/bin/open','-g','-a',app);
  await wait(alive);
  const slow=read('pid');
  await sleep(8200);
  markReady(slow);
  await sleep(1000);
  assert.ok(alive() && read('pid')===slow,'a late startup event cannot authorize a delayed quit');
  await close();
  run('/usr/bin/open','-g','-a',app);
  await wait(alive);
  const first=read('pid');
  markReady(first,new Date(Date.now()-30000));
  await sleep(3200);
  assert.ok(alive() && read('pid')===first,'AppKit ready and a stale log must not interrupt bootstrap');
  markReady(first);
  await wait(()=>events('--dock')===2 && alive() && read('pid')!==first);
  markReady(read('pid'));
  await sleep(2500);
  assert.equal(events('--dock'),2,'a failed reattachment must not cause a restart loop');
  assert.ok(alive());
  await stopAgent();
  startAgent();
  await sleep(2300);
  assert.equal(events('--dock'),2,'the cooldown must survive agent restarts');
  assert.ok(alive());
});
