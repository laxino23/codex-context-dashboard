import fs from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';

export const defaultReceipt = join(homedir(),'Library/Application Support/Antigravity UI/pulse-ready.json');
const plugin = join(homedir(),'.gemini/config/plugins/antigravity-pulse');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const names = ['i18n.cjs','inline-widget.cjs','theme.cjs','usage-ui.cjs'];

export function verifiedPulse(version, receiptPath=defaultReceipt, directory=plugin) {
  const receipt = read(receiptPath);
  if (receipt.version!==version || receipt.accepted!==true || !receipt.files)
    throw Error('An accepted AGY receipt for the requested version is required');
  const manifest=read(join(directory,'plugin.json'));
  if (manifest.name!=='antigravity-pulse' || manifest.version!==version)
    throw Error('Installed Pulse version does not match the requested version');
  return names.map(name=>{
    const file=join(directory,'compat',name);
    if (!fs.lstatSync(file).isFile()) throw Error('Expected a regular file: '+name);
    const data=fs.readFileSync(file);
    if (receipt.files[name]!==createHash('sha256').update(data).digest('hex'))
      throw Error('Receipt hash mismatch: '+name);
    return {name,data};
  });
}

// Only called when Diagnostics is visible. No paths, hashes or AGY sessions
// are returned to the ChatGPT window. A missing optional AGY install is normal.
export function pulseStatus(directory=plugin,receipt=defaultReceipt) {
  const slot='agy-1.0.33';
  const local=slot.slice(4);
  let agy;
  try {
    const manifest=read(join(directory,'plugin.json'));
    if (manifest.name!=='antigravity-pulse'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(manifest.version)) return null;
    agy=manifest.version;
    const files=verifiedPulse(agy,receipt,directory);
    if (agy===local) {
      const matches=files.every(({name,data})=>data.equals(fs.readFileSync(new URL('../vendor/'+slot+'/'+name,import.meta.url))));
      return {local,agy,state:matches?'matched':'mismatch'};
    }
    const parts=local.split('.').map(Number);
    const delta=agy.split('.').map((n,i)=>Number(n)-parts[i]).find(n=>n!==0);
    return {local,agy,state:delta>0?'newer':'older'};
  } catch {return agy?{local,agy,state:'waiting'}:null;}
}
