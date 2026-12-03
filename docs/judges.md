# Judge path: from an empty site to the Lots tab

This page is for someone who has never seen Nightround. It takes you from the installation link to the Lots tab on a Jira Service Management site, one screen at a time.

Nightround finds medical device complaints that were closed as ordinary support tickets. It is decision support: it proposes, and a person decides.

**Target:** under 5 minutes from an empty site. **Measured total:** not measured yet.

Every time below reads "not measured yet" until the live run is timed. Nothing here is a promise of what a scan returns; the counts are what the demo data was written to hold.

## You need

- A Jira Service Management site where you are a site admin, with Rovo and Forge apps allowed.
- The installation link that came with the submission.

## The path

1. **Install the app.** Open the installation link, choose your site, and accept the install. Time: not measured yet.
2. **Open Nightround setup.** In Jira, open Apps, then Nightround setup. The Setup tab shows the wizard: five steps, with the first four run by one button. Time: not measured yet.
3. **Press "Set up the demo".** It creates the project Corvane Support (key CORV), loads 418 demo requests, sets up the devices, and attaches the Resolve gate. A line under the button says which step it is on, for example "Step 2 of 4: Loading demo data, 120 of 418". Keep the page open until it finishes. Time: not measured yet.
4. **Read the guide card.** When all four steps are done, the card "Your demo is ready" replaces the button and lists the next four screens. Below it, steps 1 to 3 show Done. Step 4, Resolve gate, may read "Incomplete" on a Jira Service Management site: the gate cannot be attached to Jira's own system workflow, and the safety net reopens a request resolved there without a determination. The demo is ready either way. If a step stops, the page names the step and gives Jira's message; fix what it says and press the button again. It skips the steps that are done and resumes a stopped load. Time: not measured yet.
5. **Open the Night round page.** In Corvane Support, open Queues, then Night round. Choose 365 days and press "Start night round". The demo data holds 412 closed requests, written to hide 7 complaints. Time: not measured yet.
6. **Open the first finding.** Each finding shows the quote behind it: the sentence in the request that raised the flag. Time: not measured yet.
7. **Open CORV-418 and record it.** Open the request itself: the main demo request, still open. The Nightround panel shows the triage suggestion, the quotes, the device and lot 2406A at 2 complaints in 30 days. Under "Record the determination", choose Complaint, check the prefilled answers, and save. Time: not measured yet.
8. **Open the Lots tab.** On the Night round page, choose Lots. Lot 2406A now has 3 complaints in 30 days and says "Consider CAPA". The flag prompts a person to look; it is not a CAPA decision. Time: not measured yet.

## If a step says "Jira is busy"

Jira rate-limits bulk work. During the demo load the page waits and tries again by itself, and shows "Jira asked us to slow down, continuing in N s". Leave the page open. If a message says "Jira is busy. Try again in a minute.", wait a minute and press the same button again. If the load stopped, "Set up the demo" or Resume carries on from the batches that are left; nothing is loaded twice.

## Clean up

On the Setup tab, "Remove demo data" takes the demo project off the site and deletes what Nightround holds for it. It tells you what goes to the Jira trash and what is deleted for good before you confirm.
