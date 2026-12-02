# Remind the team about reportability assessments

A scheduled rule that comments on complaints still waiting for a person to assess whether they are reportable. Nightround draws no conclusion about reporting obligations; this rule only reminds people.

1. Trigger: **Scheduled**, every weekday at 09:00, with the JQL `nightroundOutcome = COMPLAINT AND statusCategory != Done`.
2. Action: **Check complaint determination** (from Nightround), request key `{{issue.key}}`.
3. Condition: **Smart values condition**: `{{fetchedNightroundComplaint.reportabilityNeeded}}` equals `true`.
4. Action: **Comment on work item**, internal:

   `Nightround: this complaint has an adverse-event fact of YES or UNKNOWN. A person must assess whether it is reportable. Day 0 was {{fetchedNightroundComplaint.daysSinceDayZero}} days ago.`

`nightroundOutcome` is the JQL field Nightround indexes from each request's determination.
