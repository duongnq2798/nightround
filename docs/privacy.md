# Nightround privacy policy

Last updated: 11 December 2026.

Nightround is a Forge app for Jira Service Management. It helps a team find medical device complaints that were closed as ordinary support requests. This page says what data the app reads, what it stores, where that data lives, and who can see it.

## Where the data lives

Nightround runs entirely on Atlassian's Forge platform. It has no server of its own and sends no data outside Atlassian:

- The app declares no egress, no remote and no external endpoint. Atlassian reports it eligible for the Runs on Atlassian program.
- What it stores sits in the app's Forge storage (Forge SQL and the Forge key-value store) on the site where it is installed.
- To read a request's text it uses Forge LLM, the model service that Atlassian runs for Forge apps. It uses no outside AI provider.

The developer has no access to the data on your site. The developer sees only what Atlassian's developer console shows every Forge developer: invocation counts, and the app's own log lines. Nightround's log lines hold issue keys, counts and error kinds, never ticket text.

## What Nightround reads

On the projects an admin protects, Nightround reads Jira requests: summary, description and comments. It reads them to suggest whether a request may be a complaint, and to quote the sentence behind that suggestion. Its agent actions and MCP tools read Jira as the person who calls them, with that person's permissions.

## What Nightround stores

In the app's Forge storage on your site:

- **Determinations.** For each recorded determination: the issue key, the outcome, the quoted sentence, the deficiency categories, the adverse-event answers, day 0, an optional rationale, and the Atlassian account ID and time of the person who recorded it.
- **Night rounds and findings.** For each round: the project, the window, the account ID of the person who started it, and the counts. For each finding: the issue key, the quoted sentences, the categories and lots, the account ID that closed the request, and the account ID and reason of a person who dismissed the finding.
- **Reportability decisions.** For each decision a reviewer records: the issue key, the determination it answers, the regime (FDA or EU MDR), the outcome, the report date and reference or a rationale, and the Atlassian account ID (`decided_by`) and time of the reviewer. Rows are only added; the one change ever made is the erasure of a closed account (see [Closed accounts](#closed-accounts)).
- **Triage results.** The suggestion and its quotes for a request's text, keyed by a hash of that text.
- **Devices and lots.** Device identifiers, lot numbers and complaint counts per lot.
- **Settings.** The protected project keys, the account IDs of designated reviewers, the night round window, the reporting regimes and the daily caps.
- **Health figures.** Daily counts of model calls and tokens, and error kinds (a class name and an HTTP status, never a message).

Nightround also writes two issue properties on the requests it triages, which hold its suggestion and the determination. They are stored in Jira itself, like any issue property.

Error kinds older than 30 days are deleted. Other records are kept so that a determination stays auditable. "Remove demo data" on the setup page deletes everything Nightround holds for the demo project, its reportability decisions included. When the app is uninstalled, Atlassian deals with its Forge storage under the Forge platform's data retention rules.

## Personal data

The only personal data Nightround stores is Atlassian account IDs, as listed above. It stores no names, email addresses or profile data. Ticket text can mention people, and the quotes Nightround stores come from that text. Nightround uses no analytics, no tracking and no cookies of its own, and shares no data with any third party.

## Closed accounts

Once every 7 days Nightround reports every Atlassian account ID it stores to Atlassian, through the Personal data reporting API, with the last time it wrote each one. When Atlassian is busy or does not answer, the next daily run goes on from that request; a request it refuses as invalid or unauthorized is skipped, shown in the admin Health tab, and sent in the next cycle. The 7 days start once every request has been answered or skipped. For an account Atlassian says is closed, Nightround erases what it holds: the account leaves the designated reviewers, and in every record that names it (a determination, a night round, a finding, a reportability decision) the account ID is replaced by the fixed marker `erased-account`, and so is the recorder named in the determination issue property Nightround wrote on each of those requests in Jira. Nothing else in the record or the property changes, so the audit trail keeps what was decided and when, without the person; the app shows "a deleted account" where it named them. This is the only change ever made to a determination or a reportability decision. The erasure runs every day until it is done, request by request. When the app cannot reach a request's determination property (the request was deleted, or the app may not see it), only that request's determination records wait and are tried again every day; the rest of the account is erased at once, and 28 days after the first such request the waiting records are erased anyway. The account ID `unknown` is never reported. The run's log lines and the admin Health tab hold counts, times and HTTP status codes only, never an account ID or an issue key.

## Decision support

Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

## Contact

Questions about this policy or the app go to the project's issue tracker: <https://github.com/duongnq2798/nightround/issues>.
