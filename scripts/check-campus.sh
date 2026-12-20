#!/bin/sh
set -eu
out=$(mktemp /tmp/ly-test-XXXXXXXX.mjs)
trap 'rm -f "$out"' EXIT
node_modules/.bin/esbuild tests/campus.mjs --bundle --platform=node --format=esm --outfile="$out"
node "$out"
