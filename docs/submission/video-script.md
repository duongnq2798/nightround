# Demo video script

Length 4 min 33 s. Narration: ElevenLabs, voice Eric, model eleven_v3. Background music: Eleven Music. Screens: the development site on 4 December 2026, unless a scene says otherwise. The account name visible in Jira is blurred. The demo data is fictional (Corvane Medical).

## Scene 1

**Screen:** Title card

**Narration:** This is Nightround. A Forge app for Jira Service Management that finds medical device complaints closed as ordinary support tickets.

## Scene 2

**Screen:** Card: the FDA warning letter to Beta Bionics, Inc. (28 January 2026, CMS #717927) and ISO 13485:2016 §3.4

**Narration:** In January 2026, the FDA sent a warning letter to the insulin pump maker Beta Bionics. Among its findings: complaints of leaking cartridges closed without investigation, and one event handled as a case, closed, and confirmed as a complaint a year later. Under ISO 13485, a ticket that reports a device failure is a complaint, whatever it was filed as. Nightround is built for that failure.

## Scene 3

**Screen:** Nightround setup: the guide card, then the Health tab

**Narration:** A judge starts on the app's admin page. One button, Set up the demo, creates the fictional Corvane Support project, loads four hundred and eighteen requests, sets up the devices, and attaches the gate. A guide card then lists the four screens to open. The Health tab shows the app's own figures: model calls and night rounds against their daily caps, and the latest error kinds. Never ticket text.

## Scene 4

**Screen:** The workflow validator blocking Resolve (live test, 18 Nov 2026)

**Narration:** First, the gate. In a protected project, nobody can resolve a request until someone records complaint, or not a complaint. A routine ticket takes one click. A flagged one goes to a designated reviewer. A workflow validator enforces it, and if a request is resolved through a path the validator does not cover, a safety net reopens it.

## Scene 5

**Screen:** Night round #1 (412 reviewed, 7 possible missed complaints, 4 harm mentions held), then the findings with their quotes

**Narration:** Then the night round. It reviews the requests closed in the last thirty, ninety or three hundred and sixty five days. Rules come first. Then Claude Haiku, through Forge LLM, reads the whole ticket. On the demo data it reviews four hundred and twelve closed requests in about forty seconds, and lists seven possible missed complaints, plus four harm mentions held for a person. Each finding shows the exact sentence behind it, harm first, and every quote must be an exact substring of the ticket.

## Scene 6

**Screen:** The dismiss form on a finding: a reason is required

**Narration:** A reviewer reopens the ones that need a determination, or dismisses one with a reason. A dismissal carries forward while the ticket's text is unchanged, so the next round costs zero model calls.

## Scene 7

**Screen:** CORV-418, then its Complaint determination panel

**Narration:** On the request itself, the panel shows the suggestion and its quotes, the device and the lot parsed from the ticket, and the determination form. The person decides: complaint or not, and the adverse event questions. The decision is recorded with who made it, and when.

## Scene 8

**Screen:** Lots tab: lot 2406A, 3 complaints in 30 days, Consider CAPA

**Narration:** The Lots tab counts complaints per device lot. Lot 2406A now has three complaints in thirty days, so Nightround says: consider CAPA. It prompts a person to look. It does not make the CAPA decision.

## Scene 9

**Screen:** Rovo: Complaint Auditor answers "What do we know about lot 2406A?"

**Narration:** For audits, Complaint Auditor is a Rovo agent. Ask which complaints are not evaluated yet, or what we know about lot 2406A, and it answers from the recorded determinations and findings, always with request keys and quotes. The reportability decision stays with a person.

## Scene 10

**Screen:** Claude Code calling get-complaint-file (condensed from the 2 Dec 2026 transcript)

**Narration:** The same eight read-only actions are MCP tools. From Claude Code, they answer as the signed-in user, with that user's Jira permissions, and three open skills tell an outside agent how to use them. An Automation action, Check complaint determination, lets any rule branch on the outcome.

## Scene 11

**Screen:** Deploy log: production 2.0.0 eligible for Runs on Atlassian; the measured results

**Narration:** Everything stays on Atlassian: Forge LLM, Forge SQL, Realtime, Assets and Rovo. No external server and no egress, and every deploy is eligible for Runs on Atlassian. The numbers are published as they are: the rules alone reach sixty seven percent recall on a blind set we never tune on. With Forge LLM, one hundred percent recall, at a sixteen point seven percent false alarm rate.

## Scene 12

**Screen:** Closing card

**Narration:** Nightround is decision support. It does not replace the person responsible for complaint handling, and it files nothing with any regulator. It makes sure no complaint is closed without someone deciding.
