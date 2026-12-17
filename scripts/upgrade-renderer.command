#!/bin/bash
# Explicit installation of a signed renderer upgrade. Keeps the existing launcher.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$(dirname "$0")/.."
root="$HOME/.gemini/antigravity/scratch/codex-context-dashboard"
plist="$HOME/Library/LaunchAgents/com.codex.context-dashboard.plist"
service="gui/$(id -u)/com.codex.context-dashboard"
domain="gui/$(id -u)"
fail() { echo "$1" >&2; exit 1; }
[[ -d .git && "$(git branch --show-current)" == main ]] || fail "Run from a main checkout."
[[ -d "$root/.updates" && ! -L "$root" && -f "$plist" ]] || fail "Expected an enabled installation."
launchctl print "$service" | grep -F "$root/src/index.js" >/dev/null || fail "Unexpected service."
node -e 'if(parseInt(process.versions.node)<22) process.exit(1)' || fail "Node 22 required."
work="$(mktemp -d "$root.renderer-upgrade.XXXXXXXX")"
stage="$work/dashboard"
sha="$(node scripts/prepare-renderer-upgrade.mjs "$root" "$work/allowed" "$stage")"
git archive "$sha" src scripts package.json README.md vendor.sha256 vendor test | tar -x -C "$stage"
(cd "$stage" && shasum -a 256 -c vendor.sha256 &&
  node --input-type=module -e "import {pulseStatus} from './src/pulse-status.js'; if(pulseStatus()?.state!=='matched')throw Error('Signed renderer does not match the installed AGY receipt')" &&
  node --input-type=module -e "import './src/service.js'; import {buildPulseBundle} from './src/pulse-bundle.js'; new Function('return '+buildPulseBundle('check',{}))")
echo "Backup directory: $work"
# launchd can still hold the label after bootout returns. Wait for removal
# before swapping directories, including when returning to the old release.
wait_for_removal() {
  local attempt
  for ((attempt=0;attempt<60;attempt++)); do
    if ! launchctl print "$service" >/dev/null 2>&1; then return 0; fi
    sleep 0.1
  done
  return 1
}
start_dashboard() {
  local attempt
  for ((attempt=0;attempt<3;attempt++)); do
    if launchctl bootstrap "$domain" "$plist"; then return 0; fi
    sleep 1
  done
  return 1
}
# Roll back any failure after stopping the service.
rollback() {
  trap - ERR INT TERM HUP
  launchctl bootout "$service" 2>/dev/null || true
  wait_for_removal || fail "Service still unloading. Check the backup at $work."
  if [[ -d "$work/old-dashboard" ]]; then
    if [[ -d "$root" ]]; then mv "$root" "$work/failed-dashboard"; fi
    mv "$work/old-dashboard" "$root"
  fi
  start_dashboard || fail "Could not restart the previous installation. Backup: $work"
  fail "Upgrade failed. Previous installation restored when available."
}
trap rollback ERR INT TERM HUP
launchctl bootout "$service"
wait_for_removal
mv "$root" "$work/old-dashboard"
mv "$stage" "$root"
start_dashboard
for ((i=0;i<35;i++)); do
  if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:43188/api/status 2>/dev/null |
    node -e 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{try{const v=JSON.parse(s);process.exit(v.version.endsWith("+"+process.argv[1])&&v.cdp.mounted?0:1)}catch{process.exit(1)}})' "${sha:0:10}"; then
    trap - ERR INT TERM HUP
    echo "Renderer upgrade installed. Backup: $work"
    exit 0
  fi
  sleep 1
done
false
