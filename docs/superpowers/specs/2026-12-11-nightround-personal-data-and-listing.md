# Personal data reporting and the Marketplace listing app

Date: 11 Dec 2026. Amends the design spec (`2026-11-18-nightround-design.md`), §10 (safety, privacy and data) and §13 (settled decisions).

## Why

Nightround stores Atlassian account IDs (see `docs/privacy.md`). Atlassian's user privacy guidelines require an app that stores personal data to report those accounts periodically through the Personal data reporting API, and to erase what it holds for an account that was closed. A Marketplace listing asks about it in the Privacy and Security tab. Nightround is going on the Marketplace (`docs/marketplace/listing.md`), so it implements the API now.

## What Nightround stores per account

| Where | Field | Written when |
|---|---|---|
| Forge SQL `determination` | `decided_by` | A determination is recorded |
| Forge SQL `scan` (night rounds) | `started_by` | A night round starts |
| Forge SQL `finding` | `closed_by`, and `actor` (the person who dismissed or handled it) | The round reads who closed a request; a reviewer handles a finding |
| Jira issue property `nightround-determination` | `decidedBy` | A determination is recorded (a copy of the record's `decided_by`) |
| Forge SQL `reportability_decision` | `decided_by` | A reportability decision is recorded |
| Forge KVS settings | `reviewers` | An admin saves Settings |

The implementer verifies this list against `apps/forge/src/infra/sql.ts` and the KVS keys, and covers every account ID column found there.

## The daily run

Amended by the fix round of 12 Dec 2026 (review findings B1, I1, I3, M1 to M7): the first design reported and erased in one weekly run, which never finished for an account with many determinations and blocked every closed account after it. Amended again by the second fix round (re-review findings N1 to N7): no stored value grows with the number of requests, a report cycle completes only when every request is answered, and a blocked request holds back only its own rows.

- **Trigger.** A Forge `scheduledTrigger` (`interval: day`) calls `personal-data-fn` (`timeoutSeconds: 900`). One manifest ships the scope `report:personal-data` to both apps (the Codegeist entry and the listing app); existing installs are upgraded by hand (ruling I2).
- **Report, once a 7-day cycle (N3).** A cycle sends its requests in account ID order and is complete only when every request has been answered, or skipped after a 4xx. KVS `personal-data:last-report` keeps the open cycle (`startedAt` and `after`, the last account ID of the last answered request) and the time the last cycle completed. A 429, a 5xx or no answer stops the report for the day; the next daily run resumes at the same request, so no account is sent twice in a cycle. Any other 4xx (a malformed request, 401, 403) would be refused again, so that request is skipped and the cycle goes on; Health keeps the skip (`ReportRefused <status> xN`), and the next cycle reports those accounts again. An account first stored after the cycle passed its place waits for the next cycle. The next cycle starts 7 days after the last one completed, so a redeploy or a daily run never reports early.
  - It collects every distinct account ID stored, each with the newest time Nightround wrote it (`updatedAt`, RFC 3339 by `toISOString()`; a future or unreadable time reads as now). Settings reviewers use now, because Settings keep no save time. The account ID `unknown` and the marker are never reported.
  - It posts them with `privacy.reportPersonalData(accounts)` from `@forge/api`, in requests of 90, one after another, so a refused request does not lose the answers of the others. The helper calls `POST /app/report-accounts` as the app and rejects with the response on any status other than 200 or 204. Docs: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/ (default cycle 7 days; do not report an account more often).
  - **Answers.** 204: nothing to do. `updated`: counted only, because Nightround stores no profile data. `closed`: the account goes on the KVS work list `personal-data:pending-erasure` with the time it was first seen. The work list holds at most 1,000 accounts; a closed account beyond that is reported again by the next cycle and added then. Each refusal is logged with its status and counts, and noted in Health (`ReportRefused <status>`).
- **Erasure, every day, within a budget.** Each daily run works through the work list and starts no new account and no new request after 10 minutes of the 15 (N5). For each closed account, request by request (the determination rows that still hold the ID define what is left, so a run that stops partway resumes there the next day):
  1. Read the request's `nightround-determination` property as the app, immediately before the write. Rewrite `decidedBy` to `erased-account`, as the app and without recomputing the hash, only when the property names the account and its `recordId` is one of the determination rows being erased (M1). Otherwise leave it.
  2. Then erase that request's determination rows for the account at once (`UPDATE determination SET decided_by = ? WHERE decided_by = ? AND issue_key = ?`).
  3. A 404, a property that fails the schema, a failed write, or any other Jira failure is not proof that the request was deleted (I1): that request's determination rows stay, and later daily runs try again. The work list keeps, per account, only `blockedSince` (the first run that found one of its requests blocked) and `blockedCount` (N2): no stored value grows with the number of requests, since the rows that still name the account are what is left. 28 days after `blockedSince`, the account's remaining determination rows are erased anyway, each counted as an unreachable property. A Jira rate limit stops the erasure for the day without counting a failure.
  4. Then, whatever is still blocked (N4), replace the ID in every other account column and remove it from `reviewers`. The account leaves the work list when no request is blocked.
- **The marker.** In every SQL column, only the rows with that ID change, and only that column. This is the only update ever made to the append-only tables. The audit trail keeps what was decided and when, without the person; the app shows "a deleted account" for the marker. The determination hash is never recomputed: the mirror check accepts an erased copy only when the hash still proves every other field, and whenever the record is erased it also requires the hash stored with the record, which pins the original recorder (M2).
- **Indexes.** Additive migrations v016 to v020 index the five account columns, so the report's reads and the erasure's updates do not scan whole tables (M3). Each is `CREATE INDEX IF NOT EXISTS`, so a migration whose index was built but whose checkpoint was not written runs again cleanly (N1).
- **State that cannot be read (N6).** A KVS value that does not fit its shape is noted in Health (`PersonalDataStateUnreadable`) and replaced. An unreadable `last-report` reads as reported now: no report that day, and the next one 7 days later, never a daily report because of it. An unreadable work list starts empty; the erasure goes on, and the next cycle finds the closed accounts again.
- **Health.** The admin Health tab shows when the last cycle completed and the counts of the last attempt, refused requests with their status, the closed accounts waiting for erasure and the age of the oldest, the requests waiting for their property, the unreachable properties, and a warning when an erasure leaves no designated reviewer (M4). Counts, times and kinds only, never an account ID or an issue key. A run adds at most one Latest errors row per kind, with the count when there are several (`PropertyUnreachable x312`) (N7).
- **Accepted risk (M5).** Removing a reviewer reads and saves Settings with no lock; an admin save in the same milliseconds can be lost.
- Logs hold counts and a status code only, never account IDs or issue keys.

## The listing app

- A second Forge app, "Nightround" (`c289e5e3-73b8-4bb5-a90a-f7df5669caf0`), registered in the Vestiarion Developer Space, is the one listed on the Marketplace. The Codegeist entry (`7d76671e-1b94-44a5-a0b5-78e5950f669b`) stays on installation-link distribution; Atlassian's docs say a listed app can no longer be shared from the developer console.
- `apps/forge/scripts/deploy-listing.sh <environment>` deploys the same code to the listing app: it copies `manifest.yml` aside, replaces only the `app.id` line with the listing app's ID, runs `forge deploy -e <environment> --non-interactive`, and restores the manifest on exit (a `trap`, so an interrupted deploy restores it too). It refuses to run when the working tree has uncommitted changes to `manifest.yml`, and prints both app IDs.
- A test checks that `manifest.yml` in git always carries the Codegeist entry's ID, so the swap can never be committed.

## Tests

- Collecting accounts from every source, distinct, newest time per account.
- Batching at 90.
- Response handling for 204, 200 with `closed` and `updated`, 429, 500.
- Reporting at most once a 7-day cycle over daily runs; a cycle stopped by a 429, a 5xx or no answer resumes at the same request the next day, a request refused with another 4xx is skipped and the cycle goes on, and the 7 days start when it completes (N3).
- An unreadable state value: noted, no report that day, none daily because of it (N6).
- Erasure: every column replaced with the marker, the reviewer removed, nothing else changed, idempotent on a second run.
- The property: rewritten only when it mirrors a record being erased; a 404 or unreadable property keeps only that request's rows and is retried, then erased 28 days after the account's first blocked request, while the other columns and the reviewer go at once (N4).
- 5,000 blocked requests: no stored value grows with the count, and one Health row counts the unreachable ones (N2, N7).
- A run that stops on its time budget, also before an account with no determination rows, and the next run finishing it (N5).
- Health: the report, the work list, unreachable properties and the empty-reviewers warning, with no account ID or issue key.
- The manifest declares the daily scheduled trigger, the function with its 900-second timeout and the scope, and stays Runs on Atlassian eligible (`apps/forge/test/runs-on-atlassian.test.ts`).
- The deploy script's guard (the committed manifest ID).

## Docs

`docs/privacy.md` gains a "Closed accounts" paragraph. The README's safety section and the listing's Privacy and Security answers say the app reports personal data.
