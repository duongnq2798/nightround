# Plan 3 evidence

Raw output of every live step in Plan 3, kept as proof for the handoff file (`../2026-11-30-nightround-plan-3-handoff.md`).

- `t3-register.txt`: the app registration.
- `t8-lint.txt`, `t9-lint.txt`, `t10-lint.txt`: `forge lint` after the manifest, the panel and the admin page.
- `t9-bundle.txt`, `t10-bundle.txt`: bundle sizes against the budget; `t9-a11y.txt`, `t10-a11y.txt`: the WCAG 2.1 AA code audits.
- `t11-*.txt`: login, deploy, install, the NRT project, settings, the live admin-page review, gate attach and the block check.
- `t12-*.txt`: live triage, the panel, its load time and live review, re-triage, Resolve blocked, the determination, JQL, the fast path, the safety net, the forged property and the kill switch.
- `t13-*.txt`: the live LLM measurement (blind as aggregates only) and the test count.
- `t14-design-critique.txt`: the design critique on live screenshots (added in Task 14).
- `final-review-*.txt`: the final whole-branch review's findings, fixes and tests, the live check of Nightround's note authors, the deploy of the fixes and the re-triage they caused on NRT.

Each run starts with a `===` line giving its UTC time (and, for commands, the exit code), then the command or a `#` line saying what the text is. Output passes through `apps/forge/scripts/mask.sh` before it is written: site hostnames, account IDs, cloud IDs, email addresses and web trigger URLs are replaced with placeholders such as `<demo-site>`. Text read from the panel is marked when it was transcribed from a screenshot.
