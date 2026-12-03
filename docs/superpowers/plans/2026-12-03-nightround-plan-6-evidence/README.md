# Plan 6 evidence

This folder holds the raw output of every live step in Plan 6. It is the proof behind the Plan 6 handoff (`../2026-12-03-nightround-plan-6-handoff.md`).

- Screenshots are not committed, because they show the site and the demo user's name. The files transcribe what the screenshots showed.
- The Night round figures here are demo results on the Corvane demo data. They do not measure accuracy.
- Each file adds a new section for each run, headed by a UTC time stamp.

## Runs on Atlassian (Task 9)

- `t9-eligibility.txt`: `forge eligibility -e development` on the first Plan 6 deploy.

## Design and accessibility (Task 10)

- `t10-design-critique.txt`: the three-lens review of the admin page's Setup and Health tabs, from live captures, and what happened to each finding (D1, D2).
- `t10-a11y.txt`: a keyboard and live-region pass over the admin page.

## The live run on the dev site (Task 11)

- `t11-deploy.txt`: the development deploys 3.12.0, 3.13.0, 3.14.0 and 3.15.0, all minor versions of major 3. Each deploy states whether it is eligible for Runs on Atlassian.
- `t11-health.txt`: the Health tab as read on each version, including the check of finding F11-1 ("Possible" now includes the held harm mentions) and the 3.14.0 fallback labels.
- `t11-judge-path.txt`: the judge path from an empty demo.
  - Part 1: Remove demo data and the trash deletion, which the user approved in chat.
  - Part 2: the first timed dry run. It found two defects:
    - F11-2: parallel batches interleaved the Jira keys;
    - F11-3: the guide card left out the step that records the complaint.
  - The JQL counts.
- `t11-judge-path-logs.txt`: the app log for the timed dry run.
- `t11-lots-link.txt`: the panel's lot line opening the Lots tab, and the round window that stays on 365 days after a 365-day round (M-g, 3.15.0).

## Docs and the branch check (Task 12)

- `t12-tests.txt`: `npm run check` at the end of Plan 6: 1,728 tests, both dev-set gates, and the count for each package.
- `t12-bundle.txt`: the Custom UI build sizes against the 200 KB gzip budget. All three are within it.
