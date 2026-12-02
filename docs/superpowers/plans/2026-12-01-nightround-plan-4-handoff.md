# Nightround Plan 4 handoff: the Night round, the setup wizard and the Corvane demo

Written 2 Dec 2026 (UTC) at the end of [Plan 4](2026-12-01-nightround-plan-4-night-round.md), branch `plan-4-night-round`. Plan 5 starts from this file. All proof is in [the evidence folder](2026-12-01-nightround-plan-4-evidence/README.md); site hostnames, account IDs, cloud IDs, emails and web trigger URLs are masked there, and the demo site is `<demo-site>`. The Jira user who ran the live steps is "the demo user".

## Summary

1. `apps/forge` gained the Night round: a scan consumer on `scan-queue`, the "Night round" queue page, progress over Forge Realtime with polling as fallback, bulk reopen, dismiss with a reason, the Lots tab and CSV export.
2. It also gained the setup wizard on the admin page (create `CORV`, load the demo data, set up devices, attach the gate, Remove demo data), the panel's lot line, and the Corvane demo data: 418 requests, 412 of them closed.
3. It is deployed to the development environment of `<demo-site>` as version 3.5.0. Version 3.0.0 was a major version, for the new scopes, and the install was upgraded.
4. Every flow ran live on 2 Dec. Night round #1 reviewed 412 closed requests and showed 7 possible missed complaints, all 7 hidden complaints of the demo, plus 4 harm mentions held for a person, the 4 harm traps. It took 46.5 s and 19 LLM calls. These are demo results on data written for the demo, not a measure of accuracy.
5. The panel's load time passes its budget (median 1,555 ms against 1,800 ms). The Night round page's does not: it sits at the 1,800 ms line, and it is an open item.
6. dev2 was measured again live: recall 100%, false alarm rate 31.3%. Each false alarm has a cause on record; none led to a fix.
7. 1,496 tests pass, `npm run check` passes, and each Custom UI build stays under its 200 KB gzip budget.
8. The final whole-branch review found no Critical and 2 Important issues; both are fixed, as is one promoted Minor (see "Final review").

## Done means, item by item

| Item from the plan | Result | Evidence |
|---|---|---|
| The plan is committed | PASS: `378eab4` | [the plan](2026-12-01-nightround-plan-4-night-round.md) |
| Deployed to the dev site | PASS: 3.0.0 with the new scopes (major), `install --upgrade`; now 3.5.0 | `t10-deploy`, `t10-install`, `t11-deploy` |
| The wizard creates `CORV` and protects it | PASS: "Corvane Support (CORV) is ready, and Nightround protects it." | `t10-project` |
| The demo data loads: 412 closed, 6 open | PASS on the second load: 418 created in 21 batches, 412 Done with a resolution, all of type Support. The first attempt and the first load found one defect each, fixed test first (see deviations) | `t10-demo-load` |
| One demo batch < 25 s | PASS on the second load: 16.9 to 19.6 s per batch. On the first load the log interval before batch 21 was 25.9 s | `t10-demo-load` |
| The 6 open requests are triaged live, no closed one | PASS: all 6 within about 7 s of the load's end | `t10-logs` |
| Devices | PASS: Jira Assets, schema "Nightround Devices", Lot's Product as a reference attribute | `t10-devices` |
| The gate on `CORV` | PASS: both editable workflows gated; the block check held on 8 of 8 and 2 of 2 Done transitions; the system workflow `jira` is left to the safety net | `t10-gate`, `t10-block-check` |
| The 10-second moment | PASS: reviewed 412, already evaluated 2, 7 possible missed complaints (every one a hidden complaint, each with a quote, harm first) plus 4 harm mentions held for a person (every one a harm trap) | `t10-night-round` |
| A full scan ≤ 120 s, cold cache | PASS: 46.5 s | `t10-night-round` |
| LLM calls ≤ 30 for one scan, cold cache | PASS: 19 | `t10-night-round` |
| First Realtime event ≤ 10 s | NOT MEASURED: the page logs it inside the cross-origin Forge iframe, which the browser tool cannot read. Bounded from outside: round #2 finished 12.8 s after it started | `t10-second-run` |
| A second run from the cache | PASS: the same 11 findings, 12.8 s, 0 LLM calls; the caps line read "1 of 3 night rounds left today" | `t10-second-run` |
| Bulk reopen | PASS: 2 requests reopened in one action, each with the internal note, re-triaged from the cache with 0 new calls | `t10-handling` |
| Dismiss with a reason | PASS: one held harm mention dismissed by a reviewer; an empty reason is refused | `t10-handling`, `t11-a11y` |
| The Lots tab and Consider CAPA | PASS: after the main demo determination (CORV-418, COMPLAINT), lot 2406A shows 3 complaints in 30 days and "Consider CAPA" on the Lots tab and on the panel line | `t10-lots`, `t10-handling` |
| CSV export | PASS: `nightround-CORV-2.csv`, a header and 11 rows, the same 11 as the page; the fallback link and text showed too | `t10-csv` |
| The panel's load, with the lot line, ≤ 1,800 ms | PASS: median 1,555 ms over 5 warm reloads (max 1,809 ms); R16's fallback not needed | `t10-panel-perf` |
| The Night round page's load ≤ 1,800 ms | NOT PASSED. Series B median 1,617 ms; all 8 calm loads on 3.3.0, median 1,877 ms; on 3.4.0, warm median 2,015 ms. Recorded as at the budget line, open; the budget was not moved | `t10-queue-perf` |
| Each Custom UI build ≤ 200 KB gzip | PASS: queue 153.3 KB, admin 151.1 KB, panel 150.3 KB | `t8-bundle`, `t9-bundle` |
| The dev2 investigation (R18) | DONE: run a5611149, recall 100%, false alarm rate 31.3%; causes below; no fix | `t1-dev2-rules`, `t10-measure-dev2`, `t10-dev2-analysis` |
| Design critique on live screenshots, both themes | DONE: two fixes (`c466b78`, deployed as 3.4.0); the dark theme seen live with no defect | `t11-design-critique` |
| Keyboard pass and live region | PASS: start, select, reopen, dismiss, tabs and export by keyboard; the live region by source and tests | `t11-a11y` |
| `npm run check` passes | PASS: 89 test files, 1,496 tests, both dev-set gates (after the final-review fixes) | `t12-tests` |
| The PR is open | Not yet: Task 12 step 5 opens it after the final review | |

## Live Night round numbers (demo data)

| Round | Window | Reviewed | Already evaluated | Possible missed complaints | Held for a person | Duration | LLM calls |
|---|---|---|---|---|---|---|---|
| #1 | 90 days | 412 | 2 | 7 | 4 | 46.5 s | 19 |
| #2 | 90 days | 412 | 2 | 7 | 4 | 12.8 s | 0 |
| #3 | 365 days | 409 | 2 | 4 | 4 | under 10 s | 0 |

Round #3 ran after 3 requests had been reopened, so 409 were still closed. After it, the page showed the daily cap of 3 rounds and disabled Start. These are demo results on data written to hold 7 hidden complaints and 4 harm traps; they say the path works end to end, not that Nightround is accurate.

## dev2 false alarms

dev2 has 16 non-complaints; the live run on 2 Dec flagged 5 (31.3%), the same rate as on 30 Nov.

- **The harm floor, 2 (E08, E25).** The model judged the injury unrelated to the device, and the floor kept each ticket for a person. This is by design (R19); in a night round these are the held group.
- **A third-party product's fault read as the device's, 1 (E31).**
- **A self-described use error read as a usability allegation, 1 (E30).**
- **A how-to question read as a doubt about reliability, 1 (E12).** On 30 Nov E14 was flagged instead of E12; both sit at the boundary and move between runs.

No fix was made. The last three are one case each, and a rule fitted to single cases is the tuning R19 forbids. A rule about a kind of text might cover them, but it needs a live re-measure of dev, dev2 and blind (about 90 LLM calls) and risks recall. `RULES_VERSION` is unchanged.

## Rulings R1–R19

- R1, the request list: held, with one change. The list holds request keys, not numeric IDs, because rows, records and findings are keyed by key; the batch read's `id in (…)` accepts keys. A key Jira refuses with 400 is dropped and logged.
- R2, a long job and its hand-off: held (600 s of 900 s, then the next part).
- R3, already evaluated: held. Live: 2 of 412 were already evaluated, the 2 seeded complaints.
- R4, the cache: held. Live: round #2 and both reopened requests made 0 LLM calls.
- R5, no triage properties on closed requests: held.
- R6, what a finding stores: held. `closed_by` is the account that last moved the request into a Done-category status.
- R7, Realtime with polling: held. The payload also carries `seq` and the status, still no ticket text. The first event's time was not measured (open items).
- R8, who may do what: held.
- R9, reopen: held. Live: both notes came back internal; no note had to be deleted.
- R10, CSV: held. The download worked live, so the text fallback was not needed; the page offers it anyway.
- R11, the lot index: held. Rows are deduplicated by lot and inserted with `INSERT IGNORE` after the delete, so a retry heals.
- R12, settings and setup: held. The demo loader also keeps `demo-done:<seedId>` and `demo-batch-pending:<batch>` marks.
- R13, the demo project: held. `manage:jira-project` came with the Assets scopes and `read:servicedesk-request` in one major version (3.0.0). Live, the template made a company-managed project.
- R14, the demo data's shape: held. Live: 7 and 4, as written; Task 10 step 6 was not needed. Two loader changes came from the live run (deviations, Task 10).
- R15, Assets and the SQL registry: held. Live it took the Assets path.
- R16, the panel's lot line: held for the read and the load time. Changed for the link: it opens the Night round page, not its Lots tab, because the queue page has no route to a tab.
- R17, Remove demo data: held, and it refuses to remove a `CORV` that Nightround did not create. Live it ran once, on the user's word.
- R18, the dev2 investigation: held; no fix (above).
- R19, harm mentions held for a person: held. Decided by the user on 1 Dec; live it showed the 4 harm traps as their own group.

## Deviations from the plan

Each was recorded as a ruling in the plan's ledger when it was made.

- **Before Task 1.** A port added to `Deps` before its Forge adapter existed was wired to a stub that throws "not wired", and Task 7 replaced every one, with a test that none remains. Task 2 implemented `pushScan` and the `scan_usage` methods, and Task 5 the user-identity issue methods, so the type check stayed green.
- **Task 2.** The manifest test skipped the scan queue until Task 7 added the consumer. `saveSetup` came with the wizard in Task 6.
- **Task 3.** It ran in parallel in its own worktree and was merged before Task 6. Its implementer found that the 4 harm traps can never be cleared under the harm floor. The controller first ruled to swap them for clearable traps; the user decided to keep them and show them apart (R19), which added Task 5b and amended spec §1, §6.2, §7 and §19.
- **Task 4.** The daily cap is checked per call, through a wrapper, rather than once per batch. The review fixes: one LLM client per job, shared by the requests that run side by side, and spend recorded even when a batch fails.
- **Task 5b.** Added for R19: `llmVerdict` on the merged result, `held` on findings and scans, the held group last, and the CSV `group` column. `v004` and `v005` were amended in place, since no Plan 4 migration had run anywhere.
- **Task 6.** The review found that a 429 in the middle of a batch could leave half-filled requests that a retry skipped, and that removal could delete a `CORV` Nightround did not create. The fixes: a resumable, idempotent fill with `demo-done` and `demo-batch-pending` marks, and a refusal to remove a foreign `CORV`. Batches are numbered 1 to 21, not 0 to 20.
- **Task 7.** Four search changes were accepted in review: the list holds keys, the batch read pages, a request that may hold a note is read in full, and a key refused with 400 is dropped. The controller added the scopes in one commit (`4d865ca`) before reading the manifest test's result, which left it red for one commit (`2e9e764` fixed it). A hardening pass (Task 7b) followed before the live run.
- **Tasks 8 and 9.** Both were cut off on 1 Dec when credits ran out. A new controller committed Task 8's finished work as it was (`22a7e75`), after `npm run check` passed, and Task 9's work as a WIP commit (`1e760d4`) that a fresh implementer finished. Task 8's review added the CAPA threshold in words and removed an all-clear after a failed round. Task 9's review made the wizard re-read its state after a settings save and keep device setup and demo load from running together.
- **Tasks 9 and 11.** The `design:ux-copy`, `design:accessibility-review` and `design:design-critique` skills are not installed on the account that ran these tasks. Their intent was applied by hand, with `premium-product-ui`'s three lenses for the critique.
- **Task 10.**
  - The first attempt to load the demo stopped at batch 1: Forge KVS `batchGet` lists missing keys as failures (`NOT_FOUND`), and the fake did not. Fixed test first (`adc1280`, 3.1.0).
  - The first full load closed 412 requests with no resolution, so the scan's JQL found none, and every request got the type "New Feature". The loader now sends a resolution whenever a Done transition's screen offers one and prefers the Support type (`1beba1c`, `4333829`, 3.2.0 and 3.3.0).
  - The data was reloaded through the real path rather than repaired: Remove demo data, then a new `CORV`. The old project held its key in the Jira trash, so, on the user's word, it was deleted from the trash first.
  - Seed IDs in `t10-night-round` were read as the user from each request's `nightround-seed` property, not from the KVS marks.
  - The first Realtime event's time was not measured (above).
  - An operator slip sent typed text to Jira's keyboard shortcuts on CORV-418; the assignee ended unchanged and watching was restored over REST. No Nightround data was touched (`t10-handling`).
  - The Night round page was first ruled a pass on series B. After the Task 11 change it was measured again on 3.4.0 and recorded as not passed.
- **Task 11.** Two fixes (`c466b78`, 3.4.0): the page left its title to Jira's header, and the not-active state became a notice. The user's Jira theme was switched to Dark for the pass and back to Light. Screenshots stay out of the repository, because they show the demo user's name; the proof is transcribed. Round #3 was started from the keyboard, which also ran the 365-day window and the third round of the day live.
- **Task 12.** The page's opening sentence about the FDA's January 2026 warning letter was checked against the letter (`t12-copy-check`); no change.

## Final review

A fresh reviewer (most capable model) read the whole branch (`67dca85..fa55ee7`, 43 commits) against the plan and the spec. Verdict: ready with fixes. No Critical, 2 Important, 12 Minor.

Fixed test first, in one fix round, then re-reviewed (all addressed) and redeployed as 3.5.0 and checked live with one reopen (`t12-deploy`):

- **I1, bulk reopen against the 25 s resolver limit.** Each request costs about nine calls in a row, so 50 at once could pass the limit, and a retry after a cut-off could move a request twice and post a second note. The page now sends the selection in chunks of 10, one after another, and merges the results; a failed chunk fails only its own requests. A request already out of Done is marked reopened with no transition and no note. Commit `04e8c75`.
- **I2, the demo load paused every protected project.** The seeding flag switched off live triage and the safety net in all protected projects for the length of a load. It now pauses only the demo project, through one helper used at all three places. Commit `d576549`.
- **M2, promoted: no false all-clear.** When a round's findings are all on requests the user cannot view, the title said "No possible missed complaints". It now says "No findings you can view". Commit `3a54c11`.

Recorded, not fixed (all Minor):

- M1: the setup record parked for this review stays Minor. Each writer re-reads it right before writing, and both possible overwrites heal on a rerun.
- M3: a request the batch read drops still counts as reviewed. The fix needs a new scan column, so it moves to Plan 5. The search logs the keys it drops.
- M4: a failed lot-index write is only logged, so the Lots tab can under-count until the next determination.
- M5: dismissed findings return in the next round, and the earlier dismissal is not shown there (see open items).
- M6: a Night round can spend the whole shared daily LLM cap.
- M7: a stale round lets a second one start while the first may resume.
- M8: seeded determinations name the loading admin and are backdated. This is demo data only.
- M9: a late batch can re-arm the seeding lease after the load finished. Since I2, this touches only the demo project.
- M10: Remove demo data does all its work in one resolver call.
- M11: the batch-order error message can show a fraction.
- M12: earlier parked minors were judged again; all are still Minor.
- Two from the re-review:
  - when the last reopen chunk fails, the cards of that chunk can show a stale status until a reload;
  - a failed chunk shows the raw error text.

The full review is kept with the plan's working notes, which are not committed.

## Moved to Plan 5

- The Rovo agent, its actions, the MCP tools, the skills, the Automation actions and wizard step 5 (MCP), as the plan's scope said. The Health tab stays with Plan 6.
- Whether a dismissal carries forward to the next round (open items).
- The queue page's hint for a user who is not an agent (open items).

## Open items for the user

- **The Night round page's load time.** It sits at the 1,800 ms line: 1,617 ms in one series, 2,015 ms in another. On calm loads 608 to 1,061 ms passes before the page's first call, and the call through Atlassian's gateway takes 817 to 1,694 ms. The candidate fix is a lighter first `getNightRound`, in R16's way: what first paint does not need moves to a second call. It touches the resolver contract, so it was not made in Plan 4.
- **A user who is not an agent sees "validation failed".** On a project where the user is not an agent, Jira's own context-token call answers 400 before the app makes any call, and the page shows "Nightround did not load" with Jira's text. The app cannot tell this failure from others, so a copy hint ("Queue apps need the agent role in this project") is left for Plan 5.
- **The first Realtime event's time is not measured.** The page logs it with `console.info` inside the Forge iframe, which the browser tool cannot read. A person with DevTools can read it during a rehearsal. It is bounded by the 12.8 s round.
- **Dismissed findings come back in the next round.** Findings belong to one round, so round #3 showed CORV-132 and CORV-82 as open again, although both had been dismissed with reasons in round #2. Carrying a dismissal forward while the request's text is unchanged is a Plan 5 decision.
- **dev2's false alarm rate is 31.3%.** Two of the 5 are the harm floor, by design; three are one case each and were not fixed (above).
- **The window radios reset to 90 days after a 365-day round,** and stay enabled when no rounds are left. The round card states its own window and Start says why it is disabled. Minor.
- **The demo is no longer fresh.** On the dev site, CORV-370, CORV-199 and CORV-151 are reopened, CORV-418 has a COMPLAINT determination, and three rounds ran on 2 Dec. For a clean 10-second moment, run Remove demo data, delete `CORV` from the Jira trash, and load the demo again. Deleting from the trash is permanent and needs your word.
- **A held key in the Jira trash gets a generic error.** Creating `CORV` while the old project is in the trash shows "Something went wrong"; the wizard should say that the key is held by a project in the trash.
- **Smaller items, deferred:** the panel's lot line cannot open the Lots tab directly; the Lots tab's intro, caption and column heading say "30 days" in fixed text while the threshold line reads the window; the Lots tab loads once and goes stale.
- **Forge CLI.** It still offers 16.0.0; the work used 15.1.0.
- **Carried from Plan 3, not touched in Plan 4:** the probe's validator on NRPA, NRPB and NRPC; the unused `@atlaskit/section-message` devDependency; the rules gap on "the pump alarm sounds for no reason".

## How to run it again

From the repository root, with Node 24:

```bash
npm ci
npm run check                                  # lint, build (packages and the three UI builds), tests, dev-set gates
node apps/forge/scripts/bundle-size.mjs apps/forge/static/app/dist/queue   # one build against the 200 KB gzip budget
FORGE_NODE=<path to node 24> bash apps/forge/scripts/proof.sh <proof-name> forge deploy -e development --non-interactive
FORGE_NODE=<path to node 24> bash apps/forge/scripts/proof.sh <proof-name> forge logs -e development -n 50
bash apps/forge/scripts/save-proof.sh <proof-name> "<title>" < <text file>   # transcribed text, masked
```

`proof.sh` runs the command from `apps/forge`, prints it, and appends it masked to `docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/<proof-name>.txt`. A deploy that changes scopes needs `forge install --upgrade -e development --site <demo-site> --product jira` after it.

On the site:

1. **Apps → Nightround setup**: Create Corvane Support (CORV), Load demo data (about 6.5 minutes, 21 batches), Set up devices, then read and attach the gate.
2. **CORV → Queues → Night round**: choose 30, 90 or 365 days and press **Start night round**. `forge logs` shows `scan started` and `scan finished` with the counts and `llmCalls`. Three rounds a day per installation (UTC).
3. On the results: select findings and **Reopen for determination**; **Dismiss** one as a reviewer, with a reason; open the **Lots** tab; **Export CSV**.
4. The live dev2 measurement: Apps → Nightround setup → Measurement → **Measure dev2**, then **Refresh reports** after a few minutes.
5. **Remove demo data** takes the gate off, deletes `CORV` into the Jira trash and deletes Nightround's own records for it. Creating `CORV` again needs the old project deleted from the trash first.
