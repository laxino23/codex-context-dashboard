#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="${1:?Supply an absolute output directory}/Codex Dashboard.app"
[[ "$app" == /* && ! -e "$app" ]] || exit 1
mkdir -p "$app/Contents/"{MacOS,Resources}
cp Info.plist "$app/Contents/"
cp /Applications/ChatGPT.app/Contents/Resources/electron.icns "$app/Contents/Resources/Launcher.icns"
cp ../launch-codex-dashboard.command "$app/Contents/Resources/"
/usr/bin/swiftc -O -target arm64-apple-macos14.0 main.swift -o "$app/Contents/MacOS/DashboardLauncher"
/usr/bin/codesign -s - --force "$app"
/usr/bin/codesign --verify --strict "$app"
