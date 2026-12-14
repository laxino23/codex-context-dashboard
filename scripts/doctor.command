#!/bin/bash
# Read-only fallback when the composer is unavailable.
set -eu
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
base="$(cd "$(dirname "$0")/.." && pwd)"
if [[ "$(basename "$(dirname "$0")")" != scripts || ! -f "$base/src/doctor.js" ]]; then
  base="$HOME/.gemini/antigravity/scratch/codex-context-dashboard"
fi
command -v node >/dev/null || { echo "Node.js is missing. Install Node.js 22 or newer."; exit 1; }
exec node "$base/src/doctor.js"
