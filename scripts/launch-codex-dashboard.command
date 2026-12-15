#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
app="/Applications/ChatGPT.app"
service="gui/$(id -u)/com.codex.context-dashboard"
endpoint="http://127.0.0.1:43188/api/status"
fail() { echo "$1" >&2; exit 1; }
is_running() { ps -axww -o comm= | grep -Fx "$app/Contents/MacOS/ChatGPT" >/dev/null; }
status() {
  curl --noproxy '*' -fsS --max-time 2 "$endpoint" 2>/dev/null | grep -Fq "$1"
}
mode="${1:-}"
case "$mode" in ""|--check|--dock) ;; *) fail "Unknown launcher mode." ;; esac
[[ -x "$app/Contents/MacOS/ChatGPT" ]] || fail "ChatGPT.app was not found."
launchctl print "$service" >/dev/null || fail "The local quota service is not loaded."
service_pid=$(launchctl list com.codex.context-dashboard | awk '/"PID" =/ {gsub(/;/,"",$3);print $3}')
[[ -n "$service_pid" && "$(lsof -nP -t -iTCP:43188 -sTCP:LISTEN)" == "$service_pid" ]] || fail "Unexpected local service. No restart performed."
curl --noproxy '*' -fsS --max-time 2 "$endpoint" 2>/dev/null | grep -Eq '"version":"1\.[0-9]+\.[0-9]+(\+[a-f0-9]{10})?"' || fail "The quota service is unavailable. ChatGPT was left untouched."
if [[ "$mode" == "--check" ]]; then
  if status '"mounted":true'; then echo "Dashboard mounted."
  elif status '"connected":true'; then echo "Connected, waiting for a composer."
  elif is_running && ! lsof -nP -t -iTCP:9222 -sTCP:LISTEN >/dev/null; then
    echo "Service ready, ChatGPT started without the dashboard, restart required."
  else echo "Service ready, dashboard disconnected."
  fi
  exit 0
fi
if ! lsof -nP -iTCP:9222 -sTCP:LISTEN -t >/dev/null; then
  if is_running >/dev/null; then
    # A Dock click must never close an existing session. The app handles consent.
    if [[ "$mode" == "--dock" ]]; then exit 75; fi
    echo "Requesting a normal quit. No unsaved work will be force-closed."
    osascript -e 'tell application id "com.openai.codex" to quit' || fail "Quit cancelled. Please try again later."
    for ((i=0; i<60; i++)); do
      if ! is_running >/dev/null; then break; fi
      sleep 0.5
    done
    if is_running >/dev/null; then fail "ChatGPT is still running. No restart attempted."; fi
  fi
  open -a "$app" --args --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222
else
  cd "$HOME/.gemini/antigravity/scratch/codex-context-dashboard"
  node --input-type=module -e "import {ownedByChatGPT} from './src/cdp-client.js';process.exit(await ownedByChatGPT(9222) ? 0 : 1)" || fail "Port 9222 is occupied by another app. Nothing was changed."
  open -a "$app"
fi
echo "Waiting for a ChatGPT conversation with an input box..."
for ((i=0; i<35; i++)); do
  if status '"mounted":true'; then echo "Codex quota bar is attached."; exit 0; fi
  sleep 1
done
if status '"connected":true'; then
  echo "Connected. Open a conversation. The widget will appear when an input box is available."
else
  fail "Could not confirm the desktop connection. Run preview-link.command for a private preview."
fi
