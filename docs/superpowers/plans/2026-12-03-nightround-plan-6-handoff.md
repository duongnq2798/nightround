# Plan 6 handoff: the Health tab, the judge path, Runs on Atlassian and the Plan 5 Minors

**Plan:** [2026-12-03-nightround-plan-6-health-judge-path.md](2026-12-03-nightround-plan-6-health-judge-path.md). **Spec:** [§21, the amendments from Plan 6](../specs/2026-11-18-nightround-design.md). **Evidence:** [2026-12-03-nightround-plan-6-evidence/](2026-12-03-nightround-plan-6-evidence/README.md).

Branch `plan-6-health-judge`, stacked on `main` at 62aa55a. It was developed on 3 Dec 2026 and deployed to the development site as minor versions of major 3, from 3.12.0 to 3.16.0 (4 Dec: the judge path times only).

The judge path was timed again on 4 Dec, after 00:00 UTC: the Night round cap of 3 rounds a day was used up on 3 Dec, and it is never raised. Rows marked **PENDING** wait for Tasks 13 and 14.

## Done means, item by item

| Item | State | Proof |
|---|---|---|
| Health tab with the app's own figures: today, the last 7 days, the night rounds, why triage ran on the rules alone, and the latest error kinds, with no ticket text | Done, read live on 3.12.0 to 3.14.0 | `t11-health` |
| A judge goes from an empty site to the full demo in under 5 minutes | Built and timed. The first run found F11-2 and F11-3, both fixed. The re-timed run on 4 Dec (3.15.0) passed every check: CORV-418 is the main demo request, the round took 42 s over 412 requests (7 possible, 4 held), CORV-418 recorded as Complaint, the lot link opened the Lots tab with 2406A at 3 and "Consider CAPA", JQL 418 / 412 / 6. The app's own waits add up to about 4 min 20 s with the 3 Dec setup (2 min 30 s) and about 6 min on 4 Dec, when the load stopped once on a CPU-starved computer (F11-4). So the 5-minute target is met on a clean run only. `docs/judges.md` has the times; `JUDGE_PATH_MINUTES` is 5, the slower setup rounded up | `t11-judge-path`, `t11-judge-path-logs` |
| The parallel demo load is faster, with every request loaded (P5, P6) | Done. 2 min 10 s against Plan 5's 6.8 min sequential; JQL counts 418 / 412 / 6. `DEMO_PARALLEL` stays at 3 | `t11-judge-path` |
| Eligible for Runs on Atlassian | Done. `forge eligibility` and every deploy since 3.12.0 report it eligible; `runs-on-atlassian.test.ts` guards the manifest | `t9-eligibility`, `t11-deploy` |
| Plan 5 Minors M1 to M6 | Done (Tasks 1 to 4) | the task reviews in the ledger |
| Production deploy and installation link | **PENDING**, Task 13, after the merge | |
| Devpost draft complete except the video | **PENDING**, Task 14 | |

## Deviations from the plan

- **F11-2.** Parallel bulk creates interleave Jira keys, so the main demo request landed on CORV-415 instead of CORV-418. The loader now runs the last batch alone, after all the others (81845db, with tests). This costs about one batch time, around 17 s.
- **F11-3.** The guide card had left out the step that records CORV-418 as Complaint. Without it, lot 2406A stays at 2 and never says "Consider CAPA". Guide item 3 and `docs/judges.md` step 7 now include it (3c2c124), and a test ties the expected count to the data and to the default threshold.
- **Task 8, I1.** On JSM, Jira does not let an app edit the system workflow `jira`. After the attach, the demo therefore counts as ready when its gate is "gated" or "partly gated". Step 4 may read "Incomplete", and the safety net covers those tickets.
- **Final review, I2.** When the daily LLM cap or the kill switch withheld the LLM, Health showed "No LLM available" or "LLM error". It now reports `cap` or `kill-switch` (febbd97). This changes reporting only.
- **M-g, two minors fixed before the video.** Both were fixed in 3.15.0.
  - The panel's lot line now opens the Lots tab: Jira serves the queue page for its `/lots` route, and the page reads that route.
  - The round window keeps the last round's choice instead of falling back to 90 days.

- **F11-4, 4 Dec.** The re-timed load stopped at 120 of 418 with "ACK timeout: no ACK received for "invoke" within 10000ms". That is the Forge bridge between the page and Jira, not an app error (none logged); the computer's CPU read 100% from other programs, and the browser tools timed out in the same minutes. Resume loaded the rest with nothing loaded twice. Resume finishes the load only, so "Set up the demo" was pressed again for steps 3 and 4 (19 s). `docs/judges.md` now names the message and says to press "Set up the demo" again. No code changed.

## Open items

- **M-h.** Resume in the Demo data step finishes the load but not steps 3 and 4 of a setup run; the judge has to press "Set up the demo" again. `docs/judges.md` says so. Making Resume carry on with the setup is a small change for after the freeze, if at all.

- **M-b.** A setup failure at the final check can be titled with one step and explained with another (`Wizard.tsx`).
- **M-c.** A partly gated project shows the guide card on any page load (`setup-demo.ts`). This is acceptable for the demo.
- **M-d.** "Triage runs" counts attempts, so each `llm-error` retry counts again.
- **M-f.** `projectForCaller` leaves out a project that has no requests at all. This is harmless and matches P10.
- The panel can stay on its skeleton while Jira's gateway is slow. This is on Jira's side; no app errors were logged.
- The gate card's Read and Remove buttons are not blocked while a setup run is in progress.
- Minor code notes from the task reviews:
  - `viewableProjects` has no `mapLimit`;
  - `MAX_RATIONALE_CHARS` duplicates `MAX_QUOTE`;
  - the Automation form sends the key untrimmed, and the action trims it;
  - there is no SQL-text test for `daysSince` or `recent`.
- Commit fed7ca0, already pushed, keeps a home path in the old plan text. Ruling: rewriting pushed history is not worth it.

## Rulings

The plan's rulings P1 to P11 hold as written. The rulings made during execution are in the deviations above. The ledger, which is git-ignored, has the full list.
