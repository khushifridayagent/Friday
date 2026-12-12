#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node scripts/build.mjs
node manager-sidecar/scripts/build.mjs
esbuild connected/worker.mjs --bundle --format=esm --target=es2022 --outfile=dist/connected.mjs
