#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
node --test test/*.test.mjs
node scripts/build.mjs
node scripts/local-smoke.mjs
(cd labs/outcome-release && "${PYTHON:-python3}" -B verify_release.py)
