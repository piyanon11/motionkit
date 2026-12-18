#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if curl -fsS --max-time 1 http://127.0.0.1:5173/ 2>/dev/null | grep -q 'ใครๆก็ทำ Motion ได้'; then
  open http://127.0.0.1:5173/
  exit 0
fi
if [[ ! -x node_modules/.bin/vite ]]; then
  npm ci
fi
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
