# Devpost submission draft: Nightround (Codegeist 2026)

Working draft of the Devpost fields. Every figure links to its proof in the repository; nothing here is rounded up. Fields marked **Needs** are not ready yet.

## Basics

- **Project name:** Nightround
- **Category:** Apps for Specialized Industries
- **Bonus prize:** Best app with Atlassian MCP
- **Elevator pitch (under 200 characters):** Finds the medical device complaints a support desk closed as ordinary tickets, and stops new ones from closing unevaluated. Forge, Rovo agent, MCP tools, one tested engine.
- **Built with:** forge, jira-service-management, rovo, mcp, forge-llm, forge-sql, forge-kvs, forge-realtime, jira-assets, jira-automation, typescript, react, node.js
- **Try it out:** the GitHub repository (public, MIT); **Needs:** the Forge installation link (production environment, distribution link from the developer console).
- **Video:** **Needs:** a public YouTube video under 5 minutes.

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

Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

### How we built it

One screening engine, in TypeScript packages, runs everywhere: in the Forge app, the CLI, the agent's actions, the MCP tools and the evaluation harness. Rules come first: the seven deficiency categories of ISO 13485 §3.4, harm signals and negation. Then Claude Haiku through Forge LLM reads the whole ticket. Every quote the model returns must be an exact substring of the ticket, and a safety floor keeps the model from clearing a ticket with a harm signal on its own.

The app stays on Atlassian: Forge LLM, Forge SQL and KVS, Forge Realtime for the night round's progress, Jira Assets for devices, Rovo for the agent and the MCP server. No external server, no external model.

Every live step left a masked proof file in the repository, and every number in the README links to its source.

### Challenges we ran into

- A night round must not leak what the reader cannot see. Every action reads Jira as the calling user, and every list, count and complaint file goes through a JQL search as that user first.
- The live run found four defects that unit tests could not: a cached triage result carried another request's quote times; the agent assembled a UDI from its parts instead of quoting it; the agent characterised a request from its summary when no triage existed; and the Automation form's Next button needed a UI Kit `Form`. Each was fixed test first and checked again live.
- Honest numbers. The rules alone reach 66.7% recall on the blind set, below the target, and the README says so. With Forge LLM the deployed app reached 100% recall at a 16.7% false alarm rate on the blind set, which meets the target, and the second dev set's 31.3% false alarm rate is reported with a cause for each.

### Accomplishments that we're proud of

- On the fictional Corvane Medical demo data, the first live night round reviewed 412 closed requests and listed the 7 hidden complaints, each with its quote, plus 4 harm mentions held for a person, in 46.5 s and 19 LLM calls. A demo result on data written for the demo, not a measure of accuracy.
- From Claude Code, after a site admin turned the tools on and `/mcp` signed in, the MCP tools answered as the signed-in user, and a skill ran headless.
- 1,631 tests, both dev-set gates in CI, and a blind set that is never tuned on.

### What we learned

Users and auditors trust a quote more than a score, so every finding carries the sentence behind it. The platform's limits, measured early in 11 spikes, shaped the design: Forge LLM latency, the resolver time limit, and how a Forge MCP server runs as the user.

### What's next for Nightround

A Health tab with the app's own figures, a guided judge path from an empty site to the full demo in under 5 minutes, and a check against Runs on Atlassian.

## Testing instructions for judges

**Needs:** the installation link and the walkthrough from Plan 6. Draft:

1. Install Nightround from the installation link on a Jira Service Management site with Rovo.
2. Open **Apps → Nightround setup** and run steps 1 to 4: create Corvane Support (CORV), load the demo data (about 7 minutes), set up devices, attach the gate.
3. Open **CORV → Queues → Night round** and press **Start night round**.
4. Open request CORV-418 to see the Complaint determination panel; record a determination.
5. Ask the Complaint Auditor in Rovo: "Which complaints are not evaluated yet?"
6. Optional: wizard step 5 connects Claude Code to the MCP tools.
