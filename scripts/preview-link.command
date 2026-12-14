#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$HOME/.gemini/antigravity/scratch/codex-context-dashboard"
node --input-type=module <<'NODE'
import {previewAccess} from './src/preview-access.js';
import {execFileSync} from 'node:child_process';
const service = execFileSync('/bin/launchctl',['list','com.codex.context-dashboard'],{encoding:'utf8'});
const pid = service.match(/"PID" = (\d+);/)?.[1];
const listener = execFileSync('/usr/sbin/lsof',['-nP','-t','-iTCP:43188','-sTCP:LISTEN'],{encoding:'utf8'}).trim();
if (!pid || pid !== listener) throw Error('Local dashboard unavailable.');
console.log('Private preview link, valid for 15 minutes. Do not share it.');
console.log('http://127.0.0.1:43188/#' + previewAccess(43188).issue());
NODE
