import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile);
const executable = '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT';
const launcher = join(homedir(), 'Applications', 'Codex Dashboard.app');

export function parseDesktop(output) {
  const matches = output.split('\n').flatMap(line => {
    const m = line.match(/^\s*(\d+)\s+(.+?)\s+(\/.*)$/);
    return m?.[3] === executable ? [{pid:Number(m[1]),started:m[2]}] : [];
  });
  return matches.length === 1 ? matches[0] : null;
}

export async function desktopProcess() {
  // Read executable names and launch times only. Do not collect arguments.
  const {stdout} = await run('/bin/ps',['-ax','-o','pid=,lstart=,comm='],{timeout:2500});
  return parseDesktop(stdout);
}

async function offerRestart(pid) {
  // The launcher checks the PID, port and service again before asking for consent.
  await run('/usr/bin/open',['-g','-a',launcher,'--args','--recover',String(pid)],{timeout:5000});
}

export function restartReminder(read = desktopProcess, offer = offerRestart) {
  let candidate, offered;
  return async waiting => {
    const app = waiting ? await read() : null;
    if (!app) { candidate = null; return; }
    const key = app.pid + '/' + app.started;
    if (key === offered) return;
    if (candidate !== key) { candidate = key; return; }
    await offer(app.pid);
    offered = key;
  };
}
