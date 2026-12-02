# Check one request by hand

A manual rule that shows the Nightround determination of the request it runs on.

1. In Jira, open **Project settings**, then **Automation**, then **Create rule**.
2. Trigger: **Manual trigger from work item**.
3. Action: **Check complaint determination** (from Nightround). Leave the request key as `{{issue.key}}`.
4. Action: **Log action**, with the message:

   `Nightround: {{fetchedNightroundComplaint.outcome}}, reportability needed: {{fetchedNightroundComplaint.reportabilityNeeded}}, {{fetchedNightroundComplaint.daysSinceDayZero}} days since day 0, path {{fetchedNightroundComplaint.path}}`

5. Name the rule "Nightround check" and turn it on. Run it from a request's **Automation** menu, then read the line in the rule's audit log.

The outcome is `COMPLAINT`, `NOT_COMPLAINT`, or `NONE` when no one recorded a determination. A request the rule actor cannot view stops the rule with a message in the audit log.
