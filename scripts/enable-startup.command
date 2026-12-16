#!/bin/bash
# Opt in to login launch and early recovery without replacing the dashboard.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$(dirname "$0")/.."
label="local.codex.dashboard.startup"
domain="gui/$(id -u)"
root="$HOME/Library/Application Support/Codex Dashboard"
launcher="$HOME/Applications/Codex Dashboard.app"
plist="$HOME/Library/LaunchAgents/$label.plist"
binary="$root/DashboardStartup"
fail() { echo "$1" >&2; exit 1; }
[[ -d "$launcher" && ! -L "$launcher" && ! -L "$root" ]] || fail "Expected the installed Dock launcher."
codesign --verify --strict "$launcher"
cmp scripts/launch-codex-dashboard.command "$launcher/Contents/Resources/launch-codex-dashboard.command" ||
  fail "The installed Dock helper does not match this checkout."
bash scripts/launch-codex-dashboard.command --check
[[ ! -e "$binary" && ! -L "$binary" && ! -e "$plist" && ! -L "$plist" ]] || fail "Startup files already exist."
if launchctl print "$domain/$label" >/dev/null 2>&1; then fail "Startup already loaded."; fi
umask 077
mkdir -p "$root" "$HOME/Library/LaunchAgents"
stage=$(mktemp -d "$root/setup.XXXXXXXX")
swiftc -O -target arm64-apple-macos14.0 scripts/dock/startup.swift -o "$stage/DashboardStartup"
codesign -s - --force --identifier "$label" "$stage/DashboardStartup"
codesign --verify --strict "$stage/DashboardStartup"
# Installation is not a new login. A watcher restart must never be a login either.
"$stage/DashboardStartup" --enroll
file="$stage/$label.plist"
plutil -create xml1 "$file"
plutil -insert Label -string "$label" "$file"
plutil -insert ProgramArguments -array "$file"
plutil -insert ProgramArguments.0 -string "$binary" "$file"
plutil -insert RunAtLoad -bool true "$file"
plutil -insert KeepAlive -dictionary "$file"
plutil -insert KeepAlive.SuccessfulExit -bool false "$file"
plutil -insert LimitLoadToSessionType -string Aqua "$file"
plutil -lint "$file"
mv "$stage/DashboardStartup" "$binary"
mv "$file" "$plist"
rollback() {
  trap - ERR
  launchctl bootout "$domain/$label" 2>/dev/null || true
  mv "$plist" "$stage/"
  mv "$binary" "$stage/"
  fail "Startup failed. Staged files retained in $stage."
}
trap rollback ERR
launchctl bootstrap "$domain" "$plist"
sleep 2
launchctl print "$domain/$label" | grep -F 'state = running' >/dev/null
trap - ERR
rmdir "$stage"
echo "Dashboard startup is enabled for this user."
