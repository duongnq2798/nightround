#!/usr/bin/env bash
# Builds everything (packages first, then the site) and deploys dist/ with vercel.json as a static Vercel project named "nightround-app".
# Usage: bash apps/site/scripts/deploy.sh            (preview)
#        bash apps/site/scripts/deploy.sh --prod     (production; needs the user's yes first)
# Pipe the output through scripts/mask-vercel.sed before saving it anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."
# The site imports the built packages, so run the root build, not only the site build.
npm run build --prefix ../..
out=.deploy
mkdir -p "$out"
find "$out" -mindepth 1 -maxdepth 1 ! -name .vercel -exec rm -rf {} +
cp -R dist/. "$out/"
cp vercel.json "$out/vercel.json"
if [ ! -f "$out/.vercel/project.json" ]; then
  vercel link --yes --project nightround-app --cwd "$out"
fi
vercel deploy --cwd "$out" --yes "$@"
