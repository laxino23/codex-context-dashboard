import fs from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function revision(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/.test(value)) throw Error('Invalid dashboard revision');
  return value;
}

export function saveRelease(root, state) {
  const file = join(root, '.updates/state.json');
  const temp = file + '.' + randomUUID();
  fs.writeFileSync(temp, JSON.stringify(state), {flag:'wx',mode:0o600});
  fs.renameSync(temp, file);
}

export function readRelease(root) {
  const file = join(root, '.updates/state.json');
  if (!fs.existsSync(file)) return null;
  const state = JSON.parse(fs.readFileSync(file,'utf8'));
  revision(state.base);
  revision(state.active);
  if (state.pending) revision(state.pending);
  return state;
}

// Consume a trial BEFORE importing it. A crash or timeout makes launchd
// start the last healthy release, even if the candidate cannot parse.
export function bootRelease(root) {
  const state = readRelease(root);
  if (!state) return null;
  const sha = state.pending || state.active;
  const directory = sha === state.base ? root : join(root,'.updates',sha);
  const trial = !!state.pending;
  let watchdog;
  if (trial) {
    delete state.pending;
    state.failed = sha;
    saveRelease(root,state);
    watchdog = setTimeout(() => process.exit(1), 45000);
  }
  return {
    root, directory, sha, state,
    confirm() {
      if (!watchdog) return;
      saveRelease(root,{base:state.base,active:sha});
      state.active = sha;
      delete state.failed;
      clearTimeout(watchdog);
      watchdog = null;
      console.log('[updates] Activated',sha);
    },
    activate(pending) {
      if (watchdog) throw Error('Trial in progress');
      saveRelease(root,{...state,pending:revision(pending)});
    },
  };
}
