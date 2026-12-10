# Nightround privacy policy

Last updated: 4 December 2026.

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
- **Reportability decisions.** For each decision a reviewer records: the issue key, the determination it answers, the regime (FDA or EU MDR), the outcome, the report date and reference or a rationale, and the Atlassian account ID (`decided_by`) and time of the reviewer. Rows are only added, never changed.
- **Triage results.** The suggestion and its quotes for a request's text, keyed by a hash of that text.
- **Devices and lots.** Device identifiers, lot numbers and complaint counts per lot.
- **Settings.** The protected project keys, the account IDs of designated reviewers, the night round window, the reporting regimes and the daily caps.
- **Health figures.** Daily counts of model calls and tokens, and error kinds (a class name and an HTTP status, never a message).

Nightround also writes two issue properties on the requests it triages, which hold its suggestion and the determination. They are stored in Jira itself, like any issue property.

Error kinds older than 30 days are deleted. Other records are kept so that a determination stays auditable. "Remove demo data" on the setup page deletes everything Nightround holds for the demo project, its reportability decisions included. When the app is uninstalled, Atlassian deals with its Forge storage under the Forge platform's data retention rules.

## Personal data

The only personal data Nightround stores is Atlassian account IDs, as listed above. It stores no names, email addresses or profile data. Ticket text can mention people, and the quotes Nightround stores come from that text. Nightround uses no analytics, no tracking and no cookies of its own, and shares no data with any third party.

## Decision support

Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

## Contact

Questions about this policy or the app go to the project's issue tracker: <https://github.com/duongnq2798/nightround/issues>.
