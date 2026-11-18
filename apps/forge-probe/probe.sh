#!/usr/bin/env bash
# Runs one probe op as the app through the web trigger.
# Usage: bash apps/forge-probe/probe.sh <op> [json-args | @file]
# Site hostnames, account IDs, cloud IDs and email addresses are masked in the output.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
url="$(cat "$here/.probe-url")"
op="${1:?usage: probe.sh <op> [json-args | @file]}"
data='{}'
if [ $# -ge 2 ]; then data="$2"; fi
uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
curl -sS -X POST -H 'Content-Type: application/json' --data-binary "$data" "${url}?op=${op}" |
  sed -E "s#[a-z0-9-]+\\.atlassian\\.net#<demo-site>#g
    s#[0-9]{6}:${uuid}#<account-id>#g
    s#\\b[0-9a-f]{24}\\b#<account-id>#g
    s#(site/|jira:)${uuid}#\\1<cloud-id>#g
    s#[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}#<email>#g"
echo
