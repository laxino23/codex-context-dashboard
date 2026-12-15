import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

// All process, network and app actions are stubs, including the legacy quit path.
function launch(mode, state = {}) {
  const script = readFileSync(new URL('../scripts/launch-codex-dashboard.command', import.meta.url), 'utf8');
  const mocks = `
launchctl() { echo '"PID" = 123;'; }
lsof() {
  if [[ "$*" == *43188* ]]; then echo 123; return; fi
  [[ "$LISTEN" == yes ]]
}
ps() { if [[ "$LIVE" == yes ]]; then echo /Applications/ChatGPT.app/Contents/MacOS/ChatGPT; fi; }
curl() { echo '{"version":"'\${VERSION:-1.5.0+abcdef1234}'","cdp":{"connected":'\${CONNECTED:-true}',"mounted":'\${MOUNTED:-true}'}}'; }
open() { echo "OPEN $*"; }
osascript() { echo QUIT; return 1; }
node() { [[ "$OWNER" == yes ]]; }
sleep() { :; }
cd() { :; }
`;
  const code=script.replace('[[ -x "$app/Contents/MacOS/ChatGPT" ]]', mocks+'\ntrue');
  assert.ok(code.includes(mocks));
  const result=spawnSync('/bin/bash',['-c',code,'launcher',mode],{encoding:'utf8',env:{HOME:'/tmp',LISTEN:'no',LIVE:'no',OWNER:'no',...state}});
  return {code:result.status,log:result.stdout+result.stderr};
}

test('Dock click on a plain running app requests confirmation without sending quit',()=>{
  const r=launch('--dock',{LIVE:'yes',MOUNTED:'false',CONNECTED:'false'});
  assert.doesNotMatch(r.log,/QUIT|OPEN/);
  assert.equal(r.code,75);
});
test('cold launch passes both local debugging flags exactly once',()=>{
  const r=launch('--dock');
  assert.equal(r.code,0,r.log);
  assert.deepEqual(r.log.split('\n').filter(l=>l.startsWith('OPEN')),['OPEN -a /Applications/ChatGPT.app --args --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222']);
});
test('already attached app is reused',()=>{
  const r=launch('--dock',{LIVE:'yes',LISTEN:'yes',OWNER:'yes'});
  assert.equal(r.code,0,r.log);
  assert.match(r.log,/OPEN -a \/Applications\/ChatGPT.app\n/);
  assert.doesNotMatch(r.log,/QUIT|--args/);
});
test('unknown listener blocks launch or quit',()=>{
  const r=launch('--dock',{LIVE:'yes',LISTEN:'yes'});
  assert.notEqual(r.code,0);
  assert.doesNotMatch(r.log,/QUIT|OPEN/);
});
test('preflight identifies missing flags without opening or quitting ChatGPT',()=>{
  const r=launch('--check',{LIVE:'yes',MOUNTED:'false',CONNECTED:'false'});
  assert.equal(r.code,0,r.log);
  assert.match(r.log,/restart required/);
  assert.doesNotMatch(r.log,/QUIT|OPEN/);
});
test('running app is never quit on an unknown flag',()=>{
  const r=launch('--typo',{LIVE:'yes'});
  assert.notEqual(r.code,0);
  assert.doesNotMatch(r.log,/QUIT|OPEN/);
});

test('compatible signed build suffixes pass and unknown versions fail closed',()=>{
  for (const VERSION of ['1.4.1','1.7.3+012345abcd']) assert.equal(launch('--check',{VERSION}).code,0);
  for (const VERSION of ['1','other','1.7.3+bad']) assert.notEqual(launch('--check',{VERSION}).code,0);
});
