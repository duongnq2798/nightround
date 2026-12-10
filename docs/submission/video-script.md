# Demo video script

Length 4 min 04 s. Published at https://youtu.be/ZVhrakYph78 on 10 December 2026. It replaces the first video (4 min 33 s), which mixed screenshots and cards.

Every scene between the opening cards and the closing card is a live screen recording of Nightround running inside Jira, recorded on 10 December 2026. Scenes 3 to 8 and 10 are on a fresh free test site that had never run the app, using the production version; scene 9 is on the development site, because Rovo is not on the free plan. The Jira display name was set to "Demo Reviewer" for the recording. Browser chrome and site addresses are cropped or blurred. The demo data is fictional (Corvane Medical).

Narration: ElevenLabs, voice Eric, model eleven_v3. Background music: Eleven Music.

## Scene 1

**Screen:** Title card

**Narration:** This is Nightround, a Forge app for Jira Service Management. It finds medical device complaints that were closed as ordinary support tickets. Everything after this card is the app running live, in Jira.

## Scene 2

**Screen:** Card: the FDA warning letter to Beta Bionics, Inc. (28 January 2026, CMS #717927) and ISO 13485:2016 section 3.4

**Narration:** In January 2026, the FDA sent a warning letter to the insulin pump maker Beta Bionics. Among its findings: complaints closed without investigation, and one event handled as a case, closed, and confirmed as a complaint a year later. Under ISO 13485, a ticket that reports a device failure is a complaint, whatever it was filed as.

## Scene 3

**Screen:** Live, fresh test site: Nightround setup, Set up the demo, progress, then the guide card "Your demo is ready" (the wait is sped up)

**Narration:** On a fresh site, a Jira admin opens Nightround setup and presses one button. Set up the demo creates the fictional Corvane Support project, loads four hundred and eighteen requests, sets up the devices, attaches the gate, and names the admin as complaint reviewer. When it is done, a guide card lists the next four screens.

## Scene 4

**Screen:** Live, fresh test site: CORV-414, Resolve refused by the workflow validator

**Narration:** First, the gate. In a protected project, nobody can resolve a request until a complaint determination is recorded. Here an agent tries to resolve a pump alarm ticket, and Jira refuses: a designated reviewer must decide first. Where a workflow cannot be gated, a safety net reopens the request instead.

## Scene 5

**Screen:** Live, fresh test site: night round over 365 days, progress strip, result (412 reviewed in 46.5 s, 7 possible missed complaints, 4 harm mentions held), findings with quotes

**Narration:** Then the night round. It reviews every request closed in the last thirty, ninety or three hundred and sixty five days. Rules come first. Then Claude Haiku, through Forge LLM, reads the whole ticket. Here it reviews four hundred and twelve closed requests in under a minute, and lists the possible missed complaints, plus harm mentions held for a person. Each finding shows the exact sentence behind it.

## Scene 6

**Screen:** Live, fresh test site: the Dismiss form on a finding, a reason is required

**Narration:** A reviewer reopens the ones that need a determination, or dismisses one with a reason. A dismissal carries forward while the ticket's text is unchanged, so the next round costs no model calls.

## Scene 7

**Screen:** Live, fresh test site: CORV-418, the Complaint determination panel, Complaint recorded

**Narration:** On the request itself, the panel shows the suggestion and its quotes, the device and the lot parsed from the ticket, and the determination form. The person decides: complaint or not, and the adverse event questions. The decision is recorded with who made it, and when.

## Scene 8

**Screen:** Live, fresh test site: the lot link, the Lots tab, lot 2406A with Consider CAPA

**Narration:** The lot line opens the Lots tab. Lot 2406A now has three complaints in thirty days, so Nightround says: consider CAPA. It prompts a person to look. It does not make the CAPA decision.

## Scene 9

**Screen:** Live, development site (the free test site has no Rovo): Complaint Auditor answers "What do we know about lot 2406A?"

**Narration:** For audits, Complaint Auditor is a Rovo agent. Ask what we know about lot 2406A, and it answers from the recorded determinations: the three complaints on the lot, each with its request key and quote. Whether they are reportable stays with a person.

## Scene 10

**Screen:** Live, fresh test site: the Health tab

**Narration:** The Health tab shows the app's own figures: model calls and night rounds against their daily caps, and the latest error kinds. Never ticket text. The same eight read-only actions are also MCP tools for Claude Code, and everything runs on Atlassian, with no external server.

## Scene 11

**Screen:** Closing card: the measured results

**Narration:** The rules alone reach sixty seven percent recall on a blind set we never tune on. With Forge LLM, one hundred percent recall, at a sixteen point seven percent false alarm rate. Nightround is decision support. It files nothing with any regulator. It makes sure no complaint is closed without someone deciding.
