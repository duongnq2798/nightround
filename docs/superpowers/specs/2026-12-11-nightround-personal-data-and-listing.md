# Personal data reporting and the Marketplace listing app

Date: 11 Dec 2026. Amends the design spec (`2026-11-18-nightround-design.md`), §10 (safety, privacy and data) and §13 (settled decisions).

## Why

Nightround stores Atlassian account IDs (see `docs/privacy.md`). Atlassian's user privacy guidelines require an app that stores personal data to report those accounts periodically through the Personal data reporting API, and to erase what it holds for an account that was closed. A Marketplace listing asks about it in the Privacy and Security tab. Nightround is going on the Marketplace (`docs/marketplace/listing.md`), so it implements the API now.

## What Nightround stores per account

| Where | Field | Written when |
|---|---|---|
| Forge SQL `determination` | `decided_by` | A determination is recorded |
| Forge SQL `night_round` (or the table that holds rounds) | `started_by` | A night round starts |
| Forge SQL findings table | `closed_by`, and the dismissing account if stored | The round reads who closed a request; a reviewer dismisses a finding |
| Forge SQL `reportability_decision` | `decided_by` | A reportability decision is recorded |
| Forge KVS settings | `reviewers` | An admin saves Settings |

The implementer verifies this list against `apps/forge/src/infra/sql.ts` and the KVS keys, and covers every account ID column found there.

## The weekly report

- A Forge `scheduledTrigger` runs once a week and calls a function `personal-data-fn`.
- It collects every distinct account ID stored, each with the newest time Nightround wrote it (`updatedAt`, ISO 8601). Settings reviewers use the settings' last save time, or now when none is kept.
- It posts them with `privacy.reportPersonalData(accounts)` from `@forge/api` (scope `report:personal-data`). The helper calls `POST /app/report-accounts` as the app, splits the list into requests of 90 accounts, returns the `closed` and `updated` entries, and rejects with the response on any status other than 200 or 204. `updatedAt` is RFC 3339 (`toISOString()`). The account ID `unknown` is never reported. Docs: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ (default cycle 7 days; do not report an account more often).
- **Response handling.** 204: nothing to do. 200: for each account with status `closed`, erase it (below); `updated` needs nothing, because Nightround stores no profile data. 429 or 5xx: retry on the next weekly run; log the status only.
- **Erasure.** For a closed account: remove it from `reviewers`; in every SQL column listed above, replace the account ID with the fixed marker `erased-account`. This is the only update ever made to the append-only tables, and only to that column. The audit trail keeps what was decided and when, without the person. The determination hash is not recomputed (the property copy keeps its own hash); the panel shows "a deleted account" for the marker.
- Logs hold counts only (accounts reported, accounts erased), never account IDs.

## The listing app

- A second Forge app, "Nightround" (`c289e5e3-73b8-4bb5-a90a-f7df5669caf0`), registered in the Vestiarion Developer Space, is the one listed on the Marketplace. The Codegeist entry (`7d76671e-1b94-44a5-a0b5-78e5950f669b`) stays on installation-link distribution; Atlassian's docs say a listed app can no longer be shared from the developer console.
- `apps/forge/scripts/deploy-listing.sh <environment>` deploys the same code to the listing app: it copies `manifest.yml` aside, replaces only the `app.id` line with the listing app's ID, runs `forge deploy -e <environment> --non-interactive`, and restores the manifest on exit (a `trap`, so an interrupted deploy restores it too). It refuses to run when the working tree has uncommitted changes to `manifest.yml`, and prints both app IDs.
- A test checks that `manifest.yml` in git always carries the Codegeist entry's ID, so the swap can never be committed.

## Tests

- Collecting accounts from every source, distinct, newest time per account.
- Batching at 90.
- Response handling for 204, 200 with `closed` and `updated`, 429, 500.
- Erasure: every column replaced with the marker, the reviewer removed, nothing else changed, idempotent on a second run.
- The manifest declares the scheduled trigger, the function and the scope, and stays Runs on Atlassian eligible (`apps/forge/test/runs-on-atlassian.test.ts`).
- The deploy script's guard (the committed manifest ID).

## Docs

`docs/privacy.md` gains a "Closed accounts" paragraph. The README's safety section and the listing's Privacy and Security answers say the app reports personal data.
