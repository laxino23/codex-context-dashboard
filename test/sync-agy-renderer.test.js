import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const current=/vendor\/agy-(\d+\.\d+\.\d+)\//.exec(fs.readFileSync(path.join(root,'src/pulse-bundle.js'),'utf8'))[1];
const parts=current.split('.').map(Number);
const next=[parts[0],parts[1],parts[2]+1].join('.');
const older=parts[2]>0 ? [parts[0],parts[1],parts[2]-1].join('.') : '0.0.0';
const names=['i18n.cjs','inline-widget.cjs','theme.cjs','usage-ui.cjs'];
function fixture(t,version) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'renderer-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const repo=path.join(dir,'repo'), home=path.join(dir,'home');
  fs.mkdirSync(repo);
  for (const name of ['src','test','vendor','scripts','package.json','vendor.sha256','.gitignore'])
    fs.cpSync(path.join(root,name),path.join(repo,name),{recursive:true});
  const plugin=path.join(home,'.gemini/config/plugins/antigravity-pulse');
  fs.mkdirSync(path.join(plugin,'compat'),{recursive:true});
  fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'antigravity-pulse',version}));
  const files={};
  for (const name of names) {
    const data=fs.readFileSync(path.join(root,'vendor/agy-'+current,name));
    fs.writeFileSync(path.join(plugin,'compat',name),data);
    files[name]=createHash('sha256').update(data).digest('hex');
  }
  const receipt=path.join(dir,'receipt.json');
  const save=()=>fs.writeFileSync(receipt,JSON.stringify({version,accepted:true,files}));
  save();
  const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:repo,stdio:'pipe'});
  git('init','-q'); git('add','-f','src','test','vendor','scripts','package.json','vendor.sha256','.gitignore');
  git('-c','commit.gpgsign=false','-c','user.name=Test','-c','user.email=test@example.com','commit','-qm','fixture');
  const run=(...args)=>spawnSync(process.execPath,['scripts/sync-agy-renderer.mjs','--version',version,'--receipt',receipt,...args],
    {cwd:repo,env:{...process.env,HOME:home},encoding:'utf8'});
  return {repo,plugin,files,save,run,git,receipt};
}
test('matching renderer is a no-op and verifies installed version and receipt',t=>{
  const f=fixture(t,current);
  assert.equal(f.run('--apply').status,0);
  fs.writeFileSync(path.join(f.plugin,'plugin.json'),JSON.stringify({name:'antigravity-pulse',version:next}));
  assert.match(f.run().stderr,/Installed Pulse version/);
  fs.writeFileSync(path.join(f.plugin,'plugin.json'),JSON.stringify({name:'antigravity-pulse',version:current}));
  f.files['theme.cjs']='bad'; f.save();
  assert.match(f.run().stderr,/Receipt hash mismatch/);
});
test('downgrades are refused',t=>{
  assert.match(fixture(t,older).run().stderr,/downgrade refused/);
});
test('new renderer applies after preflight and preserves existing license and files',t=>{
  const f=fixture(t,next);
  assert.equal(f.run().status,0);
  fs.appendFileSync(path.join(f.repo,'src/pulse-bundle.js'),'\n// local edit\n');
  assert.match(f.run('--apply').stderr,/uncommitted changes/);
  f.git('restore','src/pulse-bundle.js');
  const result=f.run('--apply');
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/existing MIT notice/);
  const addPreview=execFileSync('/usr/bin/git',['add','--dry-run','vendor/agy-'+next],{cwd:f.repo,encoding:'utf8'});
  assert.ok(addPreview.includes('vendor/agy-'+next+'/theme.cjs'));
  assert.ok(fs.existsSync(path.join(f.repo,'vendor/agy-'+current,'LICENSE')));
  assert.deepEqual(fs.readFileSync(path.join(f.repo,'vendor/agy-'+next,'LICENSE')),
    fs.readFileSync(path.join(f.repo,'vendor/agy-'+current,'LICENSE')));
  execFileSync('/usr/bin/shasum',['-a','256','-c','vendor.sha256'],{cwd:f.repo,stdio:'pipe'});
  assert.ok(fs.readFileSync(path.join(f.repo,'src/pulse-bundle.js'),'utf8').includes('agy-'+next));
});

test('diagnostics distinguish matched, missing, unverified and newer Pulse files',async t=>{
  const {pulseStatus}=await import('../src/pulse-status.js');
  const same=fixture(t,current);
  assert.equal(pulseStatus(same.plugin,same.receipt).state,'matched');
  assert.equal(pulseStatus(same.plugin,path.join(same.repo,'missing')).state,'waiting');
  assert.equal(pulseStatus(same.repo,same.receipt),null);
  const newer=fixture(t,next);
  assert.deepEqual(pulseStatus(newer.plugin,newer.receipt),{local:current,agy:next,state:'newer'});
  fs.appendFileSync(path.join(same.plugin,'compat/theme.cjs'),'\n');
  assert.equal(pulseStatus(same.plugin,same.receipt).state,'waiting');
  same.files['theme.cjs']=createHash('sha256').update(fs.readFileSync(path.join(same.plugin,'compat/theme.cjs'))).digest('hex');
  same.save();
  assert.equal(pulseStatus(same.plugin,same.receipt).state,'mismatch');
});
