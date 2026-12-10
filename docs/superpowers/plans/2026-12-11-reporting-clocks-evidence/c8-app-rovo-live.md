# c8: app.rovo metadata, development 3.21.0

`forge lint` on the personal data branch warned: the "app.rovo" field is required when using rovo:skill or rovo:mcp modules; without it Forge blocks deployments from 5 Jan 2027, the day judging starts. Added `app.rovo` (tag `nround`, a description of 92 characters, 4 keywords of 39 characters in total), with `test/manifest-app-rovo.test.ts` holding the documented limits (tag at most 8, description at most 100, keywords at most 50 combined, skill names at most 55).

- `forge lint`: "No issues found."
- Deploy: development 3.21.0, a minor version (`c7-app-rovo-dev.txt`).
- `npm run check`: exit 0, 1,862 tests.
- Live, demo site, Rovo chat on CORV-418 with the Complaint Auditor agent, question "What reporting deadlines are open for CORV-418, and is any reportability decision recorded?": the agent answered that FDA has no decision recorded and EU MDR was decided NOT_APPLICABLE on 2026-12-10 by the demo user, quoted the rationale, said the EU MDR clocks are closed, and listed FDA 21 CFR 803.50(a) due 2027-01-02 "if reportable" and 803.53 due 2026-12-10 with its condition.
