#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export PORT=4173
if ! command -v node >/dev/null || ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>24||major===24&&minor>=12?0:1)' ; then
  printf '请安装 Node.js 24.12 或更高版本。\n'
  exit 1
fi
if [[ ! -f node_modules/.package-lock.json || package-lock.json -nt node_modules/.package-lock.json ]]; then
  npm ci --no-audit --no-fund
fi
if [[ ! -f dist/index.html || package-lock.json -nt dist/index.html || -n "$(find src shared public scripts -type f -newer dist/index.html -print -quit)" ]]; then
  npm run build
fi
node scripts/service.ts start
printf '可以关闭此窗口。需要停止时请双击「停止 X 工坊.command」。\n'
open "http://127.0.0.1:$PORT/zh-CN/studio"
