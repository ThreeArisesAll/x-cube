#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
node scripts/password.ts
if [[ -t 0 ]]; then
  printf '抄录设置码后按回车关闭。'
  read -r
fi
