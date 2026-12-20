#!/bin/sh
set -eu
export WRANGLER_SEND_METRICS=false
npm ci --ignore-scripts
npm --prefix src/frontend ci --ignore-scripts
npm test
npm run build
npm run bundle:check
if [ "${1:-}" = "--full" ]; then
  python tests/restore.py
  python tests/worker.py
  python scripts/check_ui.py
fi
