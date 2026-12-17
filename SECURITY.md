# Security policy

Nightround is a Forge app for Jira Service Management. It runs on Atlassian: no remote backend, no web triggers, no egress. Its data lives only in Forge hosted storage (Forge SQL and the key-value store) and in Jira issue properties. The only model it calls is Forge LLM, which Atlassian operates.

## Report a vulnerability

Use GitHub private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue for a security problem.

Reports found through Atlassian (the Atlassian Marketplace Security project, or the Marketplace bug bounty) are handled the same way as reports made here.

You will get an answer within 2 business days.

## What happens after a report

Severity follows the CVSS score, and fixes meet the cloud due dates of Atlassian's [Security Bug Fix Policy](https://developer.atlassian.com/platform/marketplace/security-bugfix-policy/), counted from the day the report is made or triaged:

| Severity | CVSS | Fixed within |
|---|---|---|
| Critical | 9.0 and above | 10 days |
| High | 7.0 to 8.9 | 4 weeks |
| Medium | 4.0 to 6.9 | 12 weeks |
| Low | below 4.0 | 25 weeks |

Every fix lands through a pull request that passes CI, then deploys to production with `forge deploy`. Forge upgrades installed sites to a minor version on its own. A fix that needs new permissions is a major version, and site admins accept it.

For a critical or high vulnerability, customers are told what is affected and what to do, using Atlassian's [vulnerability notification template](https://developer.atlassian.com/platform/marketplace/app-vulnerability-notification-template/).

## Security incidents

A security incident is any actual or suspected unauthorized access to, use, disclosure, change or destruction of end user data that Nightround holds, a compromise of the app, or an issue that materially degrades Atlassian systems. The response follows Atlassian's [app security incident management guidelines](https://developer.atlassian.com/platform/marketplace/app-security-incident-management-guidelines/):

1. **Investigate.** Find the root cause from the Forge logs, the code and the deployment history. Establish whether end user data was exposed, since when, and for which sites.
2. **Notify Atlassian within 24 hours.** Raise a P1 security incident ticket in the Developer and Marketplace Support portal on ecosystem.atlassian.net, with the scope, the data affected, the containment taken and a contact. Send an update at least every 6 hours until the incident is contained.
3. **Contain.** Deploy a fix or roll back to the last good version. If needed, ask Atlassian to hide the listing while the fix is made.
4. **Remediate.** Remove the root cause and add a regression test that would have caught it.
5. **Notify customers.** Where possible within 72 hours of identifying the incident, using Atlassian's [incident communication template](https://developer.atlassian.com/platform/marketplace/app-security-incident-communication-template/), and as required by law in each affected jurisdiction.
6. **Review.** Confirm the incident is resolved, write down what was learned, update this policy, and send the review to Atlassian on the same ticket.

## How the code is kept safe

- Every account that can change the code, the app or the listing (GitHub, Atlassian, Google, Vercel) uses two-step verification.
- All changes reach `main` through pull requests. CI runs the type check, lint, a content security policy check, the unit tests, the evaluation suites and a dependency audit (`npm audit` on runtime dependencies, failing on high or critical findings).
- Inputs from the UI, Rovo actions and stored records are validated with schemas before use. Jira data is read with the caller's permissions where the action belongs to the caller. Reviewer-only actions check the reviewer list that a Jira administrator sets, and the setup page checks the Jira administer permission.
- The app holds no credentials or API keys. Forge handles authentication.
- Logs carry issue keys, counts and error kinds, never ticket text, names or account IDs.
- Personal data: every stored Atlassian account ID is reported to Atlassian's personal data reporting API, and closed accounts are erased by a daily run. See [docs/privacy.md](docs/privacy.md).

## Supported versions

Only the latest production version is supported. Forge moves installed sites to it.
