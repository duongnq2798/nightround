#!/usr/bin/env bash
# Runs one command, prints its output, and appends it, masked, to a proof file.
# Usage: bash apps/forge/scripts/proof.sh <name> <command> [args...]
# The word "forge" as the command runs the workspace's Atlassian CLI on $FORGE_NODE (default: node),
# from apps/forge. Proof lands in $PROOF_DIR (default: the Plan 4 evidence folder)/<name>.txt.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$(cd "$here/.." && pwd)"
root="$(cd "$app/../.." && pwd)"
dir="${PROOF_DIR:-$root/docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence}"
name="${1:?usage: proof.sh <name> <command> [args...]}"
shift
shown="$*"
if [ "${1:-}" = forge ]; then
  shift
  set -- "${FORGE_NODE:-node}" "$root/node_modules/@forge/cli/out/bin/cli.js" "$@"
fi
mkdir -p "$dir"
out="$(mktemp)"
(cd "$app" && "$@") >"$out" 2>&1 </dev/null
code=$?
{
  printf '=== %s | exit %s\n$ %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code" "$shown"
  cat "$out"
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
rm -f "$out"
exit "$code"
