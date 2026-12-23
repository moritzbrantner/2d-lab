#!/usr/bin/env bash
# Collects what the site's image checks load: the pictures and report of the last oracle run (run/)
# and where they come from (build.json). CI publishes this folder with the site at /2d-lab/oracle/.
# Usage: bash scripts/pack-oracle-run.sh [folder]   (default web/public/oracle, for a local site)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/web/public/oracle}"
rm -rf "$out/run" "$out/build.json"
mkdir -p "$out/run"
cp "$root"/target/oracle/{*.png,report.json} "$out/run/"
sha="${GITHUB_SHA:-$(git -C "$root" rev-parse HEAD)}"
run_url=""
if [[ -n "${GITHUB_RUN_ID:-}" ]]; then
  run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
fi
jq -n --arg sha "$sha" --arg run_url "$run_url" --arg date "$(date -u +%Y-%m-%d)" \
  '{sha: $sha, run_url: (if $run_url == "" then null else $run_url end), date: $date}' > "$out/build.json"
