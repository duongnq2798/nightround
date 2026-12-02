# Plan 4 evidence

Raw output of every live step in Plan 4, kept as proof for the handoff file (`../2026-12-01-nightround-plan-4-handoff.md`). The Night round figures here are demo results on the Corvane demo data, not a measure of accuracy.

## Before the live run

- `t1-dev2-rules.txt`: the rules' verdict on the six dev2 cases the LLM path had flagged as false alarms on 30 Nov (Task 1).
- `t2-corvane-name.txt`: the web-search check that no company, product or trademark is named Corvane (not a legal clearance).
- `t2-tests.txt`: the test count after Task 2.
- `t7-lint.txt`: `forge lint` over the Plan 4 manifest; its clean run used a temporary placeholder for the queue build, as the file notes.
- `t8-bundle.txt`: the Night round page's build size against the 200 KB gzip budget, before and after its review fixes.
- `t9-bundle.txt`: the admin page and panel build sizes against the same budget, after the wizard and the lot line.

## The live run on the dev site (Task 10)

- `t10-deploy.txt`: the deploys, from 3.0.0 (a major version for the new scopes) to 3.3.0.
- `t10-install.txt`: `forge install --upgrade` for the new scopes.
- `t10-project.txt`: wizard step 1 created `CORV` and protected it, with the project read back as the user.
- `t10-demo-load.txt`: the first attempt on 3.0.0, which stopped at batch 1 on a KVS defect; the first load on 3.1.0, which closed 412 requests without a resolution; then Remove demo data, the trash deletion and the second load on 3.3.0, each load with its per-batch times and JQL counts.
- `t10-logs.txt`: the 6 open demo requests triaged live after each load.
- `t10-devices.txt`: wizard step 3 took the Jira Assets path.
- `t10-gate.txt`: wizard step 4 read the gate status and attached the gate to both editable `CORV` workflows.
- `t10-block-check.txt`: the block check refused every Done transition without a determination, 8 of 8 and 2 of 2.
- `t10-night-round.txt`: Night round #1: 412 reviewed, 2 already evaluated, 7 possible missed complaints and 4 harm mentions held for a person, 46.5 s, 19 LLM calls, each finding with its seed ID and quote.
- `t10-second-run.txt`: Night round #2 from the cache: the same 11 findings, 12.8 s, 0 LLM calls; why the first Realtime event's time is not recorded.
- `t10-handling.txt`: bulk reopen of 2 findings, a dismissal with a reason, and the main demo determination on CORV-418.
- `t10-lots.txt`: the Lots tab before and after that determination: lot 2406A at 3 complaints and "Consider CAPA".
- `t10-csv.txt`: the CSV export as downloaded, 11 rows, with the demo user's name replaced.
- `t10-queue-perf.txt`: the Night round page's load time on 3.3.0 and 3.4.0; not passed, at the 1,800 ms line.
- `t10-panel-perf.txt`: the panel's load time with the lot line, median 1,555 ms; passed.
- `t10-measure-dev2.txt`: dev2 measured again live, run a5611149, with each false alarm's detail.
- `t10-dev2-analysis.txt`: the cause of each dev2 false alarm and the decision not to fix any.

## Review and closing (Tasks 11 and 12)

- `t11-design-critique.txt`: the live design review in the light theme and the dark theme, each finding and its fate.
- `t11-deploy.txt`: the deploy of the review's fixes as 3.4.0.
- `t11-a11y.txt`: the keyboard pass, the live region by source, and Night round #3 over 365 days, the third round of the day.
- `t12-copy-check.txt`: the page's sentence about the FDA's January 2026 warning letter, checked against the letter.
- `t12-deploy.txt`: the deploy of 3.5.0 with the final-review fixes, and a live reopen through the chunked path.
- `t12-tests.txt`: the test count and the dev-set gates at the end of the plan.

Each run starts with a `===` line giving its UTC time (and, for commands, the exit code), then the command or a `#` line saying what the text is. Output passes through `apps/forge/scripts/mask.sh` before it is written: site hostnames, account IDs, cloud IDs, email addresses and web trigger URLs are replaced with placeholders such as `<demo-site>`. Text read from a page was transcribed from zoom captures of the Forge iframe; screenshots are not committed, because they show the demo user's name.
