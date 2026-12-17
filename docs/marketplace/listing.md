# Atlassian Marketplace listing: Nightround

The text for the listing form, kept here so it is reviewed like code. Every claim links to proof in this repository.

## Which app is listed

- **Listed app:** "Nightround", Forge app `c289e5e3-73b8-4bb5-a90a-f7df5669caf0`, in the Developer Space of the partner Vestiarion. It is built from the same `main` branch as the Codegeist entry.
- **Codegeist entry:** Forge app `7d76671e-1b94-44a5-a0b5-78e5950f669b`, distributed by installation link. It is not listed: Atlassian's docs say a listed app can no longer be shared from the developer console, and the judges' link must keep working through judging (to 3 Feb 2027).
- Both apps run the same code; only `app.id` differs at deploy time (`apps/forge/scripts/deploy-listing.sh`).

## Listing fields

**App name:** Nightround

**Tagline (max 80 characters):** Find the medical device complaints your support desk closed as ordinary tickets.

**Category:** IT & helpdesk; also Workflow, Security & compliance.

**Supported product:** Jira Service Management Cloud (Jira Cloud for the agent and MCP tools).

**Pricing:** Free.

**Summary (max 250 characters):**
Nightround reads every support request in Jira Service Management, quotes the sentence that makes it a complaint under ISO 13485, gates Resolve until someone decides, and goes back over closed requests to find the ones that were missed.

**Highlights (3, each with a screenshot):**

1. **The quote, not a score.** Each request in a protected project is triaged on arrival and whenever it changes. The panel shows the exact sentence that alleges a device deficiency, the ISO 13485 §3.4 category, harm signals, the device and its lot. Model output that is not an exact quote of the ticket is dropped.
   Screenshot: the "Complaint determination" panel on CORV-418.
2. **Nothing closes unevaluated.** A workflow validator refuses Resolve until a person records "complaint" or "not a complaint": one click for a routine request, the full form for a flagged one. A complaint gets its reporting clocks (FDA 21 CFR 803, EU MDR Art. 87) counted from day 0, and a reviewer records the reportability decision.
   Screenshot: the reporting clocks and the reportability form.
3. **The night round.** One button reviews the requests closed in the last 30, 90 or 365 days and lists the possible missed complaints, each with its quote, harm signals first. A reviewer reopens the ones that need a determination. Lots with 3 complaints in 30 days are flagged "Consider CAPA".
   Screenshot: the Night round page with findings.

**More details (long description):**

Most medical device complaints do not look like complaints. A customer asks how to refill a cartridge; three comments later a distributor writes that the cartridge leaked and the patient was admitted. Under ISO 13485:2016 and FDA 21 CFR 820 that request is a complaint, and closing it as a how-to question is an audit finding.

Nightround is built for the quality and support teams of medical device makers that run customer support in Jira Service Management.

- **Triage on every request**, rules first (the seven deficiency categories of ISO 13485 §3.4, harm signals, negation), then Forge LLM. Every quote must match the ticket word for word, and the model can never clear a request the rules saw harm in.
- **A Resolve gate** with a one-click fast path, a designated reviewer for flagged requests, and a safety net for workflows Jira does not let an app edit.
- **Reporting clocks** after a complaint determination: FDA 803.50 (30 days), 803.53 (5 work days), EU MDR Art. 87 (15, 10 and 2 days), each with its condition. A person records the reportability decision; Nightround files nothing.
- **The night round** over closed requests, with live progress, CSV export and reopen in bulk.
- **Devices and lots**: GS1 and HIBCC UDIs and free-text lots parsed from the request, looked up in Jira Assets, with complaint counts per lot.
- **Rovo agent "Complaint Auditor"**, 8 read-only actions that are also MCP tools for Claude, Cursor and other MCP clients, 3 open skills, and an Automation action.
- **Measured, in the open.** On a blind set of 30 tickets written before any rule, the deployed app found every complaint (100% recall) at a 16.7% false alarm rate. The sets, the method and every proof file are public: https://github.com/duongnq2798/nightround

**Runs on Atlassian.** No egress, no remote server, no outside model: Forge LLM, Forge SQL and the Forge key-value store only.

**Decision support.** Nightround is not validated software and makes no reporting decision. A company that uses it inside its quality system validates it for that use (ISO 13485:2016 §4.1.6).

## Links

- Documentation: https://github.com/duongnq2798/nightround#use-nightround-on-your-own-site
- Support: https://github.com/duongnq2798/nightround/issues
- Privacy policy: https://github.com/duongnq2798/nightround/blob/main/docs/privacy.md
- End user terms: Atlassian's standard Marketplace end user terms.
- Demo video: https://youtu.be/ZVhrakYph78

## Privacy and security tab

| Question | Answer |
|---|---|
| Does the app store end-user data outside the Atlassian product? | Only in Forge hosted storage (Forge SQL and KVS), inside Atlassian |
| Personal data stored | Atlassian account IDs of reviewers and decision-makers; short quotes (at most 300 characters) of request text |
| Personal data reporting | Yes, through the Personal data reporting API: every stored account ID is reported once every 7 days, and a closed account is erased from the app's storage by a daily run (replaced by a fixed marker in each record and in the determination issue property, removed from the reviewers) |
| Data residency | Forge hosted storage; the app is Runs on Atlassian eligible |
| Third parties or subprocessors | None; Forge LLM is operated by Atlassian |
| Egress | None |
| Logs | Issue keys, counts and error kinds; never ticket text |
| Data deletion | Forge deletes the app's data when the app is uninstalled |

## Marketplace security questionnaire

Submitted for review on 17 Dec 2026 in the approval ticket's Marketplace Security panel. Every answer is honest for a one-person partner; a "No" means the practice is not in place today.

Partner (34 of 34 answered):

| Topic | Answer |
|---|---|
| Company size; ever banned | 1 to 9 people; No |
| Endpoint protection; full disk encryption; patch management | Yes; No; No |
| Password manager; MFA on all accounts; MFA on source control | Yes; Yes; Yes |
| Logging | App event logs only |
| Pull requests required; peer approval | Yes; No (one person) |
| OWASP Top 10 reviewed; security testing in development; dependency checks | Yes; Yes; Yes |
| Key rotation | No (the app holds no keys or secrets) |
| Incident response plan | Yes, in [SECURITY.md](../../SECURITY.md) |
| Bug bounty; penetration testing; certifications; external audits | No; No; No; No |
| Scans | SCA (`npm audit` in CI) |
| Bug fix policy, notification templates, incident guide read; security contact named | Yes |

Partner - Extended (14 of 14 answered): Yes for testing before release, restricted access to logs and use of AI (Forge LLM only, decision support, no egress). No for formal policies, access reviews, incident plan drills, OS end-of-life process, infrastructure scans, backup encryption, BCP and DR tests, compliance assessments, supplier certifications and SBOM reviews.

Forge (22 of 22 answered):

| Question | Answer |
|---|---|
| User interactions; asUser() for user actions | Yes; Yes |
| Forge remote; web triggers; display conditions; egress | No; No; No; No |
| Permission checks before asApp() user-scoped work | Yes |
| Least privilege scopes | Yes |
| Sensitive data in logs | No |
| Input validation | Yes: zod schemas on every resolver, Rovo action and stored record; text rendered as text, never HTML; no URLs from user input |
| Dependency review | Yes |
| Collects Atlassian or third-party credentials; exposes secrets | No; No; No |
| Vulnerability scans | Yes, SCA |
| Bug fix policy, notification, incident guide, security contact | Yes |

Contacts: the partner's support address for all four roles. Vulnerabilities panel: no vulnerabilities found.
