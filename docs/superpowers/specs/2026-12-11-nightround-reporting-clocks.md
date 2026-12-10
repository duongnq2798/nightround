# Reporting clocks and the reportability record

Date: 11 Dec 2026. Amends the design spec (`2026-11-18-nightround-design.md`), §2 non-goals ("No full FDA/EU reporting deadline calculation"), §6 (the issue panel) and §14.3 (actions).

## Why

Two direct rivals in Codegeist 2026 turn a complaint into reporting deadlines. Nightround today stops at "Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, N days since day 0". A quality team still has to work out the dates by hand, and nothing records the reportability decision, so the "pending" list never empties.

Nightround stays decision support. It computes the dates a deadline would fall on **if** the event is reportable, from the day 0 a person already confirmed. A person records the reportability decision. Nightround files nothing and never says an event is or is not reportable.

## Regulatory basis (what the clocks encode)

| Regime | Rule | Clock | When Nightround shows it | Conditional |
|---|---|---|---|---|
| FDA | 21 CFR 803.50(a) | 30 calendar days after the manufacturer becomes aware | Any adverse event fact (death, serious injury, malfunction) is YES or UNKNOWN. When only the malfunction is, with the condition "only if a recurrence of the malfunction would be likely to cause or contribute to a death or serious injury" | No |
| FDA | 21 CFR 803.53 | 5 work days after becoming aware of the need for remedial action | Same, with the condition "only if remedial action is needed to prevent an unreasonable risk of substantial harm, or FDA asked in writing; this clock starts when you become aware of that need or receive that request, which may be later than day 0" | Yes |
| EU MDR | Art. 87(3) | 15 days after awareness (serious incident) | Any adverse event fact is YES or UNKNOWN. When only the malfunction is, with the condition "only if the malfunction led, might have led or might lead to a death or a serious deterioration in health" | No |
| EU MDR | Art. 87(5) | 10 days after awareness | Death is YES or UNKNOWN (no condition); or serious injury is YES or UNKNOWN, with the condition "only if the deterioration in health was unanticipated" | Only for serious injury alone |
| EU MDR | Art. 87(4) | 2 days after awareness of the threat | Any adverse event fact is YES or UNKNOWN, with the condition "only for a serious public health threat; this clock starts when you become aware of the threat, which may be later than day 0" | Yes |

- Awareness is day 0, the date already recorded with the determination (`dayZero`).
- "Days" under EU MDR and FDA 803.50 are calendar days: due date = day 0 + N.
- "Work days" under 803.53 are Monday to Friday, excluding U.S. federal holidays: New Year's Day, Martin Luther King Jr. Day (3rd Monday of January), Washington's Birthday (3rd Monday of February), Memorial Day (last Monday of May), Juneteenth (19 June), Independence Day (4 July), Labor Day (1st Monday of September), Columbus Day (2nd Monday of October), Veterans Day (11 November), Thanksgiving (4th Thursday of November), Christmas (25 December). A fixed-date holiday on a Saturday is observed on the Friday before; on a Sunday, on the Monday after. Day 0 itself is not counted.
- Each clock carries its rule citation and its condition text, so a reader sees why it is there.
- **Nearest and overdue (fix round 1).** "Nearest deadline", "overdue", the Automation outputs, the Reporting tab, `list-reportability-pending` and the determination form preview use only the clocks that are not conditional: 803.50(a), Art. 87(3), and Art. 87(5) when death is YES or UNKNOWN. A conditional clock is still listed in the panel with its condition and its own status; once its date has gone by its status is `passed`, never `overdue`. The date of the 803.53 and Art. 87(4) clocks is the earliest they can fall, since they start when the manufacturer becomes aware of the remedial-action need or the threat.
- Work days skip the 11 federal holidays above only, not one-off federal closures by executive order (they are not holidays under 5 U.S.C. 6103).

## The reportability record

A designated complaint reviewer records, per regime, one of:

- `REPORTED`: the date the report was sent (required, not before day 0, not after the reviewer's today; see "Today" below) and a reference (optional, at most 100 characters, for example an MDR report number).
- `NOT_REPORTABLE`: a rationale (required, at most 1,000 characters).
- `NOT_APPLICABLE`: the device is not on that market; rationale optional.

Rules:

- Only for a determination with `outcome = COMPLAINT` and the reportability flag set.
- Written `asUser`, by a designated reviewer only, append-only in a new Forge SQL table `reportability_decision`: `id`, `issue_key`, `determination_id`, `regime` (`FDA` / `EU_MDR`), `outcome`, `reported_on`, `reference`, `rationale`, `decided_by` (account ID), `decided_at`. The newest row per issue and regime is current; earlier rows are the history.
- A newer determination on the same issue starts the clocks again: decisions tied to an older `determination_id` no longer close them. **Ruling (fix round 1):** this holds even when the new determination keeps day 0 and the facts; it is the conservative choice. The determination form says so before a new determination is recorded.
- **Correcting a decision (fix round 1).** A reviewer can record a newer decision for a decided regime with **Change decision**. The newest row wins; the older ones stay and are shown as superseded. Before any write the panel asks: "Record this decision? It is kept permanently; a later decision supersedes it but does not erase it." The confirm step lists every field it will keep (regime, decision, report date, reference, rationale), takes keyboard focus on its heading, gives it back to the chosen outcome on "Back to the form", shows a refused write inside itself, and after a successful write moves focus to the recorded decision line.
- **Reads (fix round 1).** Decisions are read for exactly the issue keys in view, in `IN` lists of 100, with no cap. The project's flagged complaints are read by their newest determination, at most 5,000; past that the Reporting tab and `list-reportability-pending` say older ones may be missing. **Fix round 2:** complaints decided for every tracked regime on their newest determination are left out in SQL, so they never count toward that cap, and the read takes the oldest day 0 first, the most urgent.
- A regime's clocks are **closed** when that regime has a current decision. The issue's clocks are closed when every regime in the site's settings is decided.
- No change to the issue property contract (`nightround-determination` keeps its schema version).

## Today

The panel and the Reporting tab send the browser's local calendar date as `localToday` (YYYY-MM-DD). The server uses it for the clock statuses and for the report date's upper bound when it is within one day of the UTC date, and the UTC date otherwise. Automation and the agent actions read the clocks on the UTC date and say "dates in UTC".

## Settings

A new admin setting, **Reporting regimes**: FDA, EU MDR, or both (default both). Clocks and decisions show only for the selected regimes.

## Where it shows

1. **Issue panel.** The "Reportability assessment needed" banner becomes a **Reporting clocks** section: one row per clock with the regime, rule, due date, a status lozenge (due in N days, due today, overdue by N days, date passed N days ago for a conditional clock, or closed) and the condition text. Under it, for reviewers, a **Record reportability** form per open regime and **Change decision** per decided one; for everyone, the current decision per regime with who and when, and the decisions it superseded. The section is information while a regime is open and success once all are decided, never a warning; a recorded decision is announced in the panel's status region. The heading line reads: "Deadlines if reportable. A person decides; Nightround computes dates from day 0 and files nothing."
2. **Night round page, new tab "Reporting".** Every complaint in the project with an open clock, nearest unconditional deadline first, overdue at the top, each with its key, summary, the nearest deadline and a link to the request. Read only. It reloads each time the tab is opened and has a Refresh button.
3. **Actions and MCP tools.** `get-complaint-file`, `get-determination-status` and `list-reportability-pending` add `clocks` (regime, rule, due, status, condition) and `reportability` (current decision per regime). `list-reportability-pending` lists every complaint with an open clock, whatever its age (it has no day window), nearest unconditional deadline first, with the same `more` count as the Reporting tab; it leaves out complaints whose clocks are all closed. Each clock also carries `conditional`. The notes keep saying that Nightround draws no conclusion on reporting obligations.
4. **Rovo agent prompt.** It may quote the due dates, always as "if reportable", with the rule and in UTC; it never calls a conditional clock overdue or the nearest deadline, and never says an event is or is not reportable.
5. **Automation action** `check-complaint-determination`: new outputs `nextReportingDue` (the due date of the nearest open clock with no condition, or empty) and `reportingOverdue` (true when such a clock is past its date).

## Non-goals

No eMDR, EUDAMED or MIR form, no submission to any regulator, no other regions (Health Canada, TGA, PMDA), no supplemental-report (803.56) clocks, no one-off federal closures in the work-day count, and no reminders by email. The README's limits section and the privacy notes say so.

## Tests

- Holiday calendar for 2026 to 2028, with observed dates (for example 4 July 2026 is a Saturday, observed Friday 3 July).
- The clock matrix: every combination of the three adverse event facts against both regimes, including day 0 on a Friday before a holiday Monday.
- Status at the boundaries: due today, one day overdue, closed.
- Decision validation: reviewer only, outcome-specific required fields, reported date bounds, append-only, a newer determination reopening the clocks.
- Panel and queue labels, the Reporting tab ordering, the action outputs, the Automation outputs.
- The settings filter.
