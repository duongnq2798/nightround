# Plan 6: where to resume (3 Dec 2026, about 03:45 UTC)

This file lets any session, on any account or machine, pick up Plan 6 where it stopped. Trust git over this file when they disagree. Task 12 folds this file into the Plan 6 handoff and deletes it.

## Where the work is

| Item | Value |
|---|---|
| Branch | `plan-6-health-judge`, pushed to `origin`; stacked on `main` at 62aa55a (Plan 5 merged) |
| Plan | `docs/superpowers/plans/2026-12-03-nightround-plan-6-health-judge-path.md` |
| Spec | `docs/superpowers/specs/2026-11-18-nightround-design.md`, §21 holds the Plan 6 amendments |
| Evidence | `docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/` |
| Worktree on the original machine | `.claude/worktrees/unruffled-lovelace-c86030` in the main checkout |
| SDD ledger (git-ignored, original machine only) | `.superpowers/sdd/2026-12-03-nightround-plan-6-health-judge-path/progress.md` and `final-review.md` in that worktree; everything that matters from them is below |

Elsewhere: `git fetch origin && git switch plan-6-health-judge`.

## What is done

- Tasks 1 to 10 are complete and reviewed: Minors M1-M6, the Health store and tab, the parallel demo load, "Set up the demo" with the guide card and `docs/judges.md`, the Runs on Atlassian check, the design and accessibility passes.
- Task 11 Steps 1, 2 and 4 are done.
  - The app is on development as 3.14.0, which the CLI reports eligible for Runs on Atlassian (`t11-deploy`).
  - The Health tab was checked live (`t11-health`).
  - The parallel load took 2 min 10 s, against 6.8 min sequential, so `DEMO_PARALLEL` stays at 3.
- The final whole-branch review found 0 Critical and 4 Important:
  - I1 (judges.md step 4) and I3 (a home path in the plan) are fixed in ddbcef8.
  - I2 (budget refusals now counted as `cap` or `kill-switch`) is fixed in febbd97.
  - I4 is the re-timed run below.
  - A scoped re-review found nothing new.
- Duplicate Health landmarks are fixed (ad5f419).
- `npm run check` passes: 108 files, 1,724 tests.

## What is next, in order

### 1. Task 11 Step 3: the re-timed judge path run

Run it after 00:00 UTC on 4 Dec. The Night round cap of 3 per day, site-wide, is used up for 3 Dec; never raise it. The user has already approved, in chat on 3 Dec, a second Remove demo data plus a permanent delete of Corvane Support (CORV) from the Jira trash for this run. That approval covers this one run only.

1. On the dev site, open Jira settings, Apps, Nightround setup. Click Remove demo data, then Delete now in the Jira trash for Corvane Support, and wait until the key CORV is free.
2. Time each step with a stopwatch, starting from the page load:
   - Set up the demo. Note each step's time from the page and from `forge logs`.
   - Check that the main demo request ("Occlusion alarm keeps going off…", lot 2406A) is **CORV-418**. Fix F11-2 makes the last batch run alone so that this holds; it has not been checked live yet.
   - Run a Night round over 365 days.
   - Open the first finding.
   - Open CORV-418 and record it as Complaint in the Nightround panel.
   - Open the Lots tab: lot 2406A should show 3 complaints and "Consider CAPA".
3. Check the counts with JQL, as the demo user: 418 requests, 412 closed, 6 open.
4. Save every time as masked proof: `PROOF_DIR=$PWD/docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence bash apps/forge/scripts/save-proof.sh t11-judge-path "<what>" < file`.

### 2. Task 11 Step 5

1. Put the measured times into `docs/judges.md` (now "not measured yet") and into `JUDGE_PATH_MINUTES` in `apps/forge/static/app/src/admin/wizard-labels.ts` (now `null`), rounded up to the whole minute.
2. Run the tests and deploy to development.
3. Commit together with the proof.

### 3. Task 12: docs, PR and merge

1. Update `README.md`: the test count (1,724 or the final count), Health, the judge path and Runs on Atlassian. Remove the stale "What exists today, 2 Dec", "Plan 6 … planned" and "once Plan 6 ships it" lines.
2. Write the handoff `docs/superpowers/plans/2026-12-03-nightround-plan-6-handoff.md`: the done-means item by item, deviations, rulings, and the open items below. Fold this file into it and delete this file.
3. Write the evidence README.
4. Run `npm run check` and save the `t12-tests` and `t12-bundle` proof.
5. Push, open the PR against `main` and wait for CI to pass. Merge only if no permission check refuses it; if one does, ask the user.

### 4. Task 13: the freeze

1. Run `forge deploy -e production` from `main`. **Never install production on the dev site.**
2. Run `forge eligibility -e production`.
3. Run `forge console` to find the developer console page.
4. Ask the user before turning on distribution sharing, because it fills a form and may accept terms.
5. Record the installation link in the Devpost draft.

### 5. Task 14: the Devpost entry

1. Update `docs/submission/devpost-draft.md`:
   - the install link;
   - the Plan 5 and Plan 6 figures, with links to the proof;
   - a "What's next" written for after the hackathon;
   - the judge path at about 5 minutes instead of 7.
   Leave only "Needs: video".
2. Ask the user before entering anything into the Devpost form. Never press Submit; the video upload and the Submit click are the user's.

## Open items for the handoff

- **M-b.** A setup failure at the final check can be titled with one step and explained with another (`Wizard.tsx`).
- **M-c.** A partly gated project shows the guide card on any page load (`setup-demo.ts`). This is acceptable for the demo.
- **M-d.** "Triage runs" counts attempts: each `llm-error` retry counts again.
- **M-e.** The stale README line "once Plan 6 ships it". Fix it in Task 12.
- **M-f.** `projectForCaller` leaves out a project that has no requests at all. This is harmless.
- **M-g.** Two things to fix before the video if time allows:
  - the window radio resets to 90 days after a 365-day round;
  - the panel's lot link opens Findings instead of Lots.
- The panel can stay on its skeleton while Jira's gateway is slow. This is on Jira's side, and no app errors were logged.
- The gate card's Read and Remove are not blocked while a setup run is in progress.
- Commit fed7ca0, already pushed, still has a home path in its plan text. Ruling: no history rewrite.

## Rulings made during Plan 6

These are also in the ledger.

- **F11-2.** Parallel bulk creates interleave Jira keys, so the main demo request landed on CORV-415. The last batch now runs alone (81845db). It costs about 17 s of load time.
- **F11-3.** The guide card left out recording CORV-418 as Complaint, and without that step lot 2406A never reaches "Consider CAPA". Guide item 3 and `docs/judges.md` step 7 now include it (3c2c124).
- **Task 8, I1.** On JSM, the system workflow cannot be edited, so after the attach the demo counts as ready when it is "gated" or "partly gated". Step 4 may read "Incomplete", and the safety net covers it.
- **Final review, I2.** Budget refusals are reported as `cap` or `kill-switch`. This changes reporting only; no rule, threshold or cap changed.

## House rules (unchanged)

- Talk to the user in Vietnamese. Every committed file is in English only.
- Never commit a site hostname, a `*.atlassian.net` URL, a cloud ID, an account ID, an email or the user's name. Write "the demo user".
- Save masked proof for every live step.
- Never tune data, rules or thresholds. Never loosen a budget or cap (`MAX_SCANS_PER_DAY = 3`).
- Never type credentials.
- Never read `reports/`, `research_notes/`, `external_research/`, `prompts/` or the blind eval files.
- Stage files by explicit path. Commits end with the Co-Authored-By trailer.
- Ask before: turning on distribution sharing, entering anything into Devpost, any further permanent deletion, and making anything public.
