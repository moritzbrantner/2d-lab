#!/usr/bin/env bash
set -euo pipefail

rm -rf web/wasm
mkdir -p web/wasm

wasm-pack build crates/viz-render-kernel \
  --release \
  --target web \
  --out-dir ../../web/wasm \
  --out-name viz_render_kernel

rm -f web/wasm/package.json
