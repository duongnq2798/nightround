#!/usr/bin/env bash
# Builds the site and deploys dist/ with vercel.json as a static Vercel project named "nightround".
# Usage: bash apps/site/scripts/deploy.sh            (preview)
#        bash apps/site/scripts/deploy.sh --prod     (production; needs the user's yes first)
# Pipe the output through scripts/mask-vercel.sed before saving it anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
out=.deploy
mkdir -p "$out"
find "$out" -mindepth 1 -maxdepth 1 ! -name .vercel -exec rm -rf {} +
cp -R dist/. "$out/"
cp vercel.json "$out/vercel.json"
if [ ! -f "$out/.vercel/project.json" ]; then
  vercel link --yes --project nightround --cwd "$out"
fi
vercel deploy --cwd "$out" --yes "$@"
