# Masks the Vercel team or account name in CLI output: dashboard paths, deployment hostnames
# and "scope" lines. The production alias nightround.vercel.app is not masked.
s#vercel\.com/[A-Za-z0-9_.-]+/#vercel.com/<team>/#g
s#(nightround-[a-z0-9]+)-[a-z0-9-]+\.vercel\.app#\1-<team>.vercel.app#g
s#((Linked to|scope|Scope|as) )[A-Za-z0-9_.-]+#\1<team>#g
