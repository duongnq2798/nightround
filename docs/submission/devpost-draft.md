# Devpost submission draft: Nightround (Codegeist 2026)

Working copy of the Devpost fields. The Devpost project "Nightround" was saved as a draft on 4 Dec 2026 and is now submitted; Devpost allows edits until the deadline, 22 Dec 2026, 12:00 pm Pacific Time. Every figure links to its proof in the repository; nothing here is rounded up. Fields marked **Needs** are not ready yet.

## Basics

- **Project name:** Nightround
- **Category:** Apps for Specialized Industries
- **Bonus prize:** Best app with Atlassian MCP. The Devpost form takes one bonus prize; the rules allow one bonus prize win per submission.
- **Best Marketplace published app Bonus Prize URL** (an optional field of its own): the Marketplace review ticket ECOHELP-196013, added on 12 Dec 2026 ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-11-listing-evidence/l4-devpost-marketplace-url.md)).
- **Elevator pitch (under 200 characters):** Finds the medical device complaints a support desk closed as ordinary tickets, and stops new ones from closing unevaluated. Forge, Rovo agent, MCP tools, one tested engine.
- **Built with:** forge, jira-service-management, rovo, mcp, forge-llm, forge-sql, forge-kvs, forge-realtime, jira-assets, jira-automation, typescript, react, node.js
- **Try it out:** the GitHub repository (public, MIT), https://github.com/duongnq2798/nightround, and the Forge installation link for Jira: production environment, version 2.0.0, shared with anyone from the developer console's Distribution page on 4 Dec ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t13-console.txt)). The link carries a signature, so it is copied from the console into the Devpost field and not stored in the repository.
- **Video:** https://youtu.be/ZVhrakYph78 (4 min 04 s, a live screen recording in Jira; script in `video-script.md`).

## About the project

### Inspiration

Most medical device complaints do not look like complaints. They arrive as an ordinary support ticket, often a how-to question, and somewhere in the thread a customer or a distributor mentions that the device failed and a patient was harmed. The agent answers the question and resolves the ticket. Under ISO 13485:2016 (§3.4) that ticket was a complaint, and the manufacturer had to evaluate it and decide whether to report it to a regulator.

On 28 January 2026 the FDA sent a warning letter to Beta Bionics, Inc. (CMS #717927). Among its findings: complaints of leaking cartridges closed without investigation, and one event handled as a "Case", closed without proper evaluation, and confirmed as a complaint a year later. Nightround is built for that failure: a report of a device problem recorded somewhere and closed without the evaluation a complaint needs. It does not claim it would have caught those reports.

### What it does

- **The gate.** In a protected Jira Service Management project, nobody can resolve a request until someone records "complaint" or "not a complaint". A routine ticket takes one click; a flagged one goes to a designated reviewer. A Jira workflow validator enforces it, and a safety net reopens a request resolved through a path the validator does not cover.
- **The night round.** A scan of the requests closed in the last 30, 90 or 365 days lists the possible missed complaints, each with the exact sentence behind it, harm first. A reviewer reopens the ones that need a determination, or dismisses one with a reason, and the dismissal carries forward while the ticket's text is unchanged.
- **Device and lot context.** UDIs (GS1 and HIBCC) and lot numbers parsed from the ticket, looked up in Jira Assets, with complaint counts per lot and a "Consider CAPA" flag.
- **Complaint Auditor, a Rovo agent.** It answers audit questions ("Which complaints are not evaluated yet?", "What do we know about lot 2406A?") from the recorded determinations and findings, always with request keys and quotes, and it leaves the reportability decision to a person.
- **MCP tools and skills.** The same 8 read-only actions are MCP tools, so Claude Code and other MCP clients can call them as the signed-in user, with that user's Jira permissions. Three open skills in the agentskills.io format tell an outside agent how to use them.
- **An Automation action.** "Check complaint determination" lets any Automation rule branch on the outcome.
- **A Health tab.** The admin page shows the app's own figures: today's model calls and night rounds against their caps, the last 7 days, why triage ran on the rules alone, the latest night rounds and the latest error kinds. No ticket text.
- **One button for the demo.** "Set up the demo" creates the fictional Corvane Support project, loads 418 requests, sets up the devices and attaches the gate, then a guide card lists the four screens to open.

Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

### How we built it

One screening engine, in TypeScript packages, runs everywhere: in the Forge app, the CLI, the agent's actions, the MCP tools and the evaluation harness. Rules come first: the seven deficiency categories of ISO 13485 §3.4, harm signals and negation. Then Claude Haiku through Forge LLM reads the whole ticket. Every quote the model returns must be an exact substring of the ticket, and a safety floor keeps the model from clearing a ticket with a harm signal on its own.

The app stays on Atlassian: Forge LLM, Forge SQL and KVS, Forge Realtime for the night round's progress, Jira Assets for devices, Rovo for the agent and the MCP server. No external server, no external model, no egress. Every deploy since 3.12.0, and production 2.0.0, is reported eligible for Runs on Atlassian, and a test fails the build if the manifest ever declares egress, a remote or an endpoint ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t13-prod-eligibility.txt)).

Every live step left a masked proof file in the repository, and every number in the README links to its source.

### Challenges we ran into

- A night round must not leak what the reader cannot see. Every action reads Jira as the calling user, and every list, count and complaint file goes through a JQL search as that user first.
- The live run found four defects that unit tests could not: a cached triage result carried another request's quote times; the agent assembled a UDI from its parts instead of quoting it; the agent characterised a request from its summary when no triage existed; and the Automation form's Next button needed a UI Kit `Form`. Each was fixed test first and checked again live.
- Honest numbers. The rules alone reach 66.7% recall on the blind set, below the target, and the README says so. With Forge LLM the deployed app reached 100% recall at a 16.7% false alarm rate on the blind set, which meets the target, and the second dev set's 31.3% false alarm rate is reported with a cause for each.

### Accomplishments that we're proud of

- On the fictional Corvane Medical demo data, a night round reviews 412 closed requests and lists the 7 hidden complaints, each with its quote, plus 4 harm mentions held for a person: 46.5 s and 19 LLM calls on the first live run, 42 s and 18 LLM calls on 4 Dec ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t11-judge-path.txt)). A demo result on data written for the demo, not a measure of accuracy.
- A judge goes from an empty site to the Lots tab with about 4 min 20 s of waiting on a clean run: the demo setup takes 2 min 30 s (418 requests loaded 3 batches at a time, against 6.8 min one by one), the round 42 s, and each page loads in 10 to 20 s. On a computer starved of CPU the load stopped once and Resume finished it; that run is published too ([judge guide](https://github.com/duongnq2798/nightround/blob/main/docs/judges.md)).
- A dismissed finding carries forward while the ticket's text is unchanged: the second round on 3 Dec took 12.0 s and 0 LLM calls, with the same 7 + 4 ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-night-round.txt)).
- From Claude Code, after a site admin turned the tools on and `/mcp` signed in, the MCP tools answered as the signed-in user, and a skill ran headless.
- 1,728 tests, both dev-set gates in CI, and a blind set that is never tuned on ([proof](https://github.com/duongnq2798/nightround/blob/main/docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t12-tests.txt)).

### What we learned

Users and auditors trust a quote more than a score, so every finding carries the sentence behind it. The platform's limits, measured early in 11 spikes, shaped the design: Forge LLM latency, the resolver time limit, and how a Forge MCP server runs as the user.

### What's next for Nightround

- **A pilot with a real complaint-handling team**, to measure recall and false alarms on their own closed tickets instead of written test sets, with the blind set kept as the guard.
- **Personal data reporting and a Marketplace listing**, so a regulated company can install Nightround through its usual procurement.
- **More intake channels:** the same engine already reads Zendesk and Freshdesk exports through the CLI; a night round over email and chat requests in Jira Service Management is next.
- **Trend views per device and lot over time**, built on the counts the Lots tab already keeps, to support a CAPA decision without making it.

## Testing instructions for judges

The full guide, with the time each screen took on the development site, is [docs/judges.md](https://github.com/duongnq2798/nightround/blob/main/docs/judges.md).

1. Open the installation link on a Jira Service Management site with Rovo, where you are a site admin, choose the site and install.
2. In Jira, open **Settings (the gear), then Marketplace apps**; **Nightround setup** is under Apps in the left sidebar. Press **Set up the demo**. It creates Corvane Support (CORV), loads 418 demo requests, sets up the devices, attaches the gate and, if no complaint reviewer is named yet, makes you the reviewer: about 2 min 30 s. Keep the page open. Step 4 may read "Incomplete" on Jira Service Management; the demo is ready either way.
3. In Corvane Support, open **Queues, then Night round**, choose **365 days** and press **Start night round** (about 42 s). It lists about 7 possible missed complaints (the LLM can add a borderline one) and 4 harm mentions held for a person, each with its quote.
4. Open **CORV-418**, open **Complaint determination**, choose **Complaint**, check the prefilled answers and press **Record determination**.
5. Click the panel's lot line: the **Lots** tab shows lot 2406A at 3 complaints in 30 days and "Consider CAPA".
6. Ask the Complaint Auditor in Rovo: "Which complaints are not evaluated yet?"
7. Optional: the admin page's **Health** tab shows the app's own figures, and wizard step 5 connects Claude Code to the MCP tools.

## Additional info (for judges and organizers, not public)

Saved in the Devpost draft on 4 Dec 2026. Left for the builder: country of residence, the installation link, the two self-ratings and the three eligibility statements.

- **Submitter type:** Individual. **Organization:** N/A. **Started:** November 18, 2026 (first commit). **New or existing:** New.
- **App ID:** `ari:cloud:ecosystem::app/7d76671e-1b94-44a5-a0b5-78e5950f669b`.
- **Category:** Apps for Specialized Industries. **Bonus prize:** Best app with Atlassian MCP. **Best Marketplace published app Bonus Prize URL:** the review ticket ECOHELP-196013 (since 12 Dec 2026).

### How the project meets the main technology requirement

Nightround is a Forge app (Node.js 24 runtime, Custom UI and UI Kit) for Jira Service Management, Jira and Rovo. Nothing runs outside Atlassian: no egress, no remote, and production 2.0.0 is reported eligible for Runs on Atlassian.

- Jira Service Management: a queue page (`jiraServiceManagement:queuePage`) hosts the Night round page, which reviews closed requests and reopens the ones a reviewer picks. The demo creates a service project with 418 requests.
- Jira: an issue panel (`jira:issuePanel`) shows the triage suggestion with its quotes and records the determination; a workflow validator (`jira:workflowValidator`) blocks Resolve until a determination exists; issue triggers run triage and a safety net; entity properties index the results for JQL; an admin page (`jira:adminPage`) holds the setup wizard and the Health tab.
- Rovo: an agent, Complaint Auditor (`rovo:agent`), with 8 read-only actions (`action`) and 3 skills (`rovo:skill`).
- Atlassian MCP: the same actions are exposed through a Forge MCP server (`rovo:mcp`), so Claude Code and other MCP clients call them as the signed-in user, with that user's Jira permissions.
- Jira Automation: an action provider (`automation:actionProvider`) lets a rule branch on a request's determination.
- Jira Assets: device models and lots are written to and read from an Assets schema.
- Forge platform: Forge LLM (Claude Haiku) reads the whole ticket, Forge SQL and the key-value store hold determinations and findings, async events run the night round, and Forge Realtime streams its progress to the page.

### Why this category

Nightround is built for one regulated industry: medical devices. Under ISO 13485:2016 (section 3.4) and FDA 21 CFR 820, every report of a device problem is a complaint that must be evaluated, and a complaint closed as an ordinary support ticket is a finding in an audit or an FDA warning letter (Beta Bionics, January 2026). The app encodes that domain knowledge: the seven deficiency categories of ISO 13485, harm signals, adverse-event questions, day 0 for reportability, UDI and lot parsing (GS1 and HIBCC), and a CAPA prompt per lot. Its users are complaint handlers, quality and regulatory staff, which is the Specialized Industries brief: expert context for experts.

### Experience building with Forge

What worked well: one TypeScript engine runs unchanged in the issue panel, the triggers, the Rovo actions, the MCP server and a local CLI, so every surface gives the same answer and one test suite covers them all. Forge SQL, the key-value store, Realtime and Forge LLM let the whole app stay on Atlassian with no server of our own, and the Rovo action modules became MCP tools with almost no extra code. `forge logs` and the developer console made every live step checkable.

What we struggled with: we measured the platform's limits early, in 11 spikes, and designed around them: Forge LLM latency against the resolver time limit (triage runs in an async consumer), the 25-second resolver budget for a 412-request scan (it runs as a queue job that resumes from a cursor), and how an MCP server runs as the calling user. On Jira Service Management an app cannot attach a validator to the system workflow, so a safety-net trigger reopens a request resolved there without a determination. Bulk issue creation interleaves keys when calls run in parallel, and the Custom UI bridge can time out after 10 s on a busy browser.

What we would improve: a documented way to gate JSM's system workflow, a longer or configurable bridge timeout, Forge LLM usage figures per app in the console, and a sandbox site that can be reset to empty in one step for repeatable demo timing.

### AI tools used

Claude Code (Anthropic) as the main pair programmer: design, plans, code, tests, reviews and the live checks on the development site, with every live step saved as proof in the repository. ChatGPT, Gemini and Grok for early research on the rules and the competition, which Claude then checked. Inside the app, Forge LLM (Claude Haiku) reads each ticket, behind rules that run first and a safety floor that keeps the model from clearing a harm signal on its own.
