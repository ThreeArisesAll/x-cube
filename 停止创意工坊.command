#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export PORT=4173
node scripts/service.ts stop
