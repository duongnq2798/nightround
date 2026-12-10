# Judge path: from an empty site to the Lots tab

This page is for someone who has never seen Nightround. It takes you from the installation link to the Lots tab on a Jira Service Management site, one screen at a time.

Nightround finds medical device complaints that were closed as ordinary support tickets. It is decision support: it proposes, and a person decides.

**Target:** under 5 minutes from an empty site. **Measured:** the app's own waits add up to about 4 min 20 s on a clean run and about 6 minutes on a run where the demo load stopped once; the 5-minute target is met only on the clean run. On 10 December 2026 the whole path was walked again on a brand-new site with the production version, from the installation link: setup took 2 min 40 s and 2 min 24 s in two runs, and the round about 1 minute ([proof](superpowers/plans/2026-12-10-fresh-install-evidence/t4-judge-path.txt)).

The times below were measured on the development site on 3 and 4 December 2026, through an automated browser: they are the app's own waits, from the page load or the button press to the screen named. Your own reading and clicking come on top. Nothing here is a promise of what a scan returns; the counts are what the demo data was written to hold.

## You need

- A Jira Service Management site where you are a site admin, with Rovo and Forge apps allowed.
- The installation link that came with the submission.

## The path

1. **Install the app.** Open the installation link, choose your site, and accept the install. Time: under 30 s on a new site on 10 December 2026.
2. **Open Nightround setup.** In Jira, open Settings (the gear at the top right), then Marketplace apps; Nightround setup is listed under Apps in the left sidebar. The Apps entry in Jira's main sidebar does not list it, because it is an admin page. The Setup tab shows the wizard: five steps, with the first four run by one button. Time: about 15 s for the page to load.
3. **Press "Set up the demo".** It creates the project Corvane Support (key CORV), loads 418 demo requests, sets up the devices, and attaches the Resolve gate. If no complaint reviewer is named yet, it also makes you the reviewer, so that you can record the determination in step 7. A line under the button says which step it is on, for example "Step 2 of 4: Loading demo data, 120 of 418". Keep the page open until it finishes. Time: 2 min 30 s on a clean run; about 4 min 10 s of loading and setup on a busy computer, where the load also stopped once (see below).
4. **Read the guide card.** When all four steps are done, the card "Your demo is ready" replaces the button and lists the next four screens. Below it, steps 1 to 3 show Done. Step 4, Resolve gate, may read "Incomplete" on a Jira Service Management site: the gate cannot be attached to Jira's own system workflow, and the safety net reopens a request resolved there without a determination. The demo is ready either way. If a step stops, the page names the step and gives Jira's message; fix what it says and press the button again. It skips the steps that are done and resumes a stopped load. Resume, inside the Demo data step, finishes the load only: press "Set up the demo" afterwards for steps 3 and 4. Time: none, the card appears when the setup ends.
5. **Open the Night round page.** In Corvane Support, open Queues, then Night round. Choose 365 days and press "Start night round". The demo data holds 412 closed requests, written to hide 7 complaints. Time: about 10 s for the page to load, and 42 s for the round over 412 requests.
6. **Open the first finding.** Each finding shows the quote behind it: the sentence in the request that raised the flag. Time: none, the findings are listed when the round ends.
7. **Open CORV-418 and record it.** Open the request itself: the main demo request, still open. The Nightround panel shows the triage suggestion, the quotes, the device and lot 2406A at 2 complaints in 30 days. Under "Record the determination", choose Complaint, check the prefilled answers, and save. If the panel says "A complaint reviewer must decide." and shows no form, you are not a reviewer: on the Setup tab, under Settings, add yourself to Complaint reviewers (or save with nobody listed), then reload the request. Time: about 20 s for the request and its panel to load; the save answers within a few seconds.
8. **Open the Lots tab.** On the Night round page, choose Lots. Lot 2406A now has 3 complaints in 30 days and says "Consider CAPA". The flag prompts a person to look; it is not a CAPA decision. The lot line in the panel opens this tab directly. Time: about 14 s for the page to load.

## If a step says "Jira is busy"

Jira rate-limits bulk work. During the demo load the page waits and tries again by itself, and shows "Jira asked us to slow down, continuing in N s". Leave the page open. If a message says "Jira is busy. Try again in a minute.", wait a minute and press the same button again. If the load stopped, "Set up the demo" or Resume carries on from the batches that are left; nothing is loaded twice.

On a busy computer the load can also stop with "ACK timeout: no ACK received for "invoke" within 10000ms". That message comes from the connection between the page and Jira, not from Nightround: the page did not answer within 10 seconds. Close other heavy tabs or programs and press "Set up the demo" again; it carries on in the same way.

## Clean up

On the Setup tab, "Remove demo data" takes the demo project off the site and deletes what Nightround holds for it. It tells you what goes to the Jira trash and what is deleted for good before you confirm.
