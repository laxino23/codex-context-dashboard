#!/bin/bash
# One-time upgrade for the existing per-user LaunchAgent and Dock launcher.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$(dirname "$0")/.."
root="$HOME/.gemini/antigravity/scratch/codex-context-dashboard"
launcher="$HOME/Applications/Codex Dashboard.app"
service="gui/$(id -u)/com.codex.context-dashboard"
fail() { echo "$1" >&2; exit 1; }
[[ -d .git && "$(git branch --show-current)" == main ]] || fail "Run from a main branch checkout."
[[ -d "$root" && ! -L "$root" && ! -e "$root/.git" && -d "$launcher" && ! -L "$launcher" ]] || fail "Expected the installed dashboard and launcher."
[[ ! -e "$root/.updates" ]] || fail "Updates already enabled."
[[ "$(defaults read "$launcher/Contents/Info" CFBundleIdentifier)" == local.codex.dashboard.launcher ]] || fail "Unknown launcher."
launchctl print "$service" | grep -F "$root/src/index.js" >/dev/null || fail "Unexpected LaunchAgent."
node -e 'if (parseInt(process.versions.node)<22) process.exit(1)' || fail "Node 22 or later required."
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || fail "Use an unchanged signed checkout."
sha="$(git rev-parse HEAD)"
work="$(mktemp -d "$root.upgrade.XXXXXXXX")"
new="$work/dashboard"
mkdir -p "$new/.updates"
ancestor="$(git rev-parse --verify refs/remotes/origin/main 2>/dev/null || true)"
if [[ -n "$ancestor" ]] && ! git merge-base --is-ancestor "$ancestor" "$sha"; then ancestor=""; fi
node --input-type=module - "$sha" "$work" "$new" "$ancestor" <<'NODE'
import {verifyCommit} from './src/updates.js';
import {saveRelease} from './src/release.js';
const [sha,work,dir,ancestor]=process.argv.slice(2);
await verifyCommit(process.cwd(),sha,work+'/allowed');
saveRelease(dir,{base:sha,active:sha,ancestor});
NODE
git archive "$sha" src scripts package.json README.md vendor.sha256 test | tar -x -C "$new"
cp -R "$root/vendor" "$new/"
cd "$new"
shasum -a 256 -c vendor.sha256
node --input-type=module -e "import './src/service.js'; import {buildPulseBundle} from './src/pulse-bundle.js'; new Function('return '+buildPulseBundle('check',{}))"
bash scripts/dock/build.sh "$work"
cd "$work"
echo "Backup directory: $work"
rollback() {
  trap - ERR
  if [[ -d "$work/old-launcher.app" ]]; then
    if [[ -d "$launcher" ]]; then mv "$launcher" "$work/failed-launcher.app"; fi
    mv "$work/old-launcher.app" "$launcher"
  fi
  if [[ -d "$work/old-dashboard" ]]; then
    if [[ -d "$root" ]]; then mv "$root" "$work/failed-dashboard"; fi
    mv "$work/old-dashboard" "$root"
    launchctl kill SIGTERM "$service" || true
  fi
  fail "Upgrade failed. Restored the previous installation."
}
trap rollback ERR
mv "$launcher" "$work/old-launcher.app"
mv "$work/Codex Dashboard.app" "$launcher"
mv "$root" "$work/old-dashboard"
mv "$new" "$root"
launchctl kill SIGTERM "$service"
for ((i=0;i<35;i++)); do
  if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:43188/api/status 2>/dev/null | grep -Fq "+${sha:0:10}\"" &&
     "$launcher/Contents/MacOS/DashboardLauncher" --check; then
    echo "Dashboard hot updates enabled."
    exit 0
  fi
  sleep 1
done
rollback
