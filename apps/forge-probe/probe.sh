#!/usr/bin/env bash
# Runs one probe op as the app through the web trigger.
# Usage: bash apps/forge-probe/probe.sh <op> [json-args | @file]
# Site hostnames, account IDs, cloud IDs and email addresses are masked in the output,
# and every run is appended to the op's proof file (probe-<op>.txt, see proof.sh).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="$here/../../docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence"
url="$(cat "$here/.probe-url")"
op="${1:?usage: probe.sh <op> [json-args | @file]}"
data='{}'
if [ $# -ge 2 ]; then data="$2"; fi
mkdir -p "$dir"
{
  printf '=== %s\n$ probe.sh %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$op" "$data"
  curl -sS -X POST -H 'Content-Type: application/json' --data-binary "$data" "${url}?op=${op}"
  printf '\n\n'
} | bash "$here/mask.sh" | tee -a "$dir/probe-$op.txt"
