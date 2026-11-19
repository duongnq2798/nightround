#!/usr/bin/env bash
# Runs one command, prints its output, and appends it, masked, to a proof file.
# Usage: bash apps/forge-probe/proof.sh <name> <command> [args...]
# The word "forge" as the command runs this app's local Atlassian CLI on $FORGE_NODE (default: node).
# Proof lands in docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/<name>.txt.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="$here/../../docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence"
name="${1:?usage: proof.sh <name> <command> [args...]}"
shift
shown="$*"
if [ "${1:-}" = forge ]; then
  shift
  set -- "${FORGE_NODE:-node}" "$here/../../node_modules/@forge/cli/out/bin/cli.js" "$@"
fi
mkdir -p "$dir"
out="$(mktemp)"
(cd "$here" && "$@") >"$out" 2>&1 </dev/null
code=$?
{
  printf '=== %s | exit %s\n$ %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code" "$shown"
  cat "$out"
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
rm -f "$out"
exit "$code"
