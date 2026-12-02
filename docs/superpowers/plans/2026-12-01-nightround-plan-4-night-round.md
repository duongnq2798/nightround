# Nightround Plan 4: Night round, the setup wizard and the Corvane demo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the dev site, an admin runs the setup wizard, which creates "Corvane Support" (`CORV`), loads the Corvane demo data and attaches the gate. An agent then opens "Night round" in the project's queues, starts a review, and watches it go through 412 closed requests and surface the 7 missed complaints, each with a quote, plus the 4 harm mentions held for a person (R19). The agent can reopen them in bulk, dismiss one with a reason, see lot clusters on the Lots tab and export the results as CSV. This is the 10-second moment of spec §1, success measures 1 and 2, built as §6.2, §6.3 and §7 describe.

**Architecture:** Same layers as Plan 3. Pure logic goes in `apps/forge/src/domain` and is unit-tested. Behaviour goes in `apps/forge/src/services` and is tested against the in-memory fakes in `test/fakes.ts`. Thin adapters in `src/infra` implement the ports with Forge APIs. The scan is a queue consumer (`scan-queue`). It reads closed requests as the app with the enhanced JQL search, triages them with the Plan 1 engine (`llmPolicy: 'when-flagged'`), writes `finding` rows and publishes counts on Forge Realtime. The "Night round" page is a third Custom UI build (`queue`), mounted as `jiraServiceManagement:queuePage`. The wizard extends the Plan 3 admin page. The demo data is JSON under `apps/forge/fixtures/corvane/` plus a seeded generator for routine requests. It is loaded as the user in batches of 20.

**Tech Stack:** As Plan 3. Forge CLI `@forge/cli` 15.1.0 on Node 24.22.2, runtime `nodejs24.x`, `@forge/api` 8.5.0, `@forge/events` 3.0.10, `@forge/kvs` 2.1.2, `@forge/llm` 1.0.10, `@forge/resolver` 2.0.2, `@forge/sql` 4.0.10, `@forge/bridge` 7.3.0, React 19.3 with Atlaskit, Vite 8.3.8, zod 4, Vitest 5, Biome 2, TypeScript 7. New: `@forge/realtime`, pinned to the newest version published at least two weeks before 1 Dec 2026. Read it before installing; the user's standing approval covers installing it after that read.

**Spec:** `docs/superpowers/specs/2026-11-18-nightround-design.md`: §1 (success measures 1 and 2), §3.1 (modules), §3.2 (identities), §4.2 (tables `scan`, `finding`, `complaint_index`, `device_*`; Plan 4 puts scans per day in `scan_usage`), §4.3 (Assets), §4.4 (KVS), §5.1 steps 2–4 (the Night round path and the cache), §5.3 (caps), §6.2 (the Night round page), §6.3 (the wizard), §7 (demo data), §9 (errors), §18 items 9 and 10. Read it with `docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md` ("Moved to Plan 4", "Open items") and the "For Plan 4" line of `docs/superpowers/plans/2026-11-18-nightround-plan-1-handoff.md`.

**On the plan's form.** The project is about a week behind, so this plan is tighter than Plan 3. It gives every interface, SQL statement, algorithm, rule and test case in full. It shows code where the shape is not obvious, and leaves routine code to the implementer, who follows the Plan 3 file it names as the pattern. No step says "handle errors" without saying which errors and what happens.

## Global Constraints

- **Scope** (spec §14.7, the user's brief of 1 Dec):
  - In scope: the Night round (scan, queue page, Realtime progress, bulk reopen, dismiss, the Lots tab, CSV export); the data-loading setup wizard, including devices (Assets with the SQL fallback) and Remove demo data; the Corvane demo data and fixtures; the dev2 false-alarm investigation.
  - Out of scope (Plan 5): the Rovo agent, actions, MCP, skills, Automation, and wizard step 5 (MCP). Out of scope (Plan 6): the Health tab.
- **Language.** Everything committed is English only. Talk with the user in Vietnamese.
- **Private folders and staging.** Never read or stage `reports/`, `research_notes/`, `external_research/` or `prompts/`. Stage files by explicit path only (`git add <path>`); never `git add -A`, `git add .` or `git commit -a`.
- **The blind set.** Never open `eval/blind/cases.json`, `eval/blind/scenarios.md` or `apps/forge/src/eval/data/blind.json`. Never tune rules or prompts on the blind set. The blind measurement reports aggregates only.
- **Rules version.** `RULES_VERSION` is pinned by a source-hash test. Any change to `lexicon.ts`, `match.ts`, `rules.ts` or `llm.ts` bumps it. A bump means every eval set is measured again, live, before the PR.
- **LLM and cost** (spec §5.3):
  - Forge LLM only, called only in async consumers, never in a UI resolver.
  - The daily cap (default 300 calls) is shared by live triage and the Night round.
  - At most 500 requests per scan and at most 3 scans per day per installation.
  - Kill switch: `NIGHTROUND_LLM_ENABLED`.
- **Identities** (spec §3.2):
  - As the app: reading requests during a scan, writing `finding` and `scan` rows, publishing progress, writing the SQL device registry.
  - As the user: reopening a request and its comment, demo loading (create, comment, transition, properties), seeded determinations, every Assets call, creating and deleting the demo project.
  - The page's result read runs a JQL search as the user, so it shows only requests the user can view (spec §8 security).
- **Patient data** (spec §4.5):
  - Store only keys, dates, account IDs, lot codes and quotes of at most 300 characters. Summaries are read at display time as the user and never stored.
  - Logs carry keys, counts and reasons, never ticket text.
  - Realtime payloads carry counts and the scan ID only, because global channels are not secured by the app context (Forge Realtime docs, read 1 Dec).
- **Proof** (the user's rule):
  - Every live step leaves masked output under `docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/`. Use `apps/forge/scripts/proof.sh` for commands and `apps/forge/scripts/save-proof.sh` for text read from a browser or a REST reply. Task 2 points both scripts at this folder.
  - Never commit a site hostname, cloud ID, account ID, email address or web trigger URL; write the site as `<demo-site>`.
  - **The repository is public** (checked 1 Dec, `gh repo view`), so a leak is published at push time. Run the mask test before every push.
- **Credentials.** The controller never types credentials or tokens. The user runs `forge login` if `forge whoami` fails.
- **Standing approval** (since 1 Dec): package installs after reading them, commits, pushes, the PR, dev-site deploys, installs and upgrades, and live checks. Ask first before merging to `main`, before anything public, and before any delete on the dev site other than the test requests this plan creates and deletes itself. "Remove demo data" is tested live only on the user's word.
- **Running Atlassian's CLI.** The `forge` on PATH is Foundry's tool. Run Atlassian's CLI through `proof.sh` with `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node`. The workspace build and tests run on the default Node 24.12.0.
- **Lockfile.** After any dependency change, `/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node /c/Users/eric/AppData/Roaming/nvm/v24.22.2/node_modules/npm/bin/npm-cli.js ci --dry-run` must succeed.
- **Checks before commit.** `npm run format`, then `npm run check`, must be green on every commit.
- **Commit and PR trailers.** Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- **Branch.** `plan-4-night-round`, in the worktree `.claude/worktrees/plan-4-night-round`. Push it and open the PR against `main`; merge only on the user's word.
- **Projects on the dev site:**
  - `CORV` ("Corvane Support") is the demo project. The name check is done (Task 2).
  - `NRT` keeps its Plan 3 test requests.
  - Leave `NRPA`, `NRPB` and `NRPC` alone.
- **UI** (the user's rules):
  - Custom UI with Atlaskit and ADS tokens only, correct in both Jira themes.
  - Invoke each design skill with the Skill tool right before the step it covers:
    - `premium-product-ui`: the main standard, for both surfaces.
    - `dataviz`: the results, the Lots tab, the progress.
    - `design-motion-principles`: only the 412→7 sweep and the Realtime progress.
    - `design:ux-copy`.
    - `design:accessibility-review`: WCAG 2.1 AA, before a surface is called done.
    - `design:design-critique`: on live screenshots, in Task 11.
  - Every number shown is real. Performance is measured live. No budget or threshold is loosened to pass.
- **The decision-support sentence** stays word for word, and the Night round page shows it: "Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator."

## Performance budgets (set before building; measured live in Task 10)

| What | Budget | How it is measured |
|---|---|---|
| Night round page: from navigation to the first resolver answer rendered | median of 5 warm reloads ≤ 1,800 ms (the panel's budget) | Resource Timing in the Jira page, as Plan 3 `t12-panel-perf` |
| A full scan of the 412 demo requests, cold cache | ≤ 120 s from Start to status `done` | `scan.started_at` and `finished_at`, plus the page clock |
| First Realtime progress event after Start | ≤ 10 s | page log of the first event's arrival |
| LLM calls for one scan of the demo data, cold cache | ≤ 30 | `scan.llm_calls` |
| Each Custom UI build (panel, admin, queue) | ≤ 200 KB gzip | `scripts/bundle-size.mjs` (Plan 3 budget) |
| One demo-load batch of 20 requests | < 25 s (the resolver limit) | resolver timing log per batch |
| The issue panel after this plan's change | median ≤ 1,800 ms, measured again | Plan 3 method |

## Review Focus

1. **A scan must survive being cut off.**
   - The consumer can time out, be retried, or a Jira read can throw mid-batch. The scan must not count a request twice, write a finding twice, or stay `running` forever.
   - Resuming from `scan.cursor` and the unique key `(scan_id, issue_key)` cover the first two.
   - A scan with no progress for 15 minutes reads as `partial` on the page.
   - Task 4 pins all three.
2. **A request the agent cannot see must not appear.**
   - The scan reads as the app, but the page shows only keys that a JQL search as the user returns, and the CSV export does the same.
   - A finding whose request was deleted or moved is dropped from the view and the export, and counted as "not visible".
   - Task 5 pins it.
3. **An abandoned demo load must not mute triage.**
   - `seedingInProgress` silences every trigger. If the admin closes the tab mid-load, the flag must expire on its own: it is honoured only until `seedingUntil`, and each batch extends it by 2 minutes.
   - Task 2 pins the expiry; Task 6 pins that a finished load clears it.
4. **The reopen note must not feed triage, and a forged one must not hide text.**
   - The reopen comment is written as the user (spec §3.2), so the Plan 3 rule "app account plus `nightround-note`" does not exclude it.
   - New rule: a comment carrying `nightround-note` is left out when an app account wrote it, or when its whole text is exactly a Nightround note (`NOTE_TEXT_RE`). A forged property on any other text is read like any comment.
   - Task 5 pins both.
5. **Bulk reopen is partial by nature.**
   - Some requests have no reopen transition, or the user lacks permission. Each key gets its own result.
   - A failure leaves that finding `open` and never stops the others.
   - Only keys that moved get the note, and their findings become `reopened`.
   - Task 5 pins a mixed batch.

## Decisions made while writing this plan (rulings)

- **R1, the scan's request list.**
  - **Decision:** the first scan job fetches the IDs of every matching request with the enhanced search, `POST /rest/api/3/search/jql`, as the app. The JQL is `project = X AND statusCategory = Done AND resolved >= -Nd ORDER BY resolved DESC`, asking for `id` only and following `nextPageToken`. The job keeps the first 500 IDs and stores them in `scan.issue_ids` with `total`. Each later step takes the next 50 IDs, from `scan.cursor`, and reads them with one search, `id in (…)`, asking for fields and properties.
  - **Why:** `total` is exact, the order is stable, and resuming needs only an index, never a page token that may have expired.
  - **Cost if wrong:** one more search call per scan.
- **R2, a long job and its hand-off.**
  - **Decision:** one consumer run handles batches of 50 in a row until it has used 600 s of its 900 s timeout, then pushes a continuation job with the same scan ID.
  - **Why:** spec §3.1 says batches of 50, at most 900 s per job. Chaining batches inside one run avoids a queue hop per batch.
  - **Cost if wrong:** none; the hand-off is tested.
- **R3, which requests are already evaluated** (spec §6.2).
  - **Decision:** one SQL read per batch, `determination WHERE issue_key IN (…)`, keeps the newest record per key. A key with a record is "already evaluated", unless that record is fast-path with `triage_mode = 'rules-only'`. Such a key is triaged with `llmPolicy: 'always'`; every other key uses `'when-flagged'`.
  - **Cost if wrong:** none; it is the spec's rule.
- **R4, caching a scan result for live triage.**
  - **Decision:** a hybrid result under `'when-flagged'` is also cached under `'always'`.
  - **Why:** for a flagged request both policies make the same LLM call on the same text (spec §5.1 step 2's own reasoning). A request the Night round reopens then gets its live triage from the cache, with no second LLM call.
  - **Cost if wrong:** none for correctness; the row is identical.
- **R5, no triage properties on closed requests.**
  - **Decision:** the scan writes `finding` rows, never `nightround-triage` on closed requests.
  - **Why:** 412 property writes would add load and noise for no reader.
  - **Cost if wrong:** Plan 5's actions read findings from SQL, which they do anyway.
- **R6, what a finding stores.**
  - **Decision:** a finding stores `position` (its index in the scan), `resolved_at`, `closed_by` (an account ID, from the request's changelog, read for findings only), `lots` (JSON lot codes) and `mode`. The summary is read at display time as the user.
  - **Cost if wrong:** one changelog read per finding.
- **R7, Realtime with a polling fallback.**
  - **Decision:** the consumer calls `publishGlobal('nightround-scan', {scanId, …counts})` after every 10 requests and at the end. Consumers must use the global variant (Forge docs, 1 Dec). The page subscribes and refetches the scan on each event. With no event for 5 s while a scan runs, it polls every 5 s (spec §9).
  - **Cost if wrong:** a few extra resolver calls.
- **R8, who may do what.**
  - **Decision:** any user who can open the page in a protected project may start a scan (the caps bound the cost) and may reopen, which runs as the user, so Jira's own permissions apply. Dismiss is for the reviewer list only. Dismissing hides a possible complaint, which is a determination-like decision.
  - **Cost if wrong:** an agent asks a reviewer to dismiss.
- **R9, reopen.**
  - **Decision:**
    - Reopen goes through the Plan 3 `pickReopenTransition` (an `indeterminate` status first, else `new`), as the user.
    - It adds an internal comment as the user: `Reopened by Night round #<seq>: possible unevaluated complaint.` The comment carries `sd.public.comment {internal: true}` and `nightround-note`.
    - It then clears the request's `seed:` mark, so the request is live again, and queues a live triage with the new reason `'reopened'`.
    - A comment that comes back public is deleted at once, as in Plan 3 R13.
  - **Cost if wrong:** one live triage per reopened request, usually served from the R4 cache.
- **R10, CSV.**
  - **Decision:** the resolver builds the CSV text, every finding of the scan visible to the user with its handling status, and the page downloads it through a Blob URL and `<a download>`. The Custom UI iframe sandbox allows downloads started by a user gesture (Forge iframe docs, read 1 Dec).
  - **Decision:** cells are escaped against formula injection with `csvCell`, which moves from `@nightround/cli` to `@nightround/contract` so the CLI and the app share one copy (spec §14.1).
  - **Cost if wrong:** the user copies the CSV from a text area (the fallback if the live download fails).
- **R11, the lot index.**
  - **Decision:** every determination (panel submit and seeded) replaces the request's `complaint_index` rows: one row per lot in the trusted triage property (`lots[]` ∪ `udis[].lot`), each with `udi_di`, `categories`, `received_at` = day 0 and the outcome.
  - **Decision:** the Lots tab counts `COMPLAINT` rows with `received_at` in the last 30 days, per lot. It flags "Consider CAPA" at or above `settings.lotThreshold` (default 3). Beside the count it shows the open Night round findings of the latest scan that name the lot.
  - **Cost if wrong:** a revised determination briefly double-counts if the replace fails half-way; the replace is one delete and one insert, delete first.
- **R12, settings and setup.**
  - **Decision:** `Settings` gains `scanWindowDays` (30, 90 or 365; default 90) and `lotThreshold` (1–50; default 3).
  - **Decision:** `Setup` gains `seedingUntil` (an ISO time, see Review Focus 3), `demo` (`{projectKey, loaded, total, finishedAt}`) and `devices` (`{registry: 'assets' | 'sql', schemaId?, productTypeId?, lotTypeId?, reason?}`).
  - **Cost if wrong:** additive schema; old KVS values still parse.
- **R13, the demo project.**
  - **Decision:** the wizard creates `CORV` as the user with `POST /rest/api/3/project`: template `com.atlassian.servicedesk:simplified-external-service-desk`, type `service_desk`, the caller as lead. It then protects `CORV`.
  - **Decision:** if the call needs a scope the app lacks, add it (`manage:jira-project`), which makes this a major version, and record the upgrade.
  - **Cost if wrong:** one more major version and an `install --upgrade`.
- **R14, the demo data's shape** (spec §7). There are 412 closed requests and 6 open ones.
  - **Closed requests:**
    - 2 complaints determined earlier on lot `2406A`;
    - 7 hidden complaints closed as how-to questions;
    - 15 traps: negations, harm not caused by the device, hypotheticals. The 4 harm traps stay flagged by the harm floor and show in the held group (R19);
    - 12 more hand-written routine requests;
    - 376 generated routine requests, from about 30 templates with a fixed seed.
  - **Tests pin the counts:**
    - the rules flag each hidden complaint (score ≥ 25 or a harm signal). Otherwise the `'when-flagged'` Night round would never show it to the LLM.
    - every routine request is `unlikely` with no harm under the rules. This is the Plan 1 handoff's "For Plan 4" line.
  - **What stays live:** whether the LLM keeps the 7 and clears the other 11 traps is only known live (Task 10), and those numbers are reported as measured.
  - **Cost if wrong:** the live count differs from 7, and the plan says what happens then (Task 10 Step 6).
- **R15, Assets and the SQL registry** (spec §4.3, §6.3 step 3).
  - **Decision:** the Devices step tries Assets as the user, following the Plan 2 S5 recipe:
    - schema "Nightround Devices";
    - Product with UDI-DI, Model, FDA product code, Markets;
    - Lot with Lot number, Product (reference), Manufactured, Expiry, Quantity;
    - the reference attribute's `additionalValue` taken from an existing reference attribute, else Lot keeps the UDI-DI as text.
  - **Decision:** on any failure it writes the same 2 products and 6 lots to `device_product` and `device_lot` as the app, and records `registry: 'sql'` with the reason.
  - **Decision:** reads go through `DeviceRegistry.lookup({udiDi?, lot?})`, as the user for Assets.
  - **Cost if wrong:** the SQL fallback carries the demo.
- **R16, the panel's lot line.**
  - **Decision:** the panel gains one line under the device line, "Lot 2406A: 3 complaints in 30 days", with "Consider CAPA" when flagged. It links to the Night round page's Lots tab with `router.navigate`.
  - **Decision:** it is read in the panel's first round of parallel reads (one SQL query), and the panel's load time is measured again.
  - **Cost if wrong:** if the measured median passes 1,800 ms, the line moves to a second call after first paint.
- **R17, Remove demo data.**
  - **Decision:** take the gate off `CORV` (Plan 3 `changeGate('remove')`), then `DELETE /rest/api/3/project/CORV?enableUndo=true` as the user (it goes to the trash). Then delete Nightround's own rows for `CORV-%` keys: `finding`, `scan`, `complaint_index` and `determination` (the demo's records). Then delete the `seed:CORV-` and `triage-hash:CORV-` KVS marks, and stop protecting `CORV`.
  - **Why:** a reload creates `CORV-1` again, and old records for that key would wrongly mark it evaluated.
  - **Cost if wrong:** a project restored from the trash has no Nightround records. The admin guide says so.
- **R18, the dev2 investigation.**
  - **Decision:** for the non-blind sets only, the measurement report gains per-row `detail` for flagged rows: the rules' verdict and harm signal, the LLM's assessment, its rationale and its first verified quote. The blind report still has no rows, and a test pins it.
  - **Decision:** dev2 is measured once more, live (40 calls). The cause of each false alarm is written down. A fix is made only if it is general (a rule about kinds of text, not about one ticket), and only with a `RULES_VERSION` bump and a live re-measure of dev, dev2 and blind.
  - **Cost if wrong:** about 90 LLM calls.
- **R19, harm mentions held for a person** (decided by the user on 1 Dec; spec §19 item 1).
  - **Decision:** the 4 harm traps stay in the closed set. The harm floor (§15) keeps them `possible`, so the Night round shows them as their own group below the possible complaints: harm is mentioned, the model judged it unrelated to the device, a person confirms. The group comes from the merged result (`llmVerdict`), never from ticket IDs. Cards in it keep their quote, reopen and dismiss.
  - **Decision:** the 10-second moment reads "7 missed complaints found, plus 4 harm mentions held for a person", restated from the live scan. Nothing is tuned to reach a number.
  - **Cost if wrong:** one more group on the page and one CSV column.

---

## File Structure

```
packages/contract/src/csv.ts                csvCell, moved from the CLI (Task 2)
packages/cli/src/scan/report-csv.ts         imports csvCell from @nightround/contract (Task 2)
apps/forge/
  manifest.yml                              queuePage, scan-queue, scan consumer, resources, scopes (Task 7)
  package.json                              @forge/realtime; build:ui adds --mode queue (Tasks 7, 8)
  scripts/proof.sh, save-proof.sh           default proof folder: Plan 4 (Task 2)
  fixtures/corvane/
    devices.json                            2 products, 6 lots (Task 3)
    hand-written.json                       ~42 hand-written requests with roles and comments (Task 3)
    routine-templates.json                  ~30 routine templates with slots (Task 3)
  src/domain/
    settings.ts                             scanWindowDays, lotThreshold, Setup additions, seedingActive() (Task 2)
    eval-detail.ts                          per-row detail for non-blind reports (Task 1)
    demo/prng.ts, demo/routine.ts, demo/dataset.ts   seeded generator and the full dataset (Task 3)
    night-round.ts                          JQL, batch plan, candidate rule, finding row, ordering, stale scan (Task 4)
    lots.ts                                 lot index rows, lot summary, CAPA flag (Task 5)
    note.ts                                 NOTE_TEXT_RE, reopenNote(seq) (Task 5)
    csv-export.ts                           findings to CSV (Task 5)
    demo-load.ts                            batch payloads: create, comments, transition plan, seeded records (Task 6)
  src/ports.ts                              ScanStore, FindingStore, LotIndexPort, SearchPort, RealtimePort,
                                            DeviceRegistry, DemoPort (Task 2)
  src/infra/sql.ts                          migrations v004–v009 and the new stores (Task 2)
  src/infra/search.ts                       enhanced JQL search as app / as user, changelog closer (Task 7)
  src/infra/realtime.ts                     publishGlobal adapter (Task 7)
  src/infra/demo.ts                         project create/delete, bulk create, comment, transition as the user (Task 7)
  src/infra/assets.ts                       AssetsRegistry (Task 7)
  src/services/night-round.ts               startScan, runScanJob (Task 4)
  src/services/night-round-view.ts          getNightRound, reopen, dismiss, exportCsv, lots (Task 5)
  src/services/wizard.ts                    createDemoProject, loadDemoBatch, finishDemoLoad, setupDevices,
                                            removeDemoData (Task 6)
  src/services/panel.ts                     complaint_index on submit; lot line in the state (Task 5)
  src/services/eval-run.ts                  per-row detail (Task 1)
  src/handlers/queue-resolver.ts            the Night round page resolver (Task 7)
  src/handlers/consumers.ts                 scanConsumer (Task 7)
  src/handlers/admin-resolver.ts            wizard calls (Task 7)
  src/infra/jira-map.ts                     commentFrom uses NOTE_TEXT_RE (Task 5)
  static/app/queue/index.html, main.tsx     the third UI build (Task 8)
  static/app/src/queue/*                    the Night round page (Task 8)
  static/app/src/admin/Wizard.tsx …         the wizard (Task 9)
  static/app/src/panel/Suggestion.tsx       the lot line (Task 9)
  test/…                                    one test file per new module; fakes for every new port
docs/superpowers/plans/2026-12-01-nightround-plan-4-night-round.md     this plan
docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/         masked proof
docs/superpowers/plans/2026-12-01-nightround-plan-4-handoff.md        results, rulings, moved to Plan 5 (Task 12)
README.md, docs/superpowers/specs/2026-11-18-nightround-design.md     updated in Task 12 (spec §19)
```

---
### Task 1: Where dev2's false alarms come from (R18, offline part)

**Files:**
- Create: `apps/forge/src/domain/eval-detail.ts`, `apps/forge/test/domain/eval-detail.test.ts`
- Modify: `apps/forge/src/services/eval-run.ts`, `apps/forge/src/api-types.ts` (`EvalReport.rows[].detail`), `apps/forge/static/app/src/admin/Measurement.tsx` (show the detail of false alarms)
- Proof: `docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t1-dev2-rules.txt`

**Interfaces:**
- Consumes: `screenRules`, `normalizeSegments`, `triage`, `EvalCase`, `EvalRow` from `@nightround/screening`; `summarizeEval` from `src/domain/eval-summary.ts`.
- Produces: `EvalDetail = { rulesVerdict: Verdict; rulesHarm: boolean; llmVerdict: Verdict | null; rationale: string | null; quote: string | null }` and `EvalReport.rows?: (EvalRow & { detail?: EvalDetail })[]`. The detail is filled only for flagged rows of `dev` and `dev2`.

What is known on 1 Dec, from `t13-measure-dev2.txt` (Plan 3): with the LLM, dev2's false alarms are E08, E14, E25, E30 and E31 (5 of 16). With the rules alone they are E08, E25 and E34 (3 of 16). The LLM cleared E34 and added E14, E30 and E31.

- [ ] **Step 1: The rules' view of the six cases, offline.** For E08, E14, E25, E30, E31 and E34, run the Plan 1 engine (`screenRules(normalizeSegments(segments))`, through a small script in the scratchpad that imports the built `@nightround/screening`). Print verdict, score, harm signal and matched entry IDs, and save the output with `save-proof.sh t1-dev2-rules "rules on the six dev2 false-alarm cases"`. Expected: E08 and E25 carry a harm signal (emergency room; admitted, surgery). The spec §15 item 1 floor then keeps them at `possible` whatever the LLM says. E14, E30 and E31 are `unlikely` under the rules, so only the LLM flagged them.
- [ ] **Step 2: Failing test for the detail.** In `eval-detail.test.ts`, check three things:
  1. `withDetail(rows, results, cases, 'dev2')` attaches `detail` to flagged rows only. `rulesVerdict` comes from `screenRules(normalizeSegments(case.segments))`; `llmVerdict` and `rationale` come from the triage result; `quote` is the first evidence quote.
  2. For `'blind'` it returns the rows untouched, and `summarizeEval` still drops them.
  3. `rationale` and `quote` are cut to 300 characters.
- [ ] **Step 3: Implement.** `runEvalJob` stops calling `runEval` and calls `triage` per case itself, so it keeps each `TriageResult`. It builds the same `EvalRow` objects `runEval` builds; copy the mapping from `packages/screening/src/eval.ts`. It then calls `withDetail`. The triage result has no separate LLM verdict, so `llmVerdict` is the merged verdict when `mode === 'hybrid'`, else null. A code comment says so.
- [ ] **Step 4: Show it.** The Measurement card lists, under "False alarms", each ID with its rules verdict, harm flag, merged verdict and rationale. Run the UI tests.
- [ ] **Step 5: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): measurement detail for false alarms on the dev sets`.

The live re-run and the written explanation are Task 10 Step 9.

---

### Task 2: Foundations: settings, ports, tables, stores and fakes

**Files:**
- Create: `packages/contract/src/csv.ts`, `packages/contract/test/csv.test.ts`
- Modify:
  - `packages/contract/src/index.ts` (export `csvCell`);
  - `packages/cli/src/scan/report-csv.ts` (import it; delete the local copy) and its test import;
  - `apps/forge/scripts/proof.sh`, `apps/forge/scripts/save-proof.sh` (default folder `2026-12-01-nightround-plan-4-evidence`);
  - `apps/forge/src/domain/settings.ts`, `apps/forge/src/domain/jobs.ts`, `apps/forge/src/keys.ts`, `apps/forge/src/ports.ts`, `apps/forge/src/infra/sql.ts`, `apps/forge/src/infra/kvs.ts`, `apps/forge/src/infra/deps.ts`;
  - `apps/forge/test/fakes.ts`, `apps/forge/test/infra/sql.test.ts`, `apps/forge/test/domain/settings.test.ts` (create if absent).
- Proof: `t2-corvane-name.txt` (the name check), `t2-tests.txt`

**Interfaces (Produces, used by every later task):**

```ts
// src/domain/settings.ts
export const SCAN_WINDOWS = [30, 90, 365] as const;
// SettingsSchema adds:
//   scanWindowDays: 30 | 90 | 365, default 90
//   lotThreshold: integer 1..50, default 3
export const SetupSchema = z.object({
  seedingInProgress: z.boolean().default(false),
  seedingUntil: z.iso.datetime().nullable().default(null),
  demo: z.object({ projectKey: z.string(), loaded: z.number().int(), total: z.number().int(),
                   finishedAt: z.iso.datetime().nullable() }).nullable().default(null),
  devices: z.object({ registry: z.enum(['assets', 'sql']), schemaId: z.string().optional(),
                      productTypeId: z.string().optional(), lotTypeId: z.string().optional(),
                      reason: z.string().max(300).optional() }).nullable().default(null),
});
/** Review Focus 3: the flag counts only until seedingUntil; a flag with no time counts (Plan 3 data). */
export function seedingActive(setup: Setup, now: Date): boolean;
export const SEEDING_LEASE_MS = 120_000;

// src/domain/jobs.ts
// TRIAGE_REASONS gains 'reopened'.
export const ScanJobSchema = z.object({ scanId: z.string().min(1).max(64), part: z.number().int().min(0).max(100) });
export type ScanJob = z.infer<typeof ScanJobSchema>;

// src/keys.ts
export const QUEUES = { triage: 'triage-queue', eval: 'eval-queue', scan: 'scan-queue' } as const;
export const REALTIME_CHANNEL = 'nightround-scan';

// src/ports.ts (new)
export type ScanStatus = 'running' | 'done' | 'partial' | 'failed';
export interface ScanRow { id: string; seq: number; projectKey: string; windowDays: number; startedBy: string;
  startedAt: string; finishedAt: string | null; status: ScanStatus; issueIds: string[] | null; cursor: number;
  total: number | null; capped: boolean; reviewed: number; evaluated: number; candidates: number;
  llmCalls: number; error: string | null; updatedAt: string; }
export interface ScanStore {
  /** seq = the highest seq + 1 (the "#12" of spec §6.2). */
  create(row: Omit<ScanRow, 'seq'>): Promise<ScanRow>;
  get(id: string): Promise<ScanRow | null>;
  latest(projectKey: string): Promise<ScanRow | null>;
  update(id: string, patch: Partial<Omit<ScanRow, 'id' | 'seq'>>): Promise<void>;
}
export type FindingStatus = 'open' | 'reopened' | 'dismissed';
export interface FindingRow { scanId: string; issueKey: string; position: number; score: number;
  verdict: 'likely' | 'possible'; harmSignal: boolean; evidence: Evidence[]; categories: Category[];
  lots: string[]; mode: 'hybrid' | 'rules-only'; resolvedAt: string | null; closedBy: string | null;
  status: FindingStatus; actor: string | null; reason: string | null; updatedAt: string; }
export interface FindingStore {
  /** INSERT IGNORE on (scan_id, issue_key): a retried batch never doubles a finding. */
  insert(row: FindingRow): Promise<void>;
  list(scanId: string): Promise<FindingRow[]>;
  setStatus(scanId: string, issueKey: string, change: { status: FindingStatus; actor: string;
    reason: string | null; at: string }): Promise<void>;
}
export interface LotIndexRow { issueKey: string; lot: string; udiDi: string | null; categories: Category[];
  receivedAt: string; outcome: Outcome; }
export interface LotIndexPort {
  /** Deletes the issue's rows, then inserts these (R11). */
  replace(issueKey: string, rows: LotIndexRow[]): Promise<void>;
  /** COMPLAINT rows with receivedAt >= sinceDay (YYYY-MM-DD); `lots` filters when given. */
  complaintsSince(sinceDay: string, lots?: string[]): Promise<LotIndexRow[]>;
}
export interface DeviceInfo { products: { udiDi: string; name: string; model: string }[];
  lots: { lot: string; udiDi: string | null; productName: string | null; expiry: string | null }[]; }
export interface DeviceRegistry { lookup(query: { lots: string[]; udiDis: string[] }): Promise<DeviceInfo>; }
// DeterminationStore gains: latestForKeys(keys: string[]): Promise<Map<string, DeterminationRecord>>;
// UsagePort gains: addScan(day: string): Promise<void>; scansOn(day: string): Promise<number>;
// QueuePort gains: pushScan(job: ScanJob): Promise<void>;
// Deps gains: scans, findings, lotIndex, devices (this task); search, realtime (Task 4); demo (Task 6).
```

**SQL** (append to `MIGRATIONS`; never edit v001–v003; one statement per migration):

```sql
-- v004_create_scan
CREATE TABLE IF NOT EXISTS scan (
  id VARCHAR(64) NOT NULL PRIMARY KEY, seq INT NOT NULL, project_key VARCHAR(16) NOT NULL,
  window_days INT NOT NULL, started_by VARCHAR(128) NOT NULL, started_at VARCHAR(32) NOT NULL,
  finished_at VARCHAR(32) NULL, status VARCHAR(16) NOT NULL, issue_ids TEXT NULL,
  cursor_pos INT NOT NULL DEFAULT 0, total INT NULL, capped TINYINT(1) NOT NULL DEFAULT 0,
  reviewed INT NOT NULL DEFAULT 0, evaluated INT NOT NULL DEFAULT 0, candidates INT NOT NULL DEFAULT 0,
  llm_calls INT NOT NULL DEFAULT 0, error VARCHAR(300) NULL, updated_at VARCHAR(32) NOT NULL,
  UNIQUE KEY uq_scan_seq (seq), KEY idx_scan_project (project_key, started_at))
-- v005_create_finding
CREATE TABLE IF NOT EXISTS finding (
  scan_id VARCHAR(64) NOT NULL, issue_key VARCHAR(32) NOT NULL, position INT NOT NULL, score INT NOT NULL,
  verdict VARCHAR(16) NOT NULL, harm_signal TINYINT(1) NOT NULL, evidence TEXT NOT NULL,
  categories TEXT NOT NULL, lots TEXT NOT NULL, mode VARCHAR(16) NOT NULL, resolved_at VARCHAR(32) NULL,
  closed_by VARCHAR(128) NULL, status VARCHAR(16) NOT NULL, actor VARCHAR(128) NULL,
  reason VARCHAR(300) NULL, updated_at VARCHAR(32) NOT NULL, PRIMARY KEY (scan_id, issue_key))
-- v006_create_complaint_index
CREATE TABLE IF NOT EXISTS complaint_index (
  issue_key VARCHAR(32) NOT NULL, lot VARCHAR(40) NOT NULL, udi_di VARCHAR(40) NULL,
  categories TEXT NOT NULL, received_at VARCHAR(10) NOT NULL, outcome VARCHAR(16) NOT NULL,
  PRIMARY KEY (issue_key, lot), KEY idx_complaint_lot (lot, received_at))
-- v007_create_device_product
CREATE TABLE IF NOT EXISTS device_product (udi_di VARCHAR(40) NOT NULL PRIMARY KEY,
  name VARCHAR(100) NOT NULL, model VARCHAR(100) NOT NULL, fda_code VARCHAR(10) NULL, markets VARCHAR(100) NULL)
-- v008_create_device_lot
CREATE TABLE IF NOT EXISTS device_lot (lot VARCHAR(40) NOT NULL PRIMARY KEY, udi_di VARCHAR(40) NOT NULL,
  manufactured VARCHAR(10) NULL, expiry VARCHAR(10) NULL, quantity INT NULL)
-- v009_create_scan_usage
CREATE TABLE IF NOT EXISTS scan_usage (usage_day VARCHAR(10) NOT NULL PRIMARY KEY, scans INT NOT NULL DEFAULT 0)
```

`cursor_pos` avoids the reserved word `CURSOR`. Scans per day go in their own small table, `scan_usage`, instead of an `ALTER TABLE` on `llm_usage`. A `CREATE TABLE IF NOT EXISTS` migration is the only kind this repo has run on Forge SQL so far. Spec §19 records the name. `ScanStore.create` computes `seq` as `SELECT COALESCE(MAX(seq), 0) + 1`, and retries once on a duplicate-key error (two starts at once).

- [ ] **Step 1: The Corvane name check.** Done while writing this plan on 1 Dec with two web searches, `"Corvane" company OR trademark OR medical` and `"Corvane Medical"`. Neither found a company, product or trademark named Corvane; the near names were CorVent Medical, Corvia Medical, Corveus Medical, CoraVie Medical and Corvion. Save that summary with `save-proof.sh t2-corvane-name "Corvane name check (web search, not a legal clearance)"`.
- [ ] **Step 2: `csvCell` moves.** Write `packages/contract/test/csv.test.ts` from the CLI's `csvCell` cases (formula prefixes `= + - @`, tab and CR, quotes, commas, newlines). Watch it fail, move the function, point the CLI at it, and run the contract and CLI tests.
- [ ] **Step 3: The proof folder.** Change the default `dir` in both proof scripts to `docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence`. `test/infra/mask.test.ts` still passes.
- [ ] **Step 4: Failing tests for settings and setup.**
  - Plan 3's KVS values (`{protectedProjects, reviewers, dailyLlmCap}` and `{seedingInProgress: true}`) still parse, with the new defaults.
  - `scanWindowDays: 45` falls back to the default.
  - `seedingActive` is:
    - true for `{seedingInProgress: true, seedingUntil: null}` (old data);
    - true when `seedingUntil` is in the future;
    - false 1 ms after `seedingUntil`;
    - false when the flag is off.
- [ ] **Step 5: Use `seedingActive` everywhere the flag is read.** That means `services/events.ts`, both places, and `services/triage-job.ts`. Plan 3's tests that set `seedingInProgress: true` must still pass.
- [ ] **Step 6: Failing SQL tests,** in `test/infra/sql.test.ts`, with the recording `SqlRunner` fake Plan 3 uses:
  - the migration names are v001 to v009, in order;
  - `scan` and `finding` round-trip JSON columns (`issue_ids`, `evidence`, `categories`, `lots`);
  - `finding.insert` uses `INSERT IGNORE`;
  - `complaint_index.replace` runs a `DELETE` before its `INSERT`s;
  - `latestForKeys([])` makes no query;
  - `latestForKeys` keeps the newest record per key by `decided_at`, then `id`;
  - `ScanStore.create` retries once on a duplicate `seq`.
- [ ] **Step 7: Implement the stores**, `SqlScans`, `SqlFindings`, `SqlLotIndex`, `SqlDeviceRegistry` and the `SqlDeterminations` and `SqlUsage` additions, following `SqlDeterminations` in `src/infra/sql.ts`. Add in-memory fakes to `test/fakes.ts` (`FakeScans`, `FakeFindings`, `FakeLotIndex`, `FakeDevices`) and add them to `fakeDeps()`. Wire the SQL stores in `forgeDeps()`.
- [ ] **Step 8: Run and commit.** Run `npm run format && npm run check`, then `bash apps/forge/scripts/proof.sh t2-tests npm test`; keep only the count lines in the proof. Commit `feat(forge): Plan 4 tables, settings, ports and the shared csvCell`.

---

### Task 3: The Corvane demo data (spec §7, R14)

**Files:**
- Create:
  - `apps/forge/fixtures/corvane/devices.json`, `hand-written.json`, `routine-templates.json`;
  - `apps/forge/src/domain/demo/prng.ts`, `routine.ts`, `dataset.ts`;
  - `apps/forge/test/domain/demo-dataset.test.ts`.
- Modify: `apps/forge/tsconfig.json` (`resolveJsonModule` if needed).

**Interfaces (Produces):**

```ts
export type DemoRole = 'determined' | 'hidden-complaint' | 'trap' | 'routine' | 'open' | 'main-demo';
export interface DemoComment { text: string; daysAgo: number; internal: boolean }
export interface DemoTicket {
  seedId: string;            // stable, e.g. "corv-h-03" or "corv-r-0217"; becomes nightround-seed.id
  role: DemoRole;
  historical: boolean;       // true for every closed request
  closed: boolean;           // 412 true, 6 false
  summary: string;
  description: string;       // plain text; the loader turns it into ADF
  comments: DemoComment[];
  daysAgo: number;           // story age; spec §7 date limitation: Jira stamps the load date
  /** Only for role 'determined': the record the loader writes as the user. */
  determination?: { allegationQuote: string; categories: Category[];
    ae: { death: Tri; seriousInjury: Tri; malfunction: Tri }; dayZeroDaysAgo: number; rationale: string };
}
export interface DemoDevices {
  products: { udiDi: string; name: string; model: string; fdaCode: string; markets: string }[];
  lots: { lot: string; udiDi: string; manufactured: string; expiry: string; quantity: number }[];
}
export function corvaneDataset(): DemoTicket[];   // deterministic: the same output on every call
export const CORVANE_DEVICES: DemoDevices;
export const DEMO_PROJECT = { key: 'CORV', name: 'Corvane Support',
  template: 'com.atlassian.servicedesk:simplified-external-service-desk' } as const;
```

**The content** (written by the implementer, in English, about Corvane Medical, which is fictional):

- **Devices** (spec §7):
  - Corvane Tidal, a patch insulin pump, GTIN `09520000123451`;
  - Corvane Pulse, an infusion pump, GTIN `09520000123468`;
  - six lots: `2406A`, `2406B`, `2407C` (Tidal) and `2405P`, `2408P`, `2409P` (Pulse). Expiry is in 2027 or later; manufacture dates are in 2024.
- **2 determined complaints**, both on `2406A`:
  - an occlusion and a cartridge leak;
  - day 0 at 9 and 4 days before load;
  - each quotes the UDI `(01)09520000123451(17)270630(10)2406A`.
- **7 hidden complaints.** Each is closed as a how-to, billing or shipping answer. Each is modelled on a pattern from FDA warning letters:
  1. a cartridge leak found when changing the patch;
  2. an occlusion alarm that kept repeating;
  3. an alarm that did not sound before the pod stopped;
  4. a glucose reading far off a fingerstick, written as a question;
  5. a Pulse infusion that stopped mid-dose;
  6. a cracked housing after a short drop, framed as a shipping question;
  7. a distributor's note in the last comment about a batch with the same leak.

  At least two of them carry a harm signal (a high glucose number, an ER visit). At least three name a lot or a UDI, and two of those are on `2406A`.
- **15 traps:**
  - 5 negations ("no alarms, everything works", "did not leak");
  - 4 cases of harm not caused by the device;
  - 4 hypotheticals ("what should I do if it ever leaks?");
  - 2 how-to questions with device words but no allegation.
- **12 hand-written routine requests:** billing, shipping, training, accounts, insurance forms.
- **6 open requests,** with `historical: false`:
  - the main demo request: summary "Occlusion alarm keeps going off, my patient's glucose went up to 320", a UDI from `2406A`, filed by a home-care nurse;
  - two more that look like complaints;
  - three routine.
- **376 generated routine requests,** from about 30 templates with slots: first names drawn from a fixed list; order numbers; months; device names used neutrally.

Each request is plain prose a real help desk would hold. No real people, no real companies. Patient names are first names only, or none.

- [ ] **Step 1: Failing dataset tests** (`demo-dataset.test.ts`):
  1. The counts: `corvaneDataset()` has 418 requests. 412 are closed and historical, and 6 are open and not historical. The role counts are 2 / 7 / 15 / 12 + 376 / 6 (including `main-demo`).
  2. Every `seedId` is unique and matches `^corv-[a-z]-\d{2,4}$`.
  3. Two calls return deep-equal arrays; the generator uses `prng.ts` (mulberry32) with the seed `20261201`.
  4. **Plan 1 handoff "For Plan 4":** for every `routine` request, `screenRules(normalizeSegments(segments))` returns `verdict: 'unlikely'` and `harmSignal: false`. On failure the message names the `seedId`.
  5. **R14:** for every `hidden-complaint`, the rules give `score >= 25` or `harmSignal: true`. Under `'when-flagged'` this is what sends it to the LLM.
  6. Every `determined` request has a determination that passes `DeterminationInputSchema` with outcome `COMPLAINT`.
  7. Every UDI written in any request parses with `@nightround/udi` as valid; a wrong check digit fails the test.
  8. The `main-demo` summary is exactly the spec §7 sentence.
  9. No text contains `@`, a phone-number pattern or a street-address pattern.
  10. Every summary is at most 120 characters, and every comment at most 2,000.
- [ ] **Step 2: Run them** to make sure they fail (the module is missing).
- [ ] **Step 3: Write `prng.ts` and `routine.ts`,** then the three JSON files, then `dataset.ts`. `dataset.ts` orders the list as determined, hidden, traps and hand-written routine requests interleaved with generated ones (a deterministic shuffle with the same PRNG), then open requests. The hidden complaints are spread through the scan order, not at the top.
- [ ] **Step 4: Iterate the wording.** Iterate only on routine wording that the rules flag (test 4) and on hidden complaints the rules miss (test 5). A hidden complaint must stay a real complaint in plain words; do not stuff it with lexicon terms. Record each change to a hidden complaint in the task report.
- [ ] **Step 5: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): Corvane demo data and its generator`.

---

### Task 4: The scan (spec §6.2 "While running", §9, R1–R7)

**Files:**
- Create: `apps/forge/src/domain/night-round.ts`, `apps/forge/src/services/night-round.ts`, `apps/forge/test/domain/night-round.test.ts`, `apps/forge/test/services/night-round.test.ts`
- Modify: `apps/forge/src/ports.ts` (`SearchPort`, `RealtimePort`), `apps/forge/src/services/triage-job.ts` (export `createLlm`), `apps/forge/test/fakes.ts`

**Interfaces:**

```ts
// ports.ts
export interface ScanIssue extends IssueSnapshot { resolved: string | null }
export interface SearchPort {
  /** As the app: ids of the JQL's issues in its order, at most `limit` (R1). */
  closedIds(jql: string, limit: number): Promise<string[]>;
  /** As the app: the issues with summary, description, all comments, created, resolution date, status, properties. */
  readBatch(ids: string[]): Promise<ScanIssue[]>;
  /** As the app: who last moved the issue into a Done-category status, from its changelog. */
  closer(issueKey: string): Promise<string | null>;
  /** As the user: which of `keys` the caller can view, with summary, resolution date and status. */
  visible(keys: string[]): Promise<Map<string, { summary: string; resolved: string | null; status: string }>>;
}
export interface ScanProgress { scanId: string; seq: number; status: ScanStatus; total: number | null;
  reviewed: number; evaluated: number; candidates: number }
export interface RealtimePort { publish(progress: ScanProgress): Promise<void> }

// domain/night-round.ts
export const MAX_SCAN_ISSUES = 500, MAX_SCANS_PER_DAY = 3, SCAN_BATCH = 50, PROGRESS_EVERY = 10,
  JOB_BUDGET_MS = 600_000, STALE_SCAN_MS = 15 * 60_000, SCAN_CONCURRENCY = 4;
/** `project = "CORV" AND statusCategory = Done AND resolved >= -90d ORDER BY resolved DESC`; throws on a bad key or window. */
export function scanJql(projectKey: string, windowDays: number): string;
export function candidatePolicy(latest: DeterminationRecord | undefined): 'evaluated' | LlmPolicy;
/** null for 'unlikely'. */
export function findingFrom(input: { scanId: string; issue: ScanIssue; position: number; result: TriageResult;
  lots: string[]; closedBy: string | null; now: string }): FindingRow | null;
/** Harm first, then score descending, then position. */
export function orderFindings(rows: FindingRow[]): FindingRow[];
/** A running scan whose updatedAt is older than STALE_SCAN_MS reads as 'partial'. */
export function effectiveStatus(scan: ScanRow, now: Date): ScanStatus;
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]>;

// services/night-round.ts
export async function startScan(ctx: { projectKey: string; accountId: string }, input: unknown, deps: Deps): Promise<ScanRow>;
export type ScanJobOutcome = { status: 'skipped'; reason: 'not-found' | 'not-running' } |
  { status: 'continued' | 'done'; reviewed: number; llmCalls: number };
export async function runScanJob(job: ScanJob, deps: Deps, startedAtMs?: number): Promise<ScanJobOutcome>;
```

**`startScan`** (as the caller, in the page's project):
- It refuses, with a `UserError` in plain words, when:
  - the project is not protected;
  - `windowDays` is not 30, 90 or 365;
  - `deps.usage.scansOn(today) >= MAX_SCANS_PER_DAY` ("Three night rounds ran today. The next one can start tomorrow (UTC).");
  - the latest scan of the project is `running` and not stale ("A night round is already running in this project.").
- Otherwise it creates the scan with status `running`, cursor 0 and `issueIds: null`. It calls `addScan(today)` and pushes `{scanId, part: 0}`. A push failure marks the scan `failed` with the error and rethrows.

**`runScanJob`:**
1. Read the scan. A missing scan or a status other than `running` returns `skipped`.
2. If `issueIds` is null, call `closedIds(scanJql(...), MAX_SCAN_ISSUES + 1)`. Set `capped = ids.length > 500`, keep the first 500 IDs, and save `issueIds` and `total`.
3. Loop while `cursor < total` and the job is inside `JOB_BUDGET_MS`:
   1. Take `ids.slice(cursor, cursor + SCAN_BATCH)`. Call `readBatch`, then `latestForKeys` once for the batch.
   2. Read today's usage once per batch.
   3. Run `mapLimit(SCAN_CONCURRENCY)` over the batch, in ID order. For each request:
      - If it is missing from `readBatch` (deleted or moved), it counts as reviewed and nothing else.
      - Its policy is `candidatePolicy(latest)`. `'evaluated'` adds to `evaluated`.
      - Otherwise, take `issueSegments`, `contentHash`, then `triageCache.get(hash, cachePoliciesFor(policy), RULES_VERSION)`.
      - On a cache miss, run `triage(segments, { llm: allowed ? client : null, llmPolicy: policy, maxLlmChars: MAX_LLM_CHARS })`. `allowed` is `llmAllowed({flag, usedToday: usageAtBatchStart + client.calls, cap})`. The client is created once per job and lazily, with the Plan 3 `createLlm` fallback.
      - Cache the result when `isCacheable`. R4: also under `'always'` when the policy was `'when-flagged'` and `fallbackReason === null`.
      - A verdict other than `unlikely` gets `closer(key)` and the lots from `contractIdentifiers(fullText(segments), yearOf(...))`, as `lots ∪ udis[].lot`, deduped. Then `findings.insert(findingFrom(...))` and `candidates += 1`.
      - Every `PROGRESS_EVERY` requests, update the scan's counters and `updatedAt`, then `realtime.publish`. A publish error is logged and ignored.
   4. After the batch, add this batch's calls to `usage.add(day, ...)`. Set `cursor += batch.length` and update the scan, including `llmCalls`.
4. When `cursor >= total`, set status `done` and `finishedAt`, publish, and log `scan finished` with counts. Otherwise push `{scanId, part: part + 1}` and return `continued`.
5. An error that escapes a batch is caught by the handler's retry policy (Task 7). After the last retry the handler sets the scan `partial` with the error text, cut to 300 characters.

- [ ] **Step 1: Failing domain tests** (`night-round.test.ts`):
  - **`scanJql`:**
    - the exact string for `CORV` / 90;
    - it throws for `corv`, `CORV; DROP` and window `45`.
  - **`candidatePolicy`:**
    - undefined gives `'when-flagged'`;
    - a reviewer record gives `'evaluated'`;
    - a fast record with `triageMode: 'hybrid'` gives `'evaluated'`;
    - a fast record with `'rules-only'` gives `'always'`.
  - **`findingFrom`:**
    - null for `unlikely`;
    - keeps at most 3 evidence items, each quote ≤ 300 characters;
    - `status: 'open'`.
  - **`orderFindings`:**
    - harm 30 before no-harm 90;
    - equal score falls back to position.
  - **`effectiveStatus`:** a running scan updated 15 min + 1 ms ago is `partial`; at exactly 15 min it is still `running`.
  - **`mapLimit`:**
    - never runs more than `limit` at once (count in-flight calls);
    - keeps result order;
    - rejects when one item throws.
- [ ] **Step 2: Failing service tests** (`test/services/night-round.test.ts`, with `fakeDeps()` and a `FakeSearch` holding 120 `ScanIssue`s and a `FakeLlm`):
  1. **Counts.** A 120-request project with 2 records (one fast `rules-only`) and 3 rules-flagged requests gives: `total` 120, `reviewed` 120, `evaluated` 1, findings for the 3 flagged requests plus the `rules-only` one when its LLM reply is `possible`, and `status` `done`. The `'always'` request reaches the LLM although the rules say unlikely.
  2. **Cap.** With 501 matching IDs, `total` is 500 and `capped` is true.
  3. **Resume** (Review Focus 1):
     - Pass a `startedAtMs` far in the past, so the budget is used after the first batch. The job returns `continued` and pushes `part: 1`.
     - Running part 1 finishes. Every key is reviewed once, and the finding count equals that of an uninterrupted run.
     - A rerun of an already-finished batch (cursor reset by hand in the fake) inserts no duplicate findings.
  4. **Daily cap.** With `usedToday = cap - 1`, only one LLM call is made. The other flagged requests are `rules-only` and still become findings when the rules flag them.
  5. **Cache** (R4). A second scan of the same project makes 0 LLM calls. After the first scan, the cache holds both `'when-flagged'` and `'always'` rows for a hybrid result.
  6. **Progress.** `realtime.publish` is called at least `ceil(120/10)` times. Its payloads hold only the keys of `ScanProgress`; the test checks the key set.
  7. **`startScan` refusals:**
     - not protected;
     - window 45;
     - a 4th scan in a UTC day;
     - a running scan;
     - a stale running scan is not a blocker.
  8. **Deleted request.** A key missing from `readBatch` is reviewed but has no finding, and the scan still ends `done`.
- [ ] **Step 3: Run** them to see them fail.
- [ ] **Step 4: Implement** `domain/night-round.ts`, then `services/night-round.ts`. Reuse `MAX_LLM_CHARS` and `createLlm` from `services/triage-job.ts`.
- [ ] **Step 5: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): the Night round scan`.

---

### Task 5: Results, reopen, dismiss, CSV, the lot index and the note rule

**Files:**
- Create:
  - `apps/forge/src/domain/lots.ts`, `apps/forge/src/domain/note.ts`, `apps/forge/src/domain/csv-export.ts`;
  - `apps/forge/src/services/night-round-view.ts`;
  - tests `test/domain/lots.test.ts`, `test/domain/note.test.ts`, `test/domain/csv-export.test.ts`, `test/services/night-round-view.test.ts`.
- Modify:
  - `apps/forge/src/infra/jira-map.ts` (`commentFrom`), `apps/forge/src/ports.ts` (`IssuePort` user-identity calls);
  - `apps/forge/src/services/panel.ts` (complaint index on submit; `lots` in the state), `apps/forge/src/api-types.ts`;
  - `test/fakes.ts`, `test/infra/jira-map.test.ts`, `test/services/panel.test.ts`.

**Interfaces:**

```ts
// domain/note.ts
export function reopenNote(seq: number): string;  // "Reopened by Night round #12: possible unevaluated complaint."
/** Whole-text match of every note Nightround writes: the reopen note and each safety-net comment. */
export const NOTE_TEXT_RE: RegExp;

// domain/lots.ts
export const LOT_WINDOW_DAYS = 30;
export function lotIndexRows(record: DeterminationRecord, triage: TriageProperty | null): LotIndexRow[];
export interface LotSummary { lot: string; udiDi: string | null; productName: string | null;
  complaints: number; openFindings: number; considerCapa: boolean; lastReceived: string | null }
/** Sorted: considerCapa first, then complaints descending, then lot. */
export function summarizeLots(input: { rows: LotIndexRow[]; findings: FindingRow[]; threshold: number;
  devices: DeviceInfo }): LotSummary[];

// domain/csv-export.ts
export const CSV_COLUMNS = ['scan', 'key', 'summary', 'resolved', 'verdict', 'score', 'harm', 'categories',
  'lots', 'quote', 'quote_source', 'mode', 'status', 'handled_by', 'reason', 'handled_at'] as const;
export function findingsCsv(scan: ScanRow, rows: FindingView[]): string;   // every cell through csvCell

// ports.ts: IssuePort gains, as the user (spec §3.2: reopen and its comment name the person):
//   transitionsAsUser(issueKey): Promise<TransitionOption[]>;
//   transitionAsUser(issueKey, transitionId): Promise<void>;
//   addInternalCommentAsUser(issueKey, text): Promise<{ id: string; public: boolean }>;
//   deleteCommentAsUser(issueKey, commentId): Promise<void>;

// api-types.ts
export interface FindingView { issueKey: string; summary: string; resolvedAt: string | null;
  closedBy: string | null; closedByName: string | null; verdict: 'likely' | 'possible'; score: number;
  harmSignal: boolean; quote: string | null; quoteSource: string | null; categories: Category[];
  lots: string[]; mode: 'hybrid' | 'rules-only'; status: FindingStatus; actorName: string | null;
  reason: string | null; updatedAt: string; position: number }
export interface ScanView { id: string; seq: number; status: ScanStatus; windowDays: number;
  startedAt: string; finishedAt: string | null; total: number | null; capped: boolean; reviewed: number;
  evaluated: number; candidates: number; llmCalls: number; error: string | null }
export interface NightRoundState { projectKey: string; protectedProject: boolean; canDismiss: boolean;
  windowDays: number; scansToday: number; maxScansPerDay: number; maxIssues: number;
  llm: { enabled: boolean; usedToday: number; cap: number }; scan: ScanView | null;
  findings: FindingView[]; notVisible: number; today: string }
export interface ReopenResult { issueKey: string; ok: boolean; message: string | null }
// PanelState gains: lots: { lot: string; complaints: number; considerCapa: boolean }[];

// services/night-round-view.ts
export interface QueueContext { projectKey: string; accountId: string }
export async function getNightRound(ctx: QueueContext, deps: Deps): Promise<NightRoundState>;
/** payload {scanId, issueKeys: 1..50 keys} */
export async function reopenFindings(ctx: QueueContext, payload: unknown, deps: Deps):
  Promise<{ results: ReopenResult[]; state: NightRoundState }>;
/** payload {scanId, issueKey, reason: 1..300 characters after trim} */
export async function dismissFinding(ctx: QueueContext, payload: unknown, deps: Deps): Promise<NightRoundState>;
/** payload {scanId}; filename nightround-CORV-12.csv */
export async function exportFindings(ctx: QueueContext, payload: unknown, deps: Deps):
  Promise<{ filename: string; csv: string }>;
export async function getLots(ctx: QueueContext, deps: Deps): Promise<LotSummary[]>;
```

**Rules:**
- `getNightRound` reads the latest scan of `ctx.projectKey` and its findings. It runs `search.visible(keys)` as the user and keeps only the visible ones; `notVisible` counts the rest (Review Focus 2). It resolves `closedBy` and `actor` names with `issues.displayName`, once per distinct account. It orders with `orderFindings`. `scan.status` is `effectiveStatus`.
- `reopenFindings`, per key (Review Focus 5), through `mapLimit(4)`:
  - The finding must belong to the scan and be `open`, and the key must be visible to the user.
  - Read the transitions as the user, then `pickReopenTransition`. No target gives `{ok: false, message: 'No transition back to an open status.'}`.
  - Transition as the user. On an error, return the error text, cut to 120 characters.
  - Add the comment as the user (`reopenNote(scan.seq)`, internal, with `nightround-note`). A public reply is deleted at once.
  - Call `marks.clearSeed(key)`, then `queueTriage(key, 'reopened', deps, ctx.accountId)`, then `findings.setStatus(open → reopened, actor, at)`.
  - A comment failure after a successful move still marks `reopened`, and the result's message says the note is missing.
- `dismissFinding`:
  - Reviewers only (`isReviewer`; R8). Anyone else gets "Only complaint reviewers can dismiss a finding."
  - The reason is required.
  - Only `open` findings can be dismissed.
- `exportFindings` uses the same visibility filter as `getNightRound`.
- `getLots`:
  - reads `complaintsSince(today - 30 days)`, the latest scan's open findings, and `devices.lookup` for the lots seen;
  - then calls `summarizeLots(threshold = settings.lotThreshold)`.
- **Panel:**
  - **The lot index.** After the record insert and before the property write, `submitDetermination` calls `lotIndex.replace(issue.key, lotIndexRows(record, triage))`. An error is logged as `lot index not written` and does not fail the submit.
  - **The lot line.** `getPanelState` reads the lots only when the trusted triage names lots. The read runs in the same first `Promise.all` as the other reads, with the keys the panel already has. It builds `lots` with the threshold.
- **`commentFrom`:** `nightround` is true when the comment carries `nightround-note` and either an app account wrote it (Plan 3) or `NOTE_TEXT_RE.test(text.trim())` holds (Review Focus 4).

- [ ] **Step 1: Failing tests:**
  - **`note.test.ts`:**
    - `reopenNote(12)` is exact;
    - `NOTE_TEXT_RE` matches it and each text `safetyNetComment` can produce;
    - it does not match the note followed by any more text, or a customer sentence that contains the note.
  - **`jira-map.test.ts`:** a user-authored comment with the property and the exact note is `nightround: true`; with the property and other text it is `false`.
  - **`lots.test.ts`:**
    - lots and UDI lots are merged and deduped;
    - a record with no lots gives no rows;
    - `receivedAt` is the record's `dayZero`;
    - the CAPA flag is on at exactly the threshold;
    - a NOT_COMPLAINT row is not counted;
    - findings count only when `open`;
    - the sort order.
  - **`csv-export.test.ts`:**
    - the header row;
    - a summary `=HYPERLINK("x")` is escaped;
    - a quote with a comma and a newline is quoted;
    - an export with no findings is the header line only.
  - **`night-round-view.test.ts`:**
    - the visibility filter and `notVisible`;
    - a mixed reopen batch: one moved and commented; one with no transition; one where Jira throws on transition; one whose comment comes back public, which is deleted. Only the first and last become `reopened`, and only those get the seed mark cleared and triage queued;
    - dismiss by a non-reviewer, with an empty reason, and of an already reopened finding: each refused;
    - the export matches the view;
    - the lots summary.
  - **`panel.test.ts` additions:**
    - submit writes `complaint_index` rows for a COMPLAINT with lots;
    - a revision to NOT_COMPLAINT replaces them;
    - an index failure still returns the state and logs `lot index not written`;
    - the state carries `lots` for a triage with a `2406A` UDI.
- [ ] **Step 2: Run** them to see them fail.
- [ ] **Step 3: Implement**, in this order: `note.ts`, `jira-map.ts`, `lots.ts`, `csv-export.ts`, the `IssuePort` additions (the fake first; `ForgeIssues` in Task 7), `night-round-view.ts`, `panel.ts`.
- [ ] **Step 4: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): Night round results, reopen, dismiss, CSV and the lot index`.

---

### Task 5b: Harm mentions held for a person (R19), and Task 5's review notes

**Files:**
- Modify:
  - `packages/screening/src/merge.ts` and its test (`TriageResult.llmVerdict`);
  - `apps/forge/src/infra/sql.ts` (migrations v004 and v005 gain a `held` column; `parseResult`; `setStatus` moves a finding only out of `open`);
  - `apps/forge/src/ports.ts` (`FindingRow.held`, `ScanRow.held`, `ScanProgress.held`);
  - `apps/forge/src/domain/night-round.ts` (`findingFrom`, `orderFindings`), `apps/forge/src/services/night-round.ts` (the `held` counter);
  - `apps/forge/src/api-types.ts` (`FindingView.held`, `ScanView.held`), `apps/forge/src/services/night-round-view.ts`, `apps/forge/src/domain/csv-export.ts` (column `group`);
  - `apps/forge/src/domain/eval-detail.ts` (the real LLM verdict), `apps/forge/src/services/panel.ts` (Task 5 review notes 1–2);
  - `test/fakes.ts` and the matching tests.

**Interfaces:**

```ts
// packages/screening/src/merge.ts
export interface TriageResult { /* as before, plus: */
  /** The model's own assessment before any floor; null when the model was not used (rules-only). */
  llmVerdict: Verdict | null;
}
// domain/night-round.ts
/** Harm mentioned, and the harm floor lifted the model's 'unlikely' to 'possible' (spec §15, §19 item 1). */
export function isHeldForPerson(result: TriageResult): boolean;
// FindingRow, FindingView: held: boolean. ScanRow, ScanView, ScanProgress: held: number (a subset of candidates).
// CSV_COLUMNS gains 'group' after 'verdict': 'complaint' or 'harm-held'.
```

**Rules:**
- `mergeVerdicts` sets `llmVerdict` to `llm.assessment` on every hybrid result and to `null` on every rules-only result. Verdicts, scores and evidence do not change, so `RULES_VERSION` stays (its hash covers lexicon, match, rules and llm, not merge).
- `isHeldForPerson(r)` is `r.mode === 'hybrid' && r.harmSignal && r.llmVerdict === 'unlikely' && r.verdict === 'possible'`. A finding lifted for another reason (rules `likely`, unseen text, steering) stays in the main group.
- `findingFrom` sets `held`. `orderFindings` puts every non-held finding first, then the held ones, each part in the old order (harm first, score descending, position).
- The scan's `held` is counted like `candidates`: from the stored findings, so a rerun batch cannot double it. Progress payloads carry it.
- A cached hybrid result without `llmVerdict` (written before this task) is a cache miss; a rules-only one reads as `llmVerdict: null`.
- Migrations: no Plan 4 migration has run on any site yet, so v004 (`held INT NOT NULL DEFAULT 0`) and v005 (`held BOOLEAN NOT NULL DEFAULT FALSE`) are amended in place.
- `eval-detail.ts` reports `llmVerdict` from the result's own field (the real model verdict, not the merged one).
- **Task 5 review notes folded in:**
  - `findings.setStatus` changes a row only when it is still `open` (`... WHERE status = 'open'`) and reports whether it did. Reopen and dismiss use that answer, so two racing actions cannot both win.
  - The panel's lots read starts as soon as the issue and the triage mark are in. It does not wait for the decider's display name. A failure there is logged as `lot index not read` and gives `lots: []`. It counts only this project's rows, the same filter `getLots` uses.
  - `getLots` counts open findings only on requests the user can view.
  - The "scan of another project" tests protect both projects and assert the cross-project refusal by its message.
  - Add tests for dismissing a request the user cannot view, and for a panel whose triage is untrusted (no lots).

- [ ] **Step 1: Failing tests:**
  - `merge`: a hybrid result carries the model's verdict; a rules-only one has `null`; a harm-floored ticket has `verdict: 'possible'`, `llmVerdict: 'unlikely'`.
  - `isHeldForPerson`: true for exactly that case; false for a rules-`likely` lift without harm, for a rules-only result and for a model `possible`.
  - `orderFindings`: a held finding with score 90 sorts after a non-held one with score 25.
  - Scan service: a project with 1 complaint-like request and 1 harm-only request whose fake LLM answers `unlikely` ends with `candidates` 2, `held` 1, and the held finding last.
  - CSV: the `group` column.
  - SQL: a `parseResult` miss for an old hybrid row; `setStatus` only from `open`.
  - The Task 5 review notes above.
- [ ] **Step 2: Implement**, then run `npm run format && npm run check`. Commit `feat(forge): harm mentions held for a person, apart from the possible complaints`.

---

### Task 6: The wizard's services: demo project, demo load, devices, Remove demo data

**Files:**
- Create: `apps/forge/src/domain/demo-load.ts`, `apps/forge/src/services/wizard.ts`, `test/domain/demo-load.test.ts`, `test/services/wizard.test.ts`
- Modify: `apps/forge/src/ports.ts` (`DemoPort`, `MarksPort` and store additions), `apps/forge/src/api-types.ts` (`WizardState`), `apps/forge/src/infra/kvs.ts`, `apps/forge/src/infra/sql.ts`, `test/fakes.ts`

**Interfaces:**

```ts
// ports.ts
export interface DemoPort {               // every call as the user (spec §3.2)
  project(key: string): Promise<ProjectInfo | null>;
  createProject(input: { key: string; name: string; template: string; leadAccountId: string }): Promise<ProjectInfo>;
  /** DELETE /rest/api/3/project/{key}?enableUndo=true */
  deleteProject(key: string): Promise<void>;
  /** POST /rest/api/3/issue/bulk (at most 50); keys in input order; throws listing Jira's per-item errors. */
  bulkCreate(project: ProjectInfo, issueTypeId: string, items: { summary: string; description: string;
    seed: SeedProperty }[]): Promise<string[]>;
  comment(issueKey: string, text: string, internal: boolean): Promise<void>;
  transitions(issueKey: string): Promise<TransitionOption[]>;
  /** Sends resolution "Done" when Jira asks for one (the Plan 3 tryTransition pattern). */
  transition(issueKey: string, transitionId: string): Promise<void>;
  setDetermination(issueKey: string, value: DeterminationProperty): Promise<void>;
  /** Assets as the user (R15); throws with the step that failed. */
  installAssets(devices: DemoDevices): Promise<{ schemaId: string; productTypeId: string; lotTypeId: string }>;
}
// MarksPort gains:
//   demoSeed(seedId: string): Promise<string | null>;                       // KVS demo-seed:<seedId> = issue key
//   setDemoSeeds(entries: [seedId: string, issueKey: string][]): Promise<void>;
//   markSeeds(keys: string[]): Promise<void>;                              // kvs.batchSet, at most 25 keys a call
//   clearProject(projectKey: string): Promise<number>;                     // seed:, triage-hash:, demo-seed: of it
// SqlDeviceRegistry gains install(devices: DemoDevices): Promise<void>.
// ScanStore, FindingStore, LotIndexPort and DeterminationStore gain deleteProject(projectKey): Promise<number>
//   (project_key = ?, or issue_key LIKE '<KEY>-%' with the key checked against PROJECT_KEY_RE first).

// domain/demo-load.ts
export const DEMO_BATCH = 20;
export function demoBatches(total: number): number;                     // ceil(418 / 20) = 21
export function batchSlice(dataset: DemoTicket[], batch: number): DemoTicket[];
/** path 'reviewer', triageMode 'hybrid', dayZero = today - dayZeroDaysAgo, decidedAt = now - (dayZeroDaysAgo - 1) days. */
export function seededRecord(ticket: DemoTicket, issueKey: string, ctx: { id: string; decidedBy: string;
  now: Date }): DeterminationRecord;
/** A done-category transition, preferring one whose name does not match /cancel/i. */
export function pickDoneTransition(options: TransitionOption[]): TransitionOption | null;

// api-types.ts
export interface WizardState { demoProject: { key: 'CORV'; exists: boolean; protected: boolean };
  demo: { loaded: number; total: number; finishedAt: string | null; seeding: boolean };
  devices: { registry: 'assets' | 'sql' | null; reason: string | null };
  gate: GateState | null }

// services/wizard.ts (every call checks requireAdmin first)
export async function wizardState(deps: Deps): Promise<WizardState>;
export async function createDemoProject(ctx: { accountId: string }, deps: Deps): Promise<WizardState>;
export async function loadDemoBatch(ctx: { accountId: string }, payload: unknown, deps: Deps):
  Promise<{ batch: number; batches: number; created: number; skipped: number; retryAfter: number | null }>;
export async function finishDemoLoad(ctx: { accountId: string }, deps: Deps): Promise<WizardState>;
export async function setupDevices(ctx: { accountId: string }, deps: Deps): Promise<WizardState>;
export async function removeDemoData(ctx: { accountId: string }, deps: Deps): Promise<WizardState>;
```

**Rules:**
- **`createDemoProject`:**
  - If `CORV` already exists, it refuses with "A project with key CORV already exists. Pick it under Protected projects, or remove it first." Otherwise it creates the project.
  - It adds `CORV` to `protectedProjects` and sets `setup.demo = {projectKey: 'CORV', loaded: 0, total: 418, finishedAt: null}`.
- **`loadDemoBatch({batch})`:**
  - `batch` is validated against `demoBatches`. Set `seedingInProgress: true` and `seedingUntil = now + SEEDING_LEASE_MS`.
  - Drop the tickets whose `demoSeed(seedId)` exists (safe reload, spec §7).
  - `bulkCreate` the rest with `nightround-seed = {schemaVersion: 1, id: seedId, historical}`. Then `markSeeds(keys)` and `setDemoSeeds` (§18 item 9: before any event can reach triage).
  - Per ticket, through `mapLimit(5)`:
    - add the comments in order;
    - if closed, walk to Done: `pickDoneTransition`, else one non-done step and retry, at most 3 steps. A request that never reaches Done throws, naming its seed ID;
    - if `determined`: `seededRecord`, `determinations.insert`, `lotIndex.replace`, `setDetermination` as the user.
  - Update `setup.demo.loaded`.
  - A `RateLimitError` returns `retryAfter` and changes nothing else. The UI waits and calls the same batch again; seeds already made are skipped.
  - **Issue type:** the first non-subtask issue type of the project whose name is not "Developer escalation". The gate covers its workflow (Task 10 Step 3 checks). Record the choice in the proof.
- **`finishDemoLoad`:**
  - It requires every batch done (`loaded === total`).
  - It clears `seedingInProgress` and `seedingUntil`, sets `finishedAt`, and queues live triage (`'created'`) for the 6 open requests. Their keys come from `demoSeed(seedId)`.
- **`setupDevices`:**
  - Always write the 2 products and 6 lots to the SQL registry (as the app), so the Lots tab has product names even if Assets reads fail later.
  - Then try `demo.installAssets(CORVANE_DEVICES)`. On success, record `registry: 'assets'` and the IDs. On any error, record `registry: 'sql'` with the reason, cut to 300 characters.
  - The `deps.devices` adapter reads Assets first when `registry === 'assets'` and falls back to SQL.
- **`removeDemoData`** (R17):
  - If the `CORV` gate state is not `not-gated`, call `changeGate('CORV', 'remove')`; any error it reports stops the removal.
  - Then `deleteProject('CORV')` and the store and KVS deletes.
  - Remove `CORV` from `protectedProjects`, and set `setup.demo = null` and `setup.devices = null`. The Assets schema stays; the reply says so.

- [ ] **Step 1: Failing tests:**
  - **`demo-load.test.ts`:**
    - 21 batches;
    - the last batch has 18 requests;
    - `pickDoneTransition` prefers "Resolve" over "Cancel request";
    - `seededRecord` passes `DeterminationRecordSchema` and its hash is stable.
  - **`wizard.test.ts`**, with a `FakeDemo`:
    - a non-admin is refused on every call;
    - `createDemoProject` twice: the second is refused;
    - a full load of 21 batches ends with 418 seeds, 418 `seed:` marks, 2 records, 2 or more lot-index rows and 412 closed requests;
    - **mid-load abandon.** After batch 5, `seedingActive` is true. At `now + SEEDING_LEASE_MS + 1` it is false, and `queueTriage` accepts a job again (Review Focus 3);
    - a batch run twice creates nothing the second time;
    - a `RateLimitError` from `bulkCreate` returns `retryAfter` and leaves the seed marks unchanged;
    - `finishDemoLoad` before the last batch is refused. After it, 6 triage jobs are queued and seeding is off;
    - `setupDevices` with `installAssets` throwing records `registry: 'sql'` with the reason and writes 2 products and 6 lots;
    - `removeDemoData` removes the gate first. When `changeGate` reports errors, nothing is deleted.
- [ ] **Step 2: Run** them to see them fail.
- [ ] **Step 3: Implement**, in this order: `demo-load.ts`, the ports and fakes, the KVS and SQL additions, `wizard.ts`.
- [ ] **Step 4: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): the setup wizard's demo project, demo load, devices and removal`.

---

### Task 7: Forge adapters, handlers and the manifest

**Files:**
- Create:
  - `apps/forge/src/infra/search.ts`, `apps/forge/src/infra/realtime.ts`, `apps/forge/src/infra/demo.ts`, `apps/forge/src/infra/assets.ts`;
  - `apps/forge/src/handlers/queue-resolver.ts`;
  - tests `test/infra/search-map.test.ts`, `test/infra/assets-map.test.ts`, `test/handlers/queue-context.test.ts`.
- Modify:
  - `apps/forge/src/infra/deps.ts`, `apps/forge/src/infra/queue.ts` (`pushScan`), `apps/forge/src/infra/issues.ts` (user-identity calls), `apps/forge/src/infra/jira-map.ts` (search and changelog mapping);
  - `apps/forge/src/handlers/consumers.ts` (`scanConsumer`), `apps/forge/src/handlers/admin-resolver.ts` (wizard calls), `apps/forge/src/handlers/context.ts` (`queueContext`);
  - `apps/forge/src/index.ts`, `apps/forge/manifest.yml`, `apps/forge/package.json`;
  - `test/manifest.test.ts`.

**Manifest additions** (keep `test/manifest.test.ts` in step):

```yaml
modules:
  jiraServiceManagement:queuePage:
    - key: nightround-queue
      resource: queue
      resolver:
        function: queue-resolver-fn
      title: Night round
      icon: resource:queue;icon.svg
  consumer:
    - key: scan-consumer
      queue: scan-queue
      function: scan-consumer-fn
  function:
    - key: scan-consumer-fn
      handler: index.scanConsumer
      timeoutSeconds: 900
    - key: queue-resolver-fn
      handler: index.queueResolver
resources:
  - key: queue
    path: static/app/dist/queue
```

Add scopes only when a live call or `forge lint` asks for them:
- `manage:jira-project`, for project create and delete (R13);
- the Assets scopes Plan 2's probe used: `read:cmdb-schema:jira`, `write:cmdb-schema:jira`, `read:cmdb-type:jira`, `write:cmdb-type:jira`, `read:cmdb-attribute:jira`, `write:cmdb-attribute:jira`, `read:cmdb-object:jira`, `write:cmdb-object:jira`, `read:cmdb-icon:jira`;
- `read:servicedesk-request`, for the Assets workspace ID.

A scope change is a major version and needs `forge install --upgrade`. Record it.

**Adapters:**
- **`search.ts`:**
  - `closedIds`: `POST /rest/api/3/search/jql` as the app, with `{jql, fields: ['id'], maxResults: 500, nextPageToken}`, looping until `limit` IDs or no token.
  - `readBatch`: one `POST /rest/api/3/search/jql` with `jql: id in (…)`, fields `summary,description,comment,created,resolutiondate,status,issuetype,project`, properties `nightround-triage,nightround-determination,nightround-seed`, and `maxResults: 50`. Map each issue with `snapshotFrom`, its embedded comments through `commentFrom`. When `comment.total` is more than the comments returned, read that request with `ForgeIssues.read(key, 'app')` instead. Return the results in the order of `ids`.
  - `closer`: `GET /rest/api/3/issue/{key}/changelog` as the app, all pages. Return the `author.accountId` of the newest history with a `status` item whose new status is in the Done category. The category comes from `GET /rest/api/3/status/{id}`, one read per status ID, cached for the job. Else null.
  - `visible`: `POST /rest/api/3/search/jql` as the user with `key in (…)`, in chunks of 100.
- **`realtime.ts`:** `publishGlobal(REALTIME_CHANNEL, progress)` from `@forge/realtime`; it logs and ignores errors.
- **`demo.ts`:** the `DemoPort`, as the user, through `jiraAs('user')`.
  - Bulk create sends ADF with one paragraph per blank-line-separated block, plus `properties: [{key: 'nightround-seed', value}]`.
  - A comment with `internal` gets `sd.public.comment {internal: true}`.
  - `installAssets` follows the Plan 2 S5 calls: the S5 op in `docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md` and the S5 table in the results doc. They are:
    - workspace ID: `GET /rest/servicedeskapi/assets/workspace`;
    - schema create, icon list, type create, attribute create;
    - the reference type from an existing reference attribute of another schema, else the UDI-DI text fallback;
    - object create.
- **`assets.ts`:** the `DeviceRegistry` read as the user. It sends AQL `objectType = "Lot" AND Name IN (...)` and `objectType = "Product" AND "UDI-DI" IN (...)` by `POST /object/aql`. Any error falls back to the SQL registry, and the fallback is logged.
- **`scanConsumer`:**
  - parses `ScanJobSchema`, then calls `runScanJob`;
  - uses the Plan 3 `retryDecision` for errors: 429 waits for `Retry-After`; other errors retry up to 3 times;
  - after the last retry it sets the scan `partial` with the error.
- **`queueResolver`:**
  - Functions: `getNightRound`, `startScan`, `reopen`, `dismiss`, `exportCsv`, `getLots`.
  - Each goes through `respond()`.
  - The project key comes from the Forge context (`extension.project.key`), never from the payload (`queueContext` in `context.ts`).
- **`adminResolver`** adds `wizardState`, `createDemoProject`, `loadDemoBatch`, `finishDemoLoad`, `setupDevices` and `removeDemoData`. `getAdmin` returns the two new settings, and `saveSettings` accepts them.

- [ ] **Step 1: Read and install `@forge/realtime`.** Read its README and types in the npm tarball (`npm view @forge/realtime time --json`, then `npm pack` into the scratchpad). Pick the newest version published at least two weeks before 1 Dec, and install it exactly pinned in `apps/forge`. Run the lockfile `ci --dry-run`.
- [ ] **Step 2: Failing tests:**
  - **`search-map.test.ts`:**
    - a search page maps to `ScanIssue` with `resolved`;
    - a comment total above the returned count asks for a full read;
    - the changelog picks the newest move into Done;
    - JQL `id in` chunks are at most 50 for `readBatch` and 100 for `visible`.
  - **`assets-map.test.ts`:** AQL replies map to `DeviceInfo`; the reference-attribute body carries `additionalValue`.
  - **`queue-context.test.ts`:** the context's project key is used; a payload `projectKey` is ignored; a missing project gives "Open Night round from a service project's queues."
  - **`manifest.test.ts`:** the queue, consumer and resource names match `QUEUES.scan` and the resolver key.
- [ ] **Step 3: Implement** the adapters, handlers and manifest.
- [ ] **Step 4: Lint.** Run `FORGE_NODE=… bash apps/forge/scripts/proof.sh t7-lint forge lint`. Expected: no errors. A missing-scope warning means adding that scope (above).
- [ ] **Step 5: Run and commit.** Run `npm run format && npm run check`. Commit `feat(forge): Night round and wizard adapters, handlers and manifest`.

---

### Task 8: The "Night round" page (Custom UI)

**Files:**
- Create:
  - `apps/forge/static/app/queue/index.html`, `main.tsx`;
  - `apps/forge/static/app/src/queue/App.tsx`, `Start.tsx`, `Progress.tsx`, `Findings.tsx`, `Lots.tsx`, `queue-labels.ts`, `live.ts` (Realtime subscription and polling);
  - `apps/forge/static/app/public/queue-icon.svg` if a separate icon is needed;
  - tests `test/ui/queue-labels.test.ts`, `test/ui/live.test.ts`.
- Modify: `apps/forge/static/app/vite.config.ts` (`UIS` gains `queue`), `apps/forge/package.json` (`build:ui`), `scripts/bundle-size.mjs` gate (all three builds), `test/ui/a11y-source.test.ts`, `test/ui/design-source.test.ts`.

**What the page is** (spec §6.2):
1. **Initial state:**
   - one sentence on why this exists. It may name the Beta Bionics warning letter as the public example of complaints closed as support questions; keep it factual and short;
   - the window picker (30, 90, 365 days; default from settings);
   - **Start night round**;
   - the caps line ("2 of 3 night rounds left today. LLM: 41 of 300 calls used.");
   - the decision-support sentence.
2. **While running:**
   - the progress line in spec words: "Reviewed 180 / 412 closed requests · 2 already evaluated · 5 possible missed complaints · 1 harm mention held";
   - the signature visual: the 412→7 sweep. Each reviewed request is one small mark in scan order. Marks at positions that became possible complaints stay highlighted, marks of held harm mentions take a second, quieter highlight, and the rest settle into a quiet tone. Positions come from `finding.position`, counts from `ScanView`; nothing is invented;
   - a finding card appears as soon as the refetch returns it.
3. **Results:**
   - cards in `orderFindings` order: key (a link to the request), title, close date, who closed it, the quote with its source, the harm badge, the categories and lots;
   - the held findings (R19) in their own group below, headed along the lines of "Harm mentioned — the model judged it unrelated to the device — needs a person to confirm" (final words from `design:ux-copy`), with the same card, reopen and dismiss;
   - multi-select **Reopen for determination**, with a confirm step that names the count. Per-key results are shown in place;
   - **Dismiss**, with a required reason, for reviewers only. Others see why the button is missing;
   - **Export CSV**: a Blob and `<a download>`, the user's gesture; fallback text area;
   - the status of each finding (open, reopened by X on D, dismissed by X: reason);
   - a "partial" scan says so, with the error, and offers a new start.
4. **Lots tab:** a table of lot, product, complaints in 30 days, open findings and the "Consider CAPA" flag, sorted as `summarizeLots`. The threshold is shown in words.
5. **Not protected:** "Nightround is not active for this project. A Jira admin can turn it on in Apps → Nightround setup."

**`live.ts`:** `subscribeGlobal('nightround-scan', cb)` from `@forge/bridge`. It ignores events for other scan IDs and refetches `getNightRound`, throttled to at most one refetch a second. It falls back to polling every 5 s when no event has arrived for 5 s while the scan runs. It unsubscribes on unmount and logs the first event's arrival time for Task 10.

- [ ] **Step 1: Invoke `premium-product-ui`** and read the project's design notes (README, spec §1, §6.2, Plan 3's panel and admin page, `t14-design-critique`). Write the page's metaphor line and its one signature interaction (the sweep) in the task report before code.
- [ ] **Step 2: Invoke `dataviz`** for the progress, the sweep marks, the results list and the Lots table: one colour role per meaning (finding, reviewed, evaluated), ADS tokens only, readable in both themes, no chart where a number or table says it better.
- [ ] **Step 3: Invoke `design-motion-principles`** for the sweep and the progress only. Use `transform` and `opacity` only, ≤ 300 ms per change, `prefers-reduced-motion` honoured (no motion, instant state), and no motion on load for a finished scan.
- [ ] **Step 4: Invoke `design:ux-copy`.** Put every string in `queue-labels.ts`; tests pin the progress sentence, the caps line, the empty, partial and not-protected states, and the decision-support sentence.
- [ ] **Step 5: Failing UI tests:**
  - **`queue-labels.test.ts`:**
    - the progress line for 0 / null total ("Finding closed requests…"), 1 versus many;
    - the caps line;
    - the reopen confirm text for 1 and 3 requests.
  - **`live.test.ts`**, with fake bridge and timers:
    - an event for another scan is ignored;
    - three events inside one second cause one refetch;
    - polling starts after 5 s of silence and stops when the scan is done;
    - unmount unsubscribes.
- [ ] **Step 6: Implement** the page. Add the build to `vite.config.ts` and `build:ui`. Keep the bundle ≤ 200 KB gzip with the Plan 3 measures: the compiled primitives, the no-op feature-gate alias and no `SectionMessage`.
- [ ] **Step 7: Invoke `design:accessibility-review`** on the code:
  - keyboard order and focus after Reopen;
  - live-region announcements for progress, at most one per 10 % of progress, and for each finding count change;
  - checkbox labels that name the request;
  - contrast of the sweep tones in both themes (as `test/ui/meter-contrast.test.ts` does);
  - target sizes.

  Fix every failure.
- [ ] **Step 8: Run and commit.** Run `npm run format && npm run check` and `node apps/forge/scripts/bundle-size.mjs apps/forge/static/app/dist/queue`, saving the size to `t8-bundle`. Commit `feat(forge): the Night round page`.

---

### Task 9: The wizard on the admin page, and the panel's lot line

**Files:**
- Create: `apps/forge/static/app/src/admin/Wizard.tsx`, `apps/forge/static/app/src/admin/wizard-labels.ts`, `test/ui/wizard-labels.test.ts`
- Modify: `apps/forge/static/app/src/admin/App.tsx`, `Settings.tsx` (window and threshold fields), `apps/forge/static/app/src/panel/Suggestion.tsx` (the lot line), `apps/forge/static/app/src/shared/labels.ts`, `test/ui/labels.test.ts`

**The wizard** (spec §6.3 steps 1–4; step 5 is Plan 5). It sits above the Plan 3 cards, as four steps. Each shows its true state from `wizardState` and `getAdmin`:
1. **Project.** "Create Corvane Support (CORV)" or "Use an existing project" (which points to Protected projects).
2. **Demo data.**
   - **Load demo data** runs batches 0–20 one after another, with a determinate progress bar ("Loaded 140 of 418 requests").
   - It honours `retryAfter`; on an error it stops and offers **Resume**, which reruns from the failed batch.
   - It calls `finishDemoLoad` at the end.
   - It warns before leaving the page while loading (`beforeunload`).
3. **Devices.** **Set up devices**, with the result line: "Jira Assets: schema Nightround Devices" or "Stored in Nightround (Assets unavailable: <reason>)".
4. **Gate.** The Plan 3 Gate card for `CORV`, with the note that the gate goes on after the data (spec §7 "Required order").

**Remove demo data** sits at the bottom, with a confirm dialog that says what goes to the trash and what is deleted for good.

**The panel's lot line:**
- Under the device line: "Lot 2406A: 3 complaints in 30 days · Consider CAPA". It links to the Night round page's Lots tab with `router.navigate` to `/jira/servicedesk/projects/<key>/queues/apps/<appId>/<envId>`, using the Forge context's app and environment IDs.
- If the route cannot be built from the context, the line is plain text.

- [ ] **Step 1: Invoke `premium-product-ui`, then `design:ux-copy`.** Write the strings in `wizard-labels.ts` and the panel lot line in `labels.ts`.
- [ ] **Step 2: Failing UI tests:**
  - **`wizard-labels.test.ts`:**
    - each step's state line for not started, running, done and failed;
    - the load progress text;
    - the removal confirm text names the project and says the project goes to the trash.
  - **`labels.test.ts`:** the lot line for 1 complaint and for 3 with the flag.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Invoke `design:accessibility-review`** on the wizard and the lot line, and fix every failure.
- [ ] **Step 5: Run and commit.** Run `npm run format && npm run check` and save the bundle sizes for admin and panel to `t9-bundle`. Commit `feat(forge): the setup wizard and the panel's lot line`.

---

### Task 10: Deploy and check it live on the dev site

All steps leave masked proof under `2026-12-01-nightround-plan-4-evidence/`. Browser steps use Claude in Chrome, where the user is signed in. If its tools do not connect, ask the user to sign the extension in.

- [ ] **Step 1: Deploy.** Run `proof.sh t10-deploy forge deploy -e development --non-interactive`. If the scopes changed, follow with `proof.sh t10-install forge install --upgrade -e development --non-interactive --site <demo-site> --product jira`. Record the new major version.
- [ ] **Step 2: Wizard steps 1–3.**
  - Create `CORV` from the wizard (proof: `t10-project`, the masked REST read `GET /rest/api/3/project/CORV` with its template and style).
  - Load the demo data. Time each batch from the page (proof: `t10-demo-load`, per-batch ms, total, created and skipped counts).
  - Set up devices (proof: `t10-devices`, which registry and why).
  - Check the counts with JQL as the user: `project = CORV AND statusCategory = Done` → 412; open → 6.
  - Check that the 6 open requests were triaged live within 2 minutes (`forge logs`, `t10-logs`) and that no historical request was triaged.
- [ ] **Step 3: Wizard step 4, the gate.** Read the gate status, attach it, and run the block check on each gated workflow (proof: `t10-gate`, `t10-block-check`). The demo requests' issue type must be on a gated workflow; if it is not, stop and record it.
- [ ] **Step 4: The 10-second moment.**
  - Open Queues → Night round in `CORV`, with a 90-day window, and press Start.
  - Record:
    - the first Realtime event's arrival (page log);
    - the final counts: total, reviewed, already evaluated, findings;
    - `llm_calls`;
    - the duration from `started_at` to `finished_at`;
    - each finding's key, seed ID (mapped through the KVS `demo-seed` marks), verdict, harm and quote.
  - Proof: `t10-night-round` and screenshots (not committed if they show the hostname; transcribe them instead).
  - **Expected:** reviewed 412, already evaluated 2, findings 11: 7 possible complaints, every one a `hidden-complaint`, with a quote, harm first; then 4 held harm mentions, every one a harm trap (R19). Duration ≤ 120 s, LLM calls ≤ 30.
- [ ] **Step 5: Second run.** Start one more scan (the second of today). Expected: the same 7 plus 4 held, 0 LLM calls (cache), and a duration recorded. The caps line says 1 of 3 left.
- [ ] **Step 6: If the counts are not 7 and 4.** Record the real number and the role of each extra or missing request, with the rules' verdict and the merged verdict. Then:
  - **A trap that the LLM flags because its text really alleges a deficiency** is a demo-writing error: reword that trap once, record the before and after in the proof, reload, and rerun.
  - **Any other difference** (a hidden complaint missed by the LLM, a harm trap the model calls a complaint) is reported to the user with the numbers before anything changes. The README never presents the demo count as an accuracy figure.
- [ ] **Step 7: Handling.**
  - Reopen 2 findings in one action. Each moves to an open status with the internal note as the user, gets triaged live (from the R4 cache: 0 new calls) and shows the panel.
  - Dismiss 1 as a reviewer, with a reason.
  - Export CSV and check that the file downloads. If the download is blocked, use the fallback and record it.
  - Open the Lots tab.
  - Record the main demo request's determination as COMPLAINT through the panel. Lot `2406A` then shows 3 complaints and "Consider CAPA" on the Lots tab and on the panel line.
  - Proof: `t10-handling`, the CSV (masked, committed) and `t10-lots`.
- [ ] **Step 8: Performance.**
  - The Night round page: 5 warm reloads, median ≤ 1,800 ms (`t10-queue-perf`).
  - The panel again, with the lot line: 5 warm reloads on the main demo request (`t10-panel-perf`). If the median passes 1,800 ms, apply R16's fallback (the lot line moves to a second call after first paint), deploy and measure again.
- [ ] **Step 9: dev2 again** (R18):
  - Run Measure dev2 from the admin page and read the report's detail for each false alarm (`t10-measure-dev2`).
  - Write the cause of each false alarm in `t10-dev2-analysis` (`save-proof.sh`), grouping them by cause: the harm floor; the LLM reading a third-party product's fault as the device's; the LLM reading a self-described use error as a usability allegation; anything else seen.
  - Decide on a fix only if one rule about a kind of text covers a whole group without naming a case. Any fix bumps `RULES_VERSION`, then measures dev, dev2 and blind live (blind aggregates only) and records all three before and after. With no fix, the analysis is the deliverable.
- [ ] **Step 10: Commit the proof.** Commit `docs(plan-4): live proof on the dev site` with the evidence files staged by path.

---

### Task 11: Design critique on live screenshots, both themes

- [ ] **Step 1: Screenshots.** Take screenshots of the Night round page: initial, running (mid-sweep), results, after reopen and dismiss, Lots tab, not protected. Also take the wizard (each step) and the panel with the lot line, at the widths Plan 3 used and in the light theme.
- [ ] **Step 2: The dark theme.** Ask the user to switch their Jira theme to Dark for 5 minutes (Plan 3 could not). Take the same set again. If the user declines, record that and check the ADS token pairs as Plan 3 did.
- [ ] **Step 3: Invoke `design:design-critique`** on the screenshots, with `premium-product-ui`'s three-lens review. Fix what the critique finds that is a defect: hierarchy, honesty of a state, a contrast or size miss, copy that misleads. Record each finding and its fate in `t11-design-critique`.
- [ ] **Step 4: Invoke `design:accessibility-review`** on the live pages: a keyboard-only pass of start, select, reopen, dismiss and export, and a screen-reader text check of the live region (`t11-a11y`).
- [ ] **Step 5: Redeploy and commit.** Redeploy if anything changed, rerun Task 10 Step 8's page measurement if the page changed, and commit.

---

### Task 12: Docs, final review and the PR

- [ ] **Step 1: The spec.** Add §19 "Amendments from Plan 4" for R1–R18 as built, the scan table's extra columns (`seq`, `issue_ids`, `cursor_pos`, `capped`, `evaluated`), `finding`'s extra columns (`position`, `categories`, `lots`, `mode`, `resolved_at`, `closed_by`), `scan_usage` in place of `llm_usage.scans`, and the note rule. Update §4.2's table rows in place where a name changed.
- [ ] **Step 2: The README.**
  - The status table gets Plan 4's rows, with dates and the commands that reproduce each figure.
  - Add the live Night round numbers (reviewed, findings, duration, LLM calls), stated as demo-data results, not accuracy.
  - Add the dev2 analysis in one paragraph.
  - Add the page and panel load times.
- [ ] **Step 3: The handoff.** Write `docs/superpowers/plans/2026-12-01-nightround-plan-4-handoff.md` in the Plan 3 handoff's shape: done-means table, rulings held or changed, deviations, final review, moved to Plan 5, open items for the user, how to run it again. Also write the evidence README.
- [ ] **Step 4: Final review.** A fresh reviewer (subagent) reads the whole branch against this plan and the spec. Fix Critical and Important findings test first, then redeploy and recheck what they touch. Record the rest.
- [ ] **Step 5: Mask check, push and PR.**
  - Run `bash apps/forge/scripts/mask.sh` over every new evidence file once more, and `git grep` the branch for `atlassian.net` and the account ID pattern, expecting no hits.
  - Push `plan-4-night-round`.
  - Open the PR against `main` with the summary, the live numbers, the open items and the Claude Code line. Bind it with the ccd_pr tools.
  - Do not merge.
