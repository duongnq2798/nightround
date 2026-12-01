# Nightround Plan 3 handoff: the core Forge app

Written 30 Nov 2026 (UTC) at the end of [Plan 3](2026-11-30-nightround-plan-3-core-app.md), branch `plan-3-core-app`. Plan 4 starts from this file. All proof is in [the evidence folder](2026-11-30-nightround-plan-3-evidence/README.md); site hostnames, account IDs, cloud IDs, emails and web trigger URLs are masked there, and the demo site is `<demo-site>`.

## Summary

1. `apps/forge` holds the Forge app's determination gate: live triage (rules plus Forge LLM) on created, commented and updated requests, the "Complaint determination" issue panel, the Resolve gate (a Jira expression validator), the safety net and an admin page.
2. It is deployed to the development environment of `<demo-site>` (version 2.16.0), installed, and gated on the test project NRT: both of its editable workflows are gated, and the system workflow `jira` is covered by the safety net.
3. Every flow ran live on NRT: triage, the panel, re-triage, Resolve blocked, a reviewer determination, JQL, the fast path, the safety net, a forged property and the LLM kill switch.
4. Through the deployed app, rules plus Forge LLM met the blind-set target: recall 100% and a false alarm rate of 16.7%, against at least 90% and at most 20%.
5. 1,050 tests pass, `npm run check` passes, and each Custom UI bundle stays under its 200 KB gzip budget.
6. A final whole-branch review found one Critical and three Important issues, all in how far the app trusts what anyone can write on a request; they are fixed, tested and deployed (see "Final review").

## Done means, item by item

| Item from the brief | Result | Evidence |
|---|---|---|
| The plan is committed | PASS: `fea2eff` | [the plan](2026-11-30-nightround-plan-3-core-app.md) |
| Deployed to the dev site | PASS: registered, deployed, installed; now 2.16.0 | `t3-register`, `t11-deploy`, `t11-install`, `t12-forged`, `t12-panel-perf`, `final-review-deploy` |
| It triages a new ticket | PASS: NRT-3 triaged 6 s after creation, Rules + LLM | `t12-triage` |
| It shows the panel | PASS: every state seen live, at three widths, with a keyboard pass and contrast in both themes | `t12-panel`, `t12-panel-review` |
| The panel's load budget (median of warm loads ≤ 1,800 ms) | PASS on 2.14.0: median 1,699 ms over five page reloads (max 1,817), against 1,977 ms on 2.10.0 and 2,185 ms on 2.3.0; about 100 ms of margin (see open items) | `t12-panel-perf` |
| It records a determination | PASS: a reviewer's COMPLAINT with its revision (NRT-3), and a fast-path NOT_COMPLAINT (NRT-5) | `t12-determination`, `t12-fast-path` |
| It blocks Resolve when no determination exists | PASS: Jira refused Resolve with the gate's message, and the block check held on every Done transition of both gated workflows | `t12-resolve-blocked`, `t11-block-check` |
| The safety net covers the rest | PASS: NRT-4 on the ungated workflow was reopened with an internal comment; NRT-7, resolved with a forged property, was reopened too | `t12-safety-net`, `t12-forged` |
| The live LLM path is measured on the eval sets, blind as aggregates only | PASS: dev, dev2 and blind below | `t13-measure-dev`, `t13-measure-dev2`, `t13-measure-blind` |
| `npm run check` passes | PASS: 62 test files, 1,050 tests after the final review's fixes, both dev-set gates | `t13-tests`, `final-review-fixes` |
| An evidence file for each live step | PASS: 39 proof files, indexed in the evidence README | [evidence](2026-11-30-nightround-plan-3-evidence/README.md) |
| The PR is open with CI green | Open against `main`, not merged; its CI result is on the PR | [PR 3](https://github.com/duongnq2798/nightround/pull/3) |

## Live LLM measurement

Run from the admin page's development-only Measurement card on 30 Nov between 17:02 and 17:10 UTC, app version 2.10.0, model `claude-haiku-5-5`, output budget 1,500 tokens.

| Set | Cases (complaints) | Recall | False alarm rate | Precision | Harm recall | LLM calls | p95 per call | Fallbacks |
|---|---|---|---|---|---|---|---|---|
| dev | 18 (10) | 100% | 12.5% | 90.9% | 100% | 19 | 3.4 s | none |
| dev2 | 40 (24) | 100% | 31.3% | 82.8% | 100% | 40 | 4.7 s | none |
| **blind** | 30 (18) | **100%** | **16.7%** | 90% | 100% | 30 | 3.8 s | none |

For comparison, the rules alone on the same sets: dev recall 100% at 25.0% false alarms, dev2 91.7% at 18.8%, blind 66.7% at 25.0%. The LLM closed the blind gap and lowered false alarms on dev and blind; on dev2 it found the two complaints the rules missed and raised two more false alarms than the rules (5 of 16). The blind report holds aggregates only; nothing under `eval/blind` or the bundled blind copy was opened.

No rule, prompt or threshold was changed after the blind run.

## Rulings R1–R14

- R1, two Vite builds: held (`static/app/vite.config.ts --mode panel` and `--mode admin`).
- R2, a small admin page in Plan 3: held. It has the settings, the gate (read, attach, remove, block check) and the Measurement card.
- R3, 5-second polling while a triage is pending: held; the re-triage result appeared without a reload (`t12-retriage`).
- R4, `hash` over the full SQL record: held. Step 9 added the panel's words for it: a property with no record refuses the fast path with "The stored determination is not one Nightround made. A reviewer must decide." (`83dc2f2`).
- R5, two optional triage fields: held.
- R6, `llm_usage`: held.
- R7, the panel reads the issue as the app: held.
- R8, no comment author in evidence: held.
- R9, the measurement consumer and the Measurement card: held; a full run of the three sets took 89 LLM calls.
- R10, rules version 1.1.0: held; the CLI tests and the README sample that pinned 1.0.0 moved too.
- R11, NRT from the wizard's template: held, but created with `POST /rest/api/3/project` and the exact template key on the user's yes, because the Jira picker shows template names only.
- R12, the fast path refused once a determination exists: held, and split in Step 9: a record gives "A determination exists. A reviewer can revise it."; a property with no record gives the R4 sentence above.
- R13, reopen through an in-progress status, else a new one, with an internal comment: held (NRT-4 through "Reopen Issue", NRT-7 through "Back to in progress"; no comment came back public).
- R14, the Automation and Assets checks stay with Plans 5 and 4: held.

## Deviations from the plan

Each was recorded as a ruling in the plan's ledger when it was made.

- **Task 1.** The CLI tests and the README sample output pinned rules 1.0.0; they moved to 1.1.0 in the same commit.
- **Task 2.** The worktree had no `node_modules`, so the dev-set gates first ran against the main checkout's build; `npm ci` in the worktree and the gates ran again on this branch.
- **Task 3.** `npm install` with npm 11.6.2 dropped two packages from the lockfile that CI's npm 11.19.1 needs; the lockfile was regenerated with 11.19.1. `forge register` needs a person at the prompt, so it moved to the Task 11 stop, where the user ran it.
- **Tasks 5 and 7.** Three type or lint fixes in code and tests; no behaviour change.
- **Tasks 8 to 10.** `forge lint` refused only the placeholder app ID until registration; one lint over the registered manifest (`t11-lint`) stands for those three.
- **Task 9.** The pure UI modules ran before the package install. The UX copy review changed six strings. The arrival motion plays only for a result that arrives while the panel is open, with a stronger ease-out. The first panel build was 337 KB gzip against 200 KB; it was cut to 150.6 KB without moving the budget (a no-op feature-gate client, the non-deprecated button path, compiled primitives, and an own `Notice` in place of `SectionMessage`). The accessibility code audit found four failures and fixed them; three items short of the UI note (spinner label, field-tied errors, the record ID) were fixed right after Task 10. The record ID shows in its UUID groups.
- **Task 10.** The admin page took the Task 9 bundle choices. The UX copy review reworded its strings, including "LLM switched off (NIGHTROUND_LLM_ENABLED)". The usage meter became a compiled `Box` with ADS tokens. The bundle gate covers both builds. The accessibility code audit found four failures and fixed them.
- **Task 11.** `forge whoami` printed the user's name, so the mask gained a rule and a test. The first deploy failed because `tsconfig.json` had `noEmit`, which Forge's ts-loader needs off. The user asked for the install to be run for them. Browser steps moved to Claude in Chrome, where the user is signed in. NRT was created over REST (R11). The admin page first rendered blank because two copies of React were bundled; Vite now dedupes React. The three review widths were set on the Custom UI iframe, since the browser window could not be resized. The live review's fixes F1 to F8 went beyond the named checks. A masking test's timeout rose to 30 s on Windows. The dark theme was checked on ADS token pairs, not live, because Jira's theme menu stayed on Light in that browser.
- **Task 12.** Test requests were created with the REST API from the Jira page, not the Create dialog. Panel load time was first read page-side from Resource Timing, because the panel's own console line is inside a cross-origin iframe. The panel was over its budget (median 2,185 ms); two uncommitted timing builds (2.4.0, 2.5.0) found six reads made one after another, and the fix runs the independent reads together (`057d062`). The five console lines were to come from the user's DevTools; under the user's full authority the measurement was redone from the Jira page instead. Jira now sends the invoke as a persisted query and fills its Resource Timing buffer before the panel loads, so reloads were read with a buffered PerformanceObserver; temporary timing builds (2.11.0 to 2.13.0, never committed) checked that reading against the panel's own clock (within 1 ms) and found the rest of the time: about 450 to 570 ms inside the Jira page while it fetches a Forge context token before sending the panel's first call, and a resolver that still read in three rounds on a request with a determination. The second fix starts the record and name reads beside the issue read (`3319dcf`, deployed as 2.14.0); starting the call before React rendered saved only a few ms and was not kept. The first determination on NRT-3 kept a category whose box looked unticked; it did not reproduce, two clicks into the iframe in the same session had only taken focus, so it was ruled a lost click, and the revision records the asked-for categories. The live design review fixed a transparent triage card and a one-word last line (`e434320`), and Step 9 fixed a fast-path line that contradicted the mismatch notice (`83dc2f2`); Task 9's code changed after Task 9 closed. One trigger failed once with 400 four seconds after a deploy and the built-in retry handled it. A grep printed one line of the bundled blind copy; the file was not opened and nothing was tuned.
- **Task 13.** `tail -6` of `npm test` held no count under vitest 5, so `t13-tests` keeps the count lines. The README also lost every sentence that described the Forge app as not built yet (the callout, the limits, the repository tree, the technology table and the CI time), beyond the rows the plan named.

- **Task 14.** A design critique on live screenshots (`t14-design-critique`) fixed three findings (`8c45d11`, 2.15.0): the reportability notice now sits right under the Determination heading, the form says where its prefilled adverse-event answers came from, and the triage card no longer repeats a lot a device line shows. Six findings stay as they are, each with its reason in the proof file; four of them are copy for Plan 4's copy pass.

## Final review

A fresh reviewer read the whole branch (`07faf26..a0329c1`) and returned "With fixes": 1 Critical, 3 Important, 8 Minor. Each finding was checked against the code, and one fix pass, test first, closed the four that matter (`4206b93`, deployed as 2.16.0; `final-review-fixes`, `final-review-deploy`, `final-review-live`). All four are ruling R4 again: anyone who can edit a request can write its properties, so the app's own storage decides.

- **C1.** A forged `nightround-seed` property switched off triage and the safety net. A seed now needs the app's KVS mark (`seed:<issueKey>`) as well; the block check marks its test request and clears the mark once it is deleted.
- **I2.** A forged `nightround-triage` property could open the fast path, and the `nightround-note` comment property hid any comment from triage. The triage job now stores the hash of what it writes (`triage-hash:<issueKey>`); anything else is triaged again (live on NRT-4: once, from the cache, no LLM call). A note counts only when an app account wrote it; both live notes were checked to come from the app.
- **I3.** A failure to create the LLM client left no triage; triage now falls back to the rules with `llm-error` and retries.
- **I4.** Unprotecting a gated project left Jira refusing Resolve with no panel; the admin page refuses it until the gate is removed.
- **Minor 9**, from Task 14's own hint: the adverse-event hint is read once when the form is filled.

Deferred, unchanged: a failed public-comment delete is logged as an ordinary error; a moved request loses its determination, since records are keyed by issue key; `MAX_COMMENTS` keeps the oldest 1,000 comments; the server does not check that day 0 is not after today; a block check cut off at 25 s can leave its test request; `isGateRule` matches by suffix only; the safety net has no loop guard. The panel's load time was not measured again on 2.16.0; the one added read runs beside the others in the first round.

One CI run (on `a0329c1`) failed in Plan 1's screening throughput test: it took 5,524 ms against its own 10 s budget, but vitest's default 5 s timeout stopped it first. On the user's word the test now sets its timeout to twice the budget, so the 10 s assertion is the limit; the budget itself is unchanged. With a 100 ms global timeout the old test failed and the new one passed.

## Moved to Plan 4

Night round, Realtime, Lots, `complaint_index`, `scan` and `finding`, CSV, the setup wizard (it reuses `services/admin.ts`), demo data, Assets and the device registry; and the `scans` column of `llm_usage`. The demo loader must mark every seed it creates in KVS (`seed:<issueKey>`, spec §18 item 9), or triage and the safety net will treat its tickets as live ones.

## Open items for the user

- **The probe's validator.** NRPA, NRPB and NRPC still carry the validator of the uninstalled Plan 2 probe app, which fails closed. Remove it only on your word.
- **Test requests left in NRT**, as of 30 Nov 17:20 UTC: NRT-3 (a complaint, Resolved, Done), NRT-4 (Developer escalation on the ungated workflow, Reopened by the safety net), NRT-5 (fast path, Resolved, Done), NRT-6 (the kill-switch request, Waiting for support) and NRT-7 (In Progress, still carrying the forged determination property; recording a determination replaces it). The block check deleted its own requests, NRT-1 and NRT-2.
- **Packages.** `@atlaskit/section-message` is an unused devDependency (uninstall on your word), and `@atlaskit/icon` is used through Atlaskit but not declared.
- **Forge CLI.** The CLI offers 16.0.0; the work used 15.1.0 and was not updated.
- **Dark theme.** Not seen live; the contrast pairs pass on the ADS dark tokens. Seeing it needs your Jira theme switched to Dark.
- **The panel's load-time margin.** The median page reload is 1,699 ms against the 1,800 ms budget. About 450 to 570 ms of it is Jira fetching a Forge context token before it sends the panel's first call, and about 1 s is the call through Atlassian's gateway, of which the resolver is 250 to 520 ms (`t12-panel-perf`). A slower Jira page can push a load past 1.8 s; reopening the panel on a loaded page took a median 1,080 ms.
- **A rules gap.** The rules alone score "the pump alarm sounds for no reason" 0, and the rules-only fast path would be offered (NRT-6). Live triage calls the LLM, so this matters when the LLM is off or its daily limit is reached, and for Plan 4's bulk scans. A new rule needs a rules-version bump and a new measurement.

## How to run it again

From the repository root, with Node 24:

```bash
npm ci
npm run check                                  # lint, build (packages and both UI builds), tests, dev-set gates
FORGE_NODE=<path to node 24> bash apps/forge/scripts/proof.sh <proof-name> forge deploy -e development --non-interactive
FORGE_NODE=<path to node 24> bash apps/forge/scripts/proof.sh <proof-name> forge logs -e development -n 50
bash apps/forge/scripts/save-proof.sh <proof-name> "<title>" < <text file>   # transcribed text, masked
```

`proof.sh` runs the command from `apps/forge`, prints it, and appends it masked to `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/<proof-name>.txt`. `forge login` and the first `forge install` need a person at the prompt.

The live measurement runs from the admin page, Apps → Nightround setup → Measurement (development only): **Measure dev**, **Measure dev2** or **Measure blind**, then **Refresh reports** after a few minutes. `forge logs` shows `eval finished` with the set and its total. Turning the LLM off for a kill-switch check is `forge variables set -e development NIGHTROUND_LLM_ENABLED false` and a deploy; `forge variables unset -e development NIGHTROUND_LLM_ENABLED` and a deploy turn it back on (`t12-kill-switch`).
