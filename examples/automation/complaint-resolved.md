# Note the determination when a request is resolved

A rule that writes the determination into the request's history when it is resolved, so an auditor reading the request sees it without opening Nightround.

1. Trigger: **Work item transitioned**, to **Resolved**.
2. Action: **Check complaint determination** (from Nightround), request key `{{issue.key}}`.
3. Condition: **Smart values condition**: `{{fetchedNightroundComplaint.outcome}}` does not equal `NONE`.
4. Action: **Comment on work item**, internal:

   `Resolved with a Nightround determination: {{fetchedNightroundComplaint.outcome}}, recorded {{fetchedNightroundComplaint.decidedAt}} on the {{fetchedNightroundComplaint.path}} path.`

With the Nightround gate attached, Resolve already waits for a determination; this rule records which one it was.
