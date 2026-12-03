# Plan 5 evidence

Raw output of every live step in Plan 5, kept as proof for the handoff file (`../2026-12-02-nightround-plan-5-handoff.md`). Screenshots are not committed, because they show the site and the demo user's name; the files transcribe what they showed. Night round figures here are demo results on the Corvane demo data, not a measure of accuracy.

## Before the live run

- `t1-whoami.txt`: `forge whoami` before the first deploy.
- `t1-deploy.txt`: the 3.6.0 deploy with the first `ALTER TABLE` migrations.
- `t1-migrations.txt`: the app log naming `v010` to `v012` as applied.
- `t1-page-check.txt`: the three pages read after the migration deploy.
- `t1-tests.txt`, `t2-tests.txt`: the test counts after Tasks 1 and 2.
- `t8-lint.txt`, `t9-lint.txt`, `t10-lint.txt`: `forge lint` over the manifest with the actions and MCP, the skills, and the Automation action.
- `t10-packages.txt`: the licences and dependencies of `@forge/react` and React 18.3.1, read before installing them.
- `t10-bundle.txt`: the Custom UI build sizes on React 18 against the 200 KB gzip budget.
- `t12-docs.txt`: the export columns of Zendesk and Freshdesk, from their help centres, behind the samples in `examples/`.

## The live run on the dev site (Task 13)

- `t13-whoami.txt`, `t13-lint.txt`, `t13-deploy.txt`: the account, the lint and the deploys of Task 13 (minor versions of major 3).
- `t13-install.txt`: the installation list; no `install --upgrade` was needed, since no scope was added.
- `t13-smoke.txt`: the panel, the admin page and the Night round page on React 18.3.1.
- `t13-reload.txt`: Remove demo data, the refusal while a key sat in the Jira trash (R19), the trash deletion by the user, the reload, the devices and the gate.
- `t13-night-round.txt`: the daily cap of night rounds holding after a reload, and the night rounds of 3 Dec (Step 5) from the app log and the page.
- `t13-queue-perf.txt`: the Night round page's load on 3 Dec, every reload of three series, with the median against the 1,800 ms budget.
- `t13-lots.txt`: the main complaint on CORV-418 and the Lots tab naming its 30-day window (R20).
- `t13-wizard-mcp.txt`: wizard step 5 on the admin page (R13).
- `t13-mcp.txt`: `claude mcp add`, the site admin's Enable tools, and the `/mcp` sign-in.
- `t13-mcp-tools.txt`: Claude Code calling `find-unevaluated-complaints`, `get-complaint-file` and `lot-complaint-summary` as the signed-in user, and finding F13-1.
- `t13-skills.txt`: the `lot-investigation` skill run headless in Claude Code (it needs `Skill` allowed as well as the server) and the `complaint-triage` skill guiding the Complaint Auditor in Rovo.
- `t13-agent.txt`: the agent's three starters and the reportability probe, with findings F13-2 and F13-3.
- `t13-fix.txt`: the 3.8.0 deploy with the F13-1 to F13-3 fixes and their re-verification.
- `t13-logs.txt`: the app log for the live run, with each action's time, answer size and input key names.
- `t13-automation.txt`: the 3.9.0 deploy with F13-4, the Automation rule's runs and audit log, and the rule left disabled.

## Design and accessibility (Task 14)

- `t14-deploy.txt`: the 3.10.0 deploy with the review's fixes.
- `t14-design-critique.txt`: the three-lens review of the changed screens and the fate of each finding, then the screens with a round and the dark theme pass.
- `t14-a11y.txt`: keyboard, screen reader text and contrast, checked by hand.

## The end of the plan (Task 15)

- `t15-review-check.txt`: the final review's I1 fix checked from Claude Code, and the I2 search checked on the live site.
- `t15-deploy.txt`: the 3.11.0 deploy with the I1 fix.
- `t15-tests.txt`: `npm test` and `npm run check` at the end of Plan 5 (1,631 tests, both dev-set gates).
- `t15-bundle.txt`: the Custom UI build sizes against the 200 KB gzip budget.
