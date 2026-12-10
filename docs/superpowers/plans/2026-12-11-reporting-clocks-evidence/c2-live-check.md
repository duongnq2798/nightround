# c2: live check of the reporting clocks on the development environment

Date: 11 Dec 2026 (UTC+7 local, 10 Dec UTC). Environment: development, app version 3.19.0 (deploy proof: `c1-deploy-dev.txt`), on the demo site. Branch `feat/reporting-clocks` at cb4b5ab. Observed by Claude in the demo user's browser; values copied from the screen.

## Request panel, CORV-418 (complaint, day 0 2026-12-03; facts: death no, serious injury unknown, malfunction yes)

| Clock | Due | Status shown | Expected |
|---|---|---|---|
| FDA 21 CFR 803.50(a) | 2027-01-02 | Due in 22 days | 3 Dec + 30 calendar days = 2 Jan; 22 days after 11 Dec |
| FDA 21 CFR 803.53 (condition shown) | 2026-12-10 | Date passed 1 day ago | 5 work days after Thu 3 Dec: 4, 7, 8, 9, 10 Dec |
| EU MDR Art. 87(3) | 2026-12-18 | Due in 7 days | 3 Dec + 15 |
| EU MDR Art. 87(5) (condition: unanticipated deterioration, because death is no) | 2026-12-13 | Due in 2 days | 3 Dec + 10 |
| EU MDR Art. 87(4) (condition shown) | 2026-12-05 | Date passed 6 days ago | 3 Dec + 2 |

- The section heading reads "Deadlines if reportable. A person decides; Nightround computes dates from day 0 and files nothing."
- Conditional clocks show "Date passed", never "Overdue" (review finding B1).
- Recorded a demo decision: EU MDR, "Not applicable: the device is not on this market", rationale "Demo data: this pump is sold in the United States only, not on the EU market." The confirm step appeared first ("Record this decision? It is kept permanently; a later decision supersedes it but does not erase it."). After Record decision, the three EU MDR clocks showed "Closed", the decision line showed the outcome, the recorder (the demo user), the UTC time and the rationale, and a "Change decision" button appeared. FDA stayed open.
- This was the first SQL call after deploy, so migration `v015_create_reportability_decision` ran on live Forge SQL and the insert succeeded.

## Night round page, Reporting tab

Statuses as of 2026-12-11 (local date). Rows, nearest deadline first:

| Request | Nearest deadline | Due | Status | Open deadlines |
|---|---|---|---|---|
| CORV-411 | EU MDR Art. 87(3) | 2026-12-10 | Overdue by 1 day | 2 |
| CORV-412 | EU MDR Art. 87(3) | 2026-12-15 | Due in 4 days | 2 |
| CORV-418 | FDA 21 CFR 803.50(a) | 2027-01-02 | Due in 22 days | 1 |

- The listing runs the `ROW_NUMBER()` window query on live Forge SQL (re-review finding N1): it returned rows, no error.
- CORV-418 went from 2 open regimes to 1 after the EU MDR decision; its nearest deadline moved from EU MDR to FDA.
- No conditional clock is used as the nearest deadline.

## Fix round 2 (app version 3.20.0, deploy proof `c3-deploy-dev-round2.txt`)

- The Reporting tab with the round 2 SQL filter (decided complaints left out in SQL, oldest day 0 first) returned the same three rows, CORV-411, CORV-412, CORV-418, with the same deadlines and statuses.
- The first load right after the deploy failed with the page's own error state, "Reporting clocks did not load: ACK timeout: no ACK received for "invoke" within 10000ms" (a cold start of the new function version). "Try again" loaded it within a few seconds; later loads were immediate.
