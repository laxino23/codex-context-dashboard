import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readRelease } from './release.js';
import { resolveLanguage } from './locale.js';
import { fetchLiveRateLimits } from './rate-limit-client.js';
import { publicQuota } from './quota.js';

const base = fileURLToPath(new URL('../', import.meta.url));
const release = readRelease(base);
const active = release && release.active!==release.base ? base+'.updates/'+release.active+'/' : base;
const pkg = JSON.parse(fs.readFileSync(active+'package.json','utf8'));
const version = release ? pkg.version+'+'+release.active.slice(0,10) : pkg.version;
// Missing vendor files must not prevent the diagnostic itself from starting.
const intact = verifyComponents();
let choice = 'auto';
if (intact) {
  const { PrefsStore } = await import('./prefs-store.js');
  choice = new PrefsStore().get().language;
}
const language = resolveLanguage(choice,Intl.DateTimeFormat().resolvedOptions().locale);
function verifyComponents() {
  try {
    execFileSync('/usr/bin/shasum',['-a','256','-c','vendor.sha256'],{cwd:base,timeout:5000,stdio:'ignore'});
    return true;
  } catch { return false; }
}
const tr = (zh,en) => language.startsWith('zh') ? zh : en;
const run = (cmd,args) => {
  try { return execFileSync(cmd,args,{cwd:base,timeout:4000,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
  catch { return null; }
};
function check(title, ok, remedy) {
  console.log((ok?'✓ ':'! ')+title+(ok?'':' — '+remedy));
  if (!ok) process.exitCode=1;
}
console.log('Codex Dashboard v'+version+' · '+tr('只读诊断','Read-only diagnostics'));
const job = run('/bin/launchctl',['list','com.codex.context-dashboard']);
const pid = job?.match(/"PID" = (\d+);/)?.[1];
check(tr('后台服务','Background service'),!!pid,tr('请加载登录服务','Check the LaunchAgent'));
const listener = run('/usr/sbin/lsof',['-nP','-t','-iTCP:43188','-sTCP:LISTEN']);
let status;
if (pid && listener===pid) {
  try {
    const res = await fetch('http://127.0.0.1:43188/api/status',{redirect:'error',signal:AbortSignal.timeout(4000)});
    if (res.ok) status=await res.json();
  } catch { /* Report only the check result. */ }
}
check(tr('服务版本','Service version'),status?.version===version,tr('检查安装版本和本地服务','Check the installed version and service'));
check(tr('应用连接','App connection'),status?.cdp?.connected,tr('使用 Dock 启动器打开 ChatGPT','Open ChatGPT via the Dock launcher'));
check(tr('仪表盘挂载','Widget mounted'),status?.cdp?.mounted,tr('请打开 Codex 对话','Open a Codex chat'));
check(tr('组件完整性','Component integrity'),intact,tr('检查组件文件和校验清单','Check vendor files and manifest'));
const dir=homedir()+'/.codex/sessions';
let readable=false;
try { fs.accessSync(dir,fs.constants.R_OK|fs.constants.X_OK);readable=fs.statSync(dir).isDirectory(); } catch {}
check(tr('会话目录','Session directory'),readable,tr('检查本地日志读取权限','Check local log permissions'));
const bin='/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
const quota=fs.existsSync(bin)?publicQuota(await fetchLiveRateLimits({bin,timeoutMs:12000})):null;
check(tr('实时额度接口（独立读取）','Quota API (independent read)'),quota?.windows.some(w=>!w.reset || w.reset*1000>Date.now()),
  tr('检查登录、网络和 ChatGPT 版本','Check sign-in, network and ChatGPT version'));
