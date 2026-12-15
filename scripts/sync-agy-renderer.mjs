import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1] && args.includes(name) ? args[args.indexOf(name) + 1] : null;
const version = option('--version');
const receiptPath = option('--receipt');
const apply = args.includes('--apply');
if (!/^\d+\.\d+\.\d+$/.test(version || '') || !receiptPath)
  throw Error('Usage: node scripts/sync-agy-renderer.mjs --version X.Y.Z --receipt FILE [--apply]');
const receipt = JSON.parse(fs.readFileSync(receiptPath,'utf8'));
if (receipt.version !== version || receipt.accepted !== true || !receipt.files)
  throw Error('An accepted AGY receipt for the requested version is required');
const plugin = path.join(os.homedir(),'.gemini/config/plugins/antigravity-pulse');
const pluginManifest = JSON.parse(fs.readFileSync(path.join(plugin,'plugin.json'),'utf8'));
if (pluginManifest.name !== 'antigravity-pulse' || pluginManifest.version !== version)
  throw Error('Installed Pulse version does not match the requested version');
const source = path.join(plugin,'compat');
const names = ['i18n.cjs','inline-widget.cjs','theme.cjs','usage-ui.cjs'];
const hash = data => createHash('sha256').update(data).digest('hex');
const entries = names.map(name => {
  const file = path.join(source,name);
  if (!fs.lstatSync(file).isFile()) throw Error('Expected a regular file: '+name);
  const data = fs.readFileSync(file);
  if (receipt.files[name] !== hash(data)) throw Error('Receipt hash mismatch: '+name);
  return {name,data};
});
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'codex-renderer-check-'));
try {
  for (const name of ['src','test','vendor']) fs.cpSync(path.join(root,name),path.join(temp,name),{recursive:true});
  for (const name of ['package.json','vendor.sha256']) fs.copyFileSync(path.join(root,name),path.join(temp,name));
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
    process.exit(0);
  }
  if (apply) {
    const status = execFileSync('/usr/bin/git',['status','--porcelain','--untracked-files=all','--','src','test','vendor','vendor.sha256'],{cwd:root,encoding:'utf8'});
    if (status.trim()) throw Error('Renderer target files have uncommitted changes');
  }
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
    if (version === previous && files.some(({name,data})=>!data.equals(fs.readFileSync(path.join(root,slot,name)))))
      throw Error('Version is unchanged but renderer differs');
    if (version !== previous && fs.existsSync(path.join(root,slot))) throw Error('Target version already exists');
    if (version !== previous) fs.cpSync(path.join(temp,slot),path.join(root,slot),{recursive:true});
    for (const rel of changed) fs.copyFileSync(path.join(temp,rel),path.join(root,rel));
    fs.copyFileSync(path.join(temp,'vendor.sha256'),path.join(root,'vendor.sha256'));
  }
  console.log('Renderer '+version+(apply?' applied to checkout':' verified (dry run)'));
  console.log('Renderer changes require an installer upgrade.');
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
