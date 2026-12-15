import fs from 'node:fs';
import { defaultReceipt, verifiedPulse } from '../src/pulse-status.js';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1] && args.includes(name) ? args[args.indexOf(name) + 1] : null;
const receiptPath = option('--receipt') || defaultReceipt;
const apply = args.includes('--apply');
const version = option('--version') || (!apply && JSON.parse(fs.readFileSync(receiptPath,'utf8')).version);
if (!/^\d+\.\d+\.\d+$/.test(version || ''))
  throw Error('Usage: node scripts/sync-agy-renderer.mjs [--version X.Y.Z] [--receipt FILE] [--apply]');
const entries = verifiedPulse(version,receiptPath);
const hash = data => createHash('sha256').update(data).digest('hex');
const bundle = fs.readFileSync(path.join(root,'src/pulse-bundle.js'),'utf8');
const previous = /vendor\/agy-(\d+\.\d+\.\d+)\//.exec(bundle)?.[1];
if (!previous) throw Error('Cannot identify current renderer');
const compare = (a,b) => {
  const left=a.split('.').map(Number), right=b.split('.').map(Number);
  for (let i=0;i<3;i++) if (left[i] !== right[i]) return left[i]-right[i];
  return 0;
};
if (compare(version,previous)<0) throw Error('Renderer downgrade refused');
if (version === previous) {
  if (entries.some(({name,data})=>!data.equals(fs.readFileSync(path.join(root,'vendor/agy-'+previous,name)))))
    throw Error('Version is unchanged but renderer differs');
  console.log('Renderer '+version+' already matches');
} else {
  if (apply) {
    const status = execFileSync('/usr/bin/git',['status','--porcelain','--untracked-files=all','--','src','test','vendor','vendor.sha256'],{cwd:root,encoding:'utf8'});
    if (status.trim()) throw Error('Renderer target files have uncommitted changes');
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'codex-renderer-check-'));
  try {
    for (const name of ['src','test','vendor']) fs.cpSync(path.join(root,name),path.join(temp,name),{recursive:true});
    for (const name of ['package.json','vendor.sha256']) fs.copyFileSync(path.join(root,name),path.join(temp,name));
    const slot = 'vendor/agy-'+version;
    if (fs.existsSync(path.join(root,slot))) throw Error('Target version already exists');
    fs.mkdirSync(path.join(temp,slot),{recursive:true});
    const license = fs.readFileSync(path.join(root,'vendor/agy-'+previous,'LICENSE'));
    const files = [...entries,{name:'LICENSE',data:license}];
    console.warn('Using existing MIT notice. Check the upstream release license before installing.');
    for (const {name,data} of files) fs.writeFileSync(path.join(temp,slot,name),data);
    const changed = [];
    for (const dir of ['src','test']) for (const name of fs.readdirSync(path.join(temp,dir))) {
      if (!/\.(js|cjs)$/.test(name)) continue;
      const rel = path.join(dir,name), file = path.join(temp,rel);
      const old = fs.readFileSync(file,'utf8');
      const next = old.replaceAll('agy-'+previous,'agy-'+version);
      if (next !== old) { fs.writeFileSync(file,next); changed.push(rel); }
    }
    let manifest = fs.readFileSync(path.join(temp,'vendor.sha256'),'utf8');
    for (const {name,data} of files) {
      const rel = slot+'/'+name;
      const lines = manifest.split('\n').filter(line=>!line.endsWith('  '+rel));
      manifest = lines.join('\n').trimEnd()+'\n'+hash(data)+'  '+rel+'\n';
    }
    fs.writeFileSync(path.join(temp,'vendor.sha256'),manifest);
    execFileSync(process.execPath,['--input-type=module','-e',
      "import {buildPulseBundle} from './src/pulse-bundle.js'; new Function('return '+buildPulseBundle('check',{}));"
    ],{cwd:temp,stdio:'pipe'});
    execFileSync('/usr/bin/shasum',['-a','256','-c','vendor.sha256'],{cwd:temp,stdio:'pipe'});
    if (apply) {
      fs.cpSync(path.join(temp,slot),path.join(root,slot),{recursive:true});
      for (const rel of changed) fs.copyFileSync(path.join(temp,rel),path.join(root,rel));
      fs.copyFileSync(path.join(temp,'vendor.sha256'),path.join(root,'vendor.sha256'));
    }
    console.log('Renderer '+version+(apply?' applied to checkout':' verified (dry run)'));
    console.log('Renderer changes require an installer upgrade.');
  } finally {
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
