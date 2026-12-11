# Masks the Vercel team, account and scope names in CLI output (dashboard paths, deployment
# hostnames, "Linked to"/"Deploying" lines, scope lines and the "logged in as" line).
# The production alias nightround-app.vercel.app is kept (the SITE_HOST in src/data/links.ts, pinned
# by test/host.test.ts); every other nightround-* host is masked.
# Covered by apps/site/test/mask.test.ts.

# Deployment hostnames: park the production alias, mask nightround-<anything>.vercel.app, restore it
s#(^|[^A-Za-z0-9.-])nightround-app\.vercel\.app#\1KEEPSITEHOSTPLACEHOLDER#g
s#nightround-[A-Za-z0-9._-]+\.vercel\.app#nightround-<team>.vercel.app#g
s#KEEPSITEHOSTPLACEHOLDER#nightround-app.vercel.app#g
# Dashboard paths: vercel.com/<slug>, with or without a trailing slash
s#vercel\.com/[A-Za-z0-9_.-]+#vercel.com/<team>#g
s#(vercel\.com/<team>)/([[:space:]]|$)#\1\2#g
# Project links: <slug>/nightround
s#[A-Za-z0-9_.-]+/nightround#<team>/nightround#g
# Scope lines, anchored to the start of the line (optional > or ? prefix)
s#^([[:space:]]*[>?]?[[:space:]]*(Scope|scope):[[:space:]]+).*$#\1<team>#
s#^([[:space:]]*[>?]?[[:space:]]*scope[[:space:]]+)[A-Za-z0-9_.-]+[[:space:]]*$#\1<team>#
s#^([[:space:]]*[>?][[:space:]]*Which scope should contain your project\?[[:space:]]*›[[:space:]]*).*$#\1<team>#
# Logged-in user: only the trailing word(s) after " as " on the status lines
s#^(.*(logged in|Success|Vercel CLI).* as )[A-Za-z0-9_.-]+( [A-Za-z0-9_.-]+)*[[:space:]]*$#\1<team>#I
