# c6: production 2.3.0 on the fresh-install site

Date: 11 Dec 2026. `main` at 8e2ee34 (PR #19 merged) deployed to production as 2.3.0, a minor version (no new scope), so the existing installation upgraded on its own: `forge install list` shows it "Up-to-date" (`c5-deploy-production.txt`).

Observed in the demo user's browser on the fresh-install test site (the site used for the judges' path check), Night round page, Reporting tab, statuses as of 2026-12-11:

| Request | Nearest deadline | Due | Status | Open deadlines |
|---|---|---|---|---|
| CORV-411 | EU MDR Art. 87(3) | 2026-12-16 | Due in 5 days | 2 |
| CORV-412 | EU MDR Art. 87(3) | 2026-12-21 | Due in 10 days | 2 |
| CORV-418 | EU MDR Art. 87(3) | 2026-12-25 | Due in 14 days | 2 |

- The site's complaints were determined on 2026-12-10 (fresh-install check), so each EU MDR 15-day clock is due 15 days later and no clock is overdue yet.
- The first SQL call after the upgrade ran migration `v015_create_reportability_decision` and the window query on this site's Forge SQL without error. The page loaded on the first try.
