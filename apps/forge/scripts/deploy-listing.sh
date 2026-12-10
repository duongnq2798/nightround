#!/usr/bin/env bash
# Deploys this code to the Marketplace listing app instead of the Codegeist entry.
# Usage: bash apps/forge/scripts/deploy-listing.sh <environment> [extra forge deploy args...]
# The two apps run the same code; only app.id differs. The manifest in git always carries
# the Codegeist entry's ID (test/listing-app.test.ts). This script swaps the ID for one
# deploy and restores the file on exit, including on Ctrl+C or a failed deploy.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$(cd "$here/.." && pwd)"
root="$(cd "$app/../.." && pwd)"
entry_id="7d76671e-1b94-44a5-a0b5-78e5950f669b"
listing_id="c289e5e3-73b8-4bb5-a90a-f7df5669caf0"
env="${1:?usage: deploy-listing.sh <environment> [forge deploy args...]}"
shift
manifest="$app/manifest.yml"

if ! git -C "$root" diff --quiet -- "$manifest"; then
  echo "manifest.yml has uncommitted changes; commit or discard them first." >&2
  exit 2
fi
if ! grep -q "^  id: ari:cloud:ecosystem::app/$entry_id\$" "$manifest"; then
  echo "manifest.yml does not carry the Codegeist entry's app ID; refusing to swap." >&2
  exit 2
fi

backup="$(mktemp)"
cp "$manifest" "$backup"
restore() { cp "$backup" "$manifest"; rm -f "$backup"; }
trap restore EXIT

sed -i "s#^  id: ari:cloud:ecosystem::app/$entry_id\$#  id: ari:cloud:ecosystem::app/$listing_id#" "$manifest"
echo "Codegeist entry app: $entry_id (untouched)"
echo "Listing app:         $listing_id -> environment $env"
cd "$app"
"${FORGE_NODE:-node}" "$root/node_modules/@forge/cli/out/bin/cli.js" deploy -e "$env" --non-interactive "$@"
