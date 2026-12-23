#!/usr/bin/env bash
# Exports every oracle scenario as the browser adapters pack it, then renders and gates them.
# Arguments go to the oracle: bash scripts/oracle.sh --frames 5
set -euo pipefail
cd "$(dirname "$0")/.."
bun web/scripts/export-oracle-scenes.ts
cargo run --release --locked --manifest-path oracle/Cargo.toml -- "$@"
