# Reporting clocks and the reportability record

Date: 11 Dec 2026. Amends the design spec (`2026-11-18-nightround-design.md`), §2 non-goals ("No full FDA/EU reporting deadline calculation"), §6 (the issue panel) and §14.3 (actions).

## Why

Two direct rivals in Codegeist 2026 turn a complaint into reporting deadlines. Nightround today stops at "Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, N days since day 0". A quality team still has to work out the dates by hand, and nothing records the reportability decision, so the "pending" list never empties.

Nightround stays decision support. It computes the dates a deadline would fall on **if** the event is reportable, from the day 0 a person already confirmed. A person records the reportability decision. Nightround files nothing and never says an event is or is not reportable.

## Regulatory basis (what the clocks encode)

| Regime | Rule | Clock | When Nightround shows it |
|---|---|---|---|
| FDA | 21 CFR 803.50(a) | 30 calendar days after the manufacturer becomes aware | Any adverse event fact (death, serious injury, malfunction) is YES or UNKNOWN |
| FDA | 21 CFR 803.53 | 5 work days after becoming aware | Same, with the condition "only if remedial action is needed to prevent an unreasonable risk of substantial harm, or FDA asked in writing" |
| EU MDR | Art. 87(3) | 15 days after awareness (serious incident) | Any adverse event fact is YES or UNKNOWN |
| EU MDR | Art. 87(5) | 10 days after awareness | Death is YES or UNKNOWN; or serious injury is YES or UNKNOWN, with the condition "only if the deterioration in health was unanticipated" |
| EU MDR | Art. 87(4) | 2 days after awareness | Any adverse event fact is YES or UNKNOWN, with the condition "only for a serious public health threat" |

- Awareness is day 0, the date already recorded with the determination (`dayZero`).
- "Days" under EU MDR and FDA 803.50 are calendar days: due date = day 0 + N.
- "Work days" under 803.53 are Monday to Friday, excluding U.S. federal holidays: New Year's Day, Martin Luther King Jr. Day (3rd Monday of January), Washington's Birthday (3rd Monday of February), Memorial Day (last Monday of May), Juneteenth (19 June), Independence Day (4 July), Labor Day (1st Monday of September), Columbus Day (2nd Monday of October), Veterans Day (11 November), Thanksgiving (4th Thursday of November), Christmas (25 December). A fixed-date holiday on a Saturday is observed on the Friday before; on a Sunday, on the Monday after. Day 0 itself is not counted.
- Each clock carries its rule citation and its condition text, so a reader sees why it is there.

## The reportability record

A designated complaint reviewer records, per regime, one of:

- `REPORTED`: the date the report was sent (required, not before day 0, not in the future) and a reference (optional, at most 100 characters, for example an MDR report number).
- `NOT_REPORTABLE`: a rationale (required, at most 1,000 characters).
- `NOT_APPLICABLE`: the device is not on that market; rationale optional.

Rules:

- Only for a determination with `outcome = COMPLAINT` and the reportability flag set.
- Written `asUser`, by a designated reviewer only, append-only in a new Forge SQL table `reportability_decision`: `id`, `issue_key`, `determination_id`, `regime` (`FDA` / `EU_MDR`), `outcome`, `reported_on`, `reference`, `rationale`, `decided_by` (account ID), `decided_at`. The newest row per issue and regime is current; earlier rows are the history.
- A newer determination on the same issue starts the clocks again: decisions tied to an older `determination_id` no longer close them.
- A regime's clocks are **closed** when that regime has a current decision. The issue's clocks are closed when every regime in the site's settings is decided.
- No change to the issue property contract (`nightround-determination` keeps its schema version).

## Settings

A new admin setting, **Reporting regimes**: FDA, EU MDR, or both (default both). Clocks and decisions show only for the selected regimes.

## Where it shows

1. **Issue panel.** The "Reportability assessment needed" banner becomes a **Reporting clocks** section: one row per clock with the regime, rule, due date, a status lozenge (due in N days, due today, overdue by N days, or closed) and the condition text. Under it, for reviewers, a **Record reportability** form per open regime; for everyone, the current decision per regime with who and when. The heading line reads: "Deadlines if reportable. A person decides; Nightround computes dates from day 0 and files nothing."
2. **Night round page, new tab "Reporting".** Every complaint in the project with an open clock, nearest due date first, overdue at the top, each with its key, summary, the nearest clock and a link to the request. Read only.
3. **Actions and MCP tools.** `get-complaint-file`, `get-determination-status` and `list-reportability-pending` add `clocks` (regime, rule, due, status, condition) and `reportability` (current decision per regime). `list-reportability-pending` leaves out complaints whose clocks are all closed and sorts by nearest due date. The notes keep saying that Nightround draws no conclusion on reporting obligations.
4. **Rovo agent prompt.** It may quote the due dates, always as "if reportable", with the rule; it never says an event is or is not reportable.
5. **Automation action** `check-complaint-determination`: new outputs `nextReportingDue` (date or empty) and `reportingOverdue` (true or false).

## Non-goals

No eMDR, EUDAMED or MIR form, no submission to any regulator, no other regions (Health Canada, TGA, PMDA), no supplemental-report (803.56) clocks, and no reminders by email. The README's limits section and the privacy notes say so.

## Tests

- Holiday calendar for 2026 to 2028, with observed dates (for example 4 July 2026 is a Saturday, observed Friday 3 July).
- The clock matrix: every combination of the three adverse event facts against both regimes, including day 0 on a Friday before a holiday Monday.
- Status at the boundaries: due today, one day overdue, closed.
- Decision validation: reviewer only, outcome-specific required fields, reported date bounds, append-only, a newer determination reopening the clocks.
- Panel and queue labels, the Reporting tab ordering, the action outputs, the Automation outputs.
- The settings filter.
