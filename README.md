<div align="center">

# Nightround

**Finds the medical device complaints your support desk closed as ordinary tickets, and stops new ones from closing unevaluated. A Forge app for Jira Service Management, with a Rovo agent, MCP tools and a CLI that all share one tested screening engine.**

[![CI](https://github.com/duongnq2798/nightround/actions/workflows/ci.yml/badge.svg)](https://github.com/duongnq2798/nightround/actions/workflows/ci.yml)
[![Status: production 3.0.0 on Forge](https://img.shields.io/badge/status-production%203.0.0%20on%20Forge-24532d?style=flat-square)](#status)
[![Decision support, not validated](https://img.shields.io/badge/decision%20support-not%20validated-6b7280?style=flat-square)](#limits-stated-plainly)
[![Forge spikes: 11 of 11 pass](https://img.shields.io/badge/Forge%20spikes-11%20of%2011%20pass-24532d?style=flat-square)](#proven-on-a-live-site-the-forge-spikes)
[![License: MIT](https://img.shields.io/badge/license-MIT-4f483f?style=flat-square)](LICENSE)

**[Watch the 4-minute demo](https://youtu.be/ZVhrakYph78)** · **[Use it on your own site](#use-nightround-on-your-own-site)** · **[Evaluate in 5 minutes](#how-to-evaluate-nightround-in-5-minutes)** · **[Status](#status)** · **[Tested, in numbers](#tested-in-numbers)** · **[Atlassian tech used](#atlassian-technology-used-and-how)** · **[Spike evidence](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md)** · **[Design spec](docs/superpowers/specs/2026-11-18-nightround-design.md)** · **[Limits](#limits-stated-plainly)**

<sub>Built for Codegeist 2026 · Apps for Specialized Industries · Forge (`nodejs24.x`) on Jira Service Management · Rovo agent, skills and `rovo:mcp` · Forge LLM (Claude Haiku) · Forge SQL, KVS and Realtime · Jira Assets · Automation actions · TypeScript packages and a CLI, MIT</sub>

</div>

> *Most medical device complaints don't look like complaints. They arrive as an ordinary support ticket, and get closed.*

A customer asks "How do I refill the cartridge?". Further down the thread, a distributor adds: "Per the clinic, the cartridge leaked and the patient was admitted with DKA." The agent answers the question and resolves the ticket. Under ISO 13485:2016 that ticket was a complaint: it alleges a deficiency in a device already on the market (§3.4). A manufacturer must evaluate and investigate each complaint and decide whether it has to be reported to a regulator (§8.2.2, §8.2.3). A ticket closed as a how-to question gets none of that.

Nightround reads the whole ticket, comments included, and flags it with the exact sentence that makes it a complaint. In a protected project, nobody can resolve a request until someone has recorded "complaint" or "not a complaint": one click for a routine ticket, a designated reviewer for a flagged one. A **night round** goes back over the requests already closed, lists the possible missed complaints with their quotes, and reopens the ones a reviewer picks.

> [!IMPORTANT]
> **What exists today, 12 Dec 2026.** Nightround runs in Forge's production environment as version 3.0.0, reported eligible for Runs on Atlassian ([proof](docs/superpowers/plans/2026-12-11-personal-data-evidence/p8-deploy-production.txt)), and is installed from an installation link. Version 3.0.0 adds personal data reporting for closed Atlassian accounts, which first ran on the development environment ([proof](docs/superpowers/plans/2026-12-11-personal-data-evidence/p6-dev-daily-run.txt)). On 10 Dec it was installed from that link on a brand-new Jira Service Management site and walked end to end, from the install to the Lots tab; the one blocker that walk found is fixed ([fresh-install proof](docs/superpowers/plans/2026-12-10-fresh-install-evidence/README.md)). A [4-minute live recording](https://youtu.be/ZVhrakYph78) shows the app working in Jira and Rovo. Everything in it was built and proven in steps: the engine, CLI and evaluation harness ([Plan 1](docs/superpowers/plans/2026-11-18-nightround-plan-1-handoff.md)), 11 platform spikes ([Plan 2](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md)), the determination gate ([Plan 3](docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md)), the night round, setup wizard and demo data ([Plan 4](docs/superpowers/plans/2026-12-01-nightround-plan-4-handoff.md)), the Rovo agent, MCP tools, skills and Automation action ([Plan 5](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence)), and the Health tab and one-button demo ([Plan 6](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/README.md)). On the blind set the deployed app reached 100% recall at a 16.7% false alarm rate. **It has no real users yet. If you handle medical device complaints in Jira Service Management, [we would like to hear from you](#early-users-wanted).**
>
> Nightround is **decision support**. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

**Website:** [nightround-app.vercel.app](https://nightround-app.vercel.app) (the rules engine runs in your browser; nothing is sent).

## Contents

- [Why this matters](#why-this-matters)
- [Nightround in 60 seconds](#nightround-in-60-seconds)
- [Use Nightround on your own site](#use-nightround-on-your-own-site)
- [Early users wanted](#early-users-wanted)
- [Try the engine now, without Jira](#try-the-engine-now-without-jira)
- [Tested, in numbers](#tested-in-numbers)
- [Status](#status)
- [How it works](#how-it-works)
- [Atlassian technology used, and how](#atlassian-technology-used-and-how)
- [Proven on a live site: the Forge spikes](#proven-on-a-live-site-the-forge-spikes)
- [How Nightround fits Codegeist 2026](#how-nightround-fits-codegeist-2026)
- [Safety, privacy and data](#safety-privacy-and-data)
- [Evaluation method](#evaluation-method)
- [For developers: one core, many surfaces](#for-developers-one-core-many-surfaces)
- [How to evaluate Nightround in 5 minutes](#how-to-evaluate-nightround-in-5-minutes)
- [For judges](#for-judges)
- [Where things are in this repository](#where-things-are-in-this-repository)
- [Development](#development)
- [Limits, stated plainly](#limits-stated-plainly)
- [Failure handling](#failure-handling)
- [The case against Nightround](#the-case-against-nightround)
- [Libraries, templates and AI-assisted code](#libraries-templates-and-ai-assisted-code)
- [License](#license)

## Why this matters

On 28 January 2026 the FDA issued a [warning letter to Beta Bionics, Inc.](https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/beta-bionics-inc-717927-01282026) (CMS #717927) about the iLet ACE Pump and the iLet Dosing Decision Software. Among its findings:

- Complaint data from June 2023 to June 2025 held over 500 complaints of leaking cartridges or connectors. 31 of them were closed without investigation, and 18 of those 31 reported hyperglycemic health effects.
- One event was handled as a "Case", closed on 5 June 2024 "without proper evaluation", and confirmed as a complaint only on 11 June 2025, a year later.
- The letter cites 21 CFR 820.198(a), the complaint-handling requirement, and Part 803, Medical Device Reporting.

The letter does not say how those reports reached the company, and Nightround does not claim it would have caught them. It shows the failure Nightround is built for: a report of a device problem with health effects, recorded somewhere and closed without the evaluation a complaint needs. Trade press covered the letter too ([MedTech Dive](https://www.medtechdive.com/news/fda-warns-beta-bionics-on-unreported-complaints-insulin-pump-changes/813225/)).

Since 2 February 2026, the FDA's Quality Management System Regulation ([21 CFR Part 820](https://www.ecfr.gov/current/title-21/chapter-I/subchapter-H/part-820)) incorporates ISO 13485:2016 by reference. So the standard Nightround is built around is now part of the U.S. requirements as well. Reporting adverse events to the FDA (Part 803) stays a separate obligation, and Nightround makes no reporting decision.

## Nightround in 60 seconds

- **Who it is for.** Medical device makers that run customer support in Jira Service Management, and the quality team that must evaluate every complaint. This is a hypothesis: Nightround has no users yet, and the first teams to try it shape what comes next ([early users wanted](#early-users-wanted)).
- **Job 1, the gate (Flow A).** Every request in a protected project needs a determination, "complaint" or "not a complaint", before anyone can resolve it. A Jira workflow validator enforces it. Routine tickets take one click (the fast path); flagged tickets go to a designated reviewer.
- **Job 2, the night round (Flow B).** A scan of the requests closed in the last 30, 90 or 365 days lists possible missed complaints, each with a quote and its source, harm signals first. A reviewer reopens the ones that need a determination.
- **Device and lot context.** UDIs (GS1 and HIBCC) and lot numbers parsed from the ticket, looked up in Jira Assets, with complaint counts per lot and a "Consider CAPA" flag at 3 complaints in 30 days.
- **One engine.** Rules first: the seven deficiency categories of ISO 13485 §3.4, harm signals, negation. Then Claude Haiku through Forge LLM. Every quote the model returns must be an exact substring of the ticket, and a safety floor keeps the model from clearing a ticket with a harm signal. The same packages run in the app, the CLI, the Rovo agent's actions, the MCP tools and the evaluation harness.
- **Stays on Atlassian.** Forge LLM, Forge SQL and KVS: no external server, no external model and no egress. `forge deploy` and `forge eligibility` report the deployed version eligible for Runs on Atlassian ([t9-eligibility](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t9-eligibility.txt), [t11-deploy](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t11-deploy.txt)).

The demo is built around one moment (Plan 4): on the fictional Corvane Medical project, Night round reviews 412 closed requests and finds the 7 missed complaints hidden among them, each with a quote, plus 4 harm mentions held for a person. The model judged those 4 unrelated to the device, and the model never clears harm on its own. The first live round on 2 Dec returned exactly that. It is a demo result on data written for the demo, not a measure of accuracy ([numbers](#tested-in-numbers)).

## Use Nightround on your own site

Nightround is not on the Atlassian Marketplace yet: a free listing was submitted on 11 Dec and is pending Atlassian approval. Until it is approved, it installs from a Forge installation link: [ask for one](https://github.com/duongnq2798/nightround/issues/new?title=Installation%20link&labels=question) and say which kind of site you will try it on. The app is free, and nothing leaves Atlassian ([Safety, privacy and data](#safety-privacy-and-data), [privacy notes](docs/privacy.md)).

**You need** a Jira Service Management Cloud site where you are a site admin. Nightround has been tried only on sites with Rovo turned on; Rovo is what the Complaint Auditor agent and the MCP tools run in.

**Try it on a test site first.** On a sandbox or a free site, press **Set up the demo** and follow [docs/judges.md](docs/judges.md): about 5 minutes from the install to the Lots tab, on a fictional company's 418 requests. **Remove demo data** on the same page takes it all off again.

**Then turn it on for one real project.** In Jira, open Settings (the gear), then Marketplace apps, then **Nightround setup** under Apps.

1. Under Settings, add your project key to **Protected projects**, add the people who decide on complaints to **Complaint reviewers**, and save. The **Daily LLM limit** is 300 calls a day by default.
2. **What changes at once.** In a protected project every new or changed request is triaged, and the **Complaint determination** panel shows on each one. A request resolved without a determination is reopened by the safety net, with an internal comment. Tell your support team before you save.
3. A **Resolve gate** card for the project appears. Press **Attach gate**: Resolve is then refused until someone records "complaint" or "not a complaint". **Run block check** proves it: it creates a test request in the project, tries every Done transition, and deletes the request. Workflows Jira does not let an app edit stay ungated; the card says which, and the safety net covers them.
4. In the project, open **Queues, then Night round**, choose **365 days** and press **Start night round**. It lists the closed requests that may be missed complaints, each with its quote. It reopens nothing on its own: a reviewer chooses. Each round reads up to 500 requests, and the site can run 3 rounds a day.
5. Optional: ask the **Complaint Auditor** in Rovo, connect Claude Code to the MCP tools ([how](#use-nightround-from-claude-code)), or add the Automation action to a rule ([recipes](examples/)).

**Before you uninstall**, press **Remove gate** on every project's gate card. A validator left behind keeps blocking Resolve after the app is gone ([fail-closed proof](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/fail-closed.txt)).

Nightround is decision support. If you use it inside your quality system, you must validate it for that use (ISO 13485:2016 §4.1.6), and it makes no reporting decision ([limits](#limits-stated-plainly)).

## Early users wanted

Nightround was built for the Codegeist 2026 hackathon, and it is meant to outlive it. It has been measured only on test sets written by AI, never on a real complaint queue, and the next step is a pilot with a team that handles medical device complaints.

- **If you run support or complaint handling for a device maker**, [open an issue](https://github.com/duongnq2798/nightround/issues/new?title=Pilot&labels=question) or start with the CLI on your own export: `npx nightround scan` runs locally and sends nothing anywhere ([try it](#try-the-engine-now-without-jira)). Tell us how many of its findings were real complaints and how many were noise; counts are enough, no ticket text.
- **If something breaks or reads wrong**, [file a bug](https://github.com/duongnq2798/nightround/issues/new?labels=bug). For a barrier that affects people with disabilities, use the `accessibility` label.
- **What comes next**, in this order: a pilot that measures recall and false alarms on a real team's closed tickets, with the blind set kept as the guard; a Marketplace listing, so a regulated company can install through its usual procurement; a night round over email and chat requests as well; and trend views per device and lot over time.

## Try the engine now, without Jira

The CLI runs the same rules engine the app will use, locally, on one ticket or on a help desk export. Nothing is sent anywhere. With Node.js 24 or later, from a clone:

```bash
npm ci
npm run build
```

Screen one ticket:

```bash
npx nightround screen --text "How do I stop the occlusion alarm? My glucose was 340."
```

```text
Verdict: likely (score 65)
Categories: performance
Harm signal: yes
Phrased as a how-to question: yes
  "My glucose was 340."
  "How do I stop the occlusion alarm?"
Rules 1.1.0. Decision support only.
```

Parse a UDI. The demo GTINs use GS1 prefix 952, the range GS1 reserves for examples:

```bash
npx nightround udi "(01)09520000123451(17)280531(10)2406A"
```

```text
GS1  di=09520000123451  lot=2406A  expiry=2028-05-31  valid
Lots: 2406A
```

Run a night round over a Jira CSV export ([the sample](examples/jira-export-sample.csv) has 6 closed tickets):

```bash
npx nightround scan examples/jira-export-sample.csv
```

```text
Reviewed 6 tickets · 2 possible missed complaints (1 with harm signals)
Report: nightround-report.html, nightround-report.json, nightround-report.csv
```

The two it flags, and the four it leaves alone:

| Ticket | Text | Result |
|---|---|---|
| CORV-102 | "Refill question", with a distributor's comment: "Per the clinic, the cartridge leaked and the patient was admitted with DKA." | **likely**, score 65, harm signal, performance; the quote comes from the comment |
| CORV-104 | "My patch falls off after one day, any tips?" | **possible**, score 25, durability; a how-to question that still alleges a deficiency |
| CORV-106 | "No leaks or alarms so far, everything works. Please send 3 boxes of cartridges." | not flagged: negation |
| CORV-105 | "Can I take the pump through airport security scanners?" | not flagged: a question with no alleged problem |
| CORV-101, CORV-103 | An invoice copy, a training session | not flagged |

Outputs above are from runs on 19 Nov 2026 (the scan's report path is shortened here). For other help desks, export to CSV and map the columns, for example `--map "id=Id,summary=Subject,text=Description,closed=Solved at"` ([CLI reference](packages/cli/README.md)).

## Tested, in numbers

Every figure was produced between 19 Nov and 10 Dec 2026 and none is rounded up. The last column gives the command that reproduces it, or the proof file of a live run.

| What | Figure | Source |
|---|---|---|
| Tests | **1,731 passing, 0 failing**, in 108 files, the Forge app's included | `npm run check`, 10 Dec ([proof](docs/superpowers/plans/2026-12-10-fresh-install-evidence/t8-tests.txt)) |
| Blind set, rules only | Recall **66.7%** (12/18), false alarm **25.0%** (3/12), precision 80.0%, recall on harm cases 87.5%. **Target: recall ≥ 90% and false alarm ≤ 20%. Not met.** | `npm run eval:blind` |
| Dev set, rules only (tuned on) | Recall 100% (10/10), false alarm 25.0% (2/8), precision 83.3% | `npm run eval:dev`; CI fails below 85% recall |
| Second dev set, rules only (tuned on) | Recall 91.7% (22/24), false alarm 18.8% (3/16), precision 88.0% | `npm run eval:dev2`; CI fails below 85% recall |
| Rules + Forge LLM, both dev sets plus one 6,162-character ticket | Recall 35/35, false alarm 5/24 (Claude Haiku 5.5, output budget 1,500 tokens) | [S7, run2](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md#s7-forge-llm-latency), on the demo site |
| **Rules + Forge LLM, deployed app, blind set** | Recall **100%**, false alarm **16.7%**, precision 90%, recall on harm cases 100%; 30 tickets, `claude-haiku-5-5`, p95 3.8 s per call. **Target: recall ≥ 90% and false alarm ≤ 20%. Met.** | [t13-measure-blind](docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-blind.txt), 30 Nov, aggregates only |
| Rules + Forge LLM, deployed app, dev set | Recall 100%, false alarm 12.5%, precision 90.9%, recall on harm cases 100%; 18 tickets, `claude-haiku-5-5` | [t13-measure-dev](docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-dev.txt), 30 Nov |
| Rules + Forge LLM, deployed app, second dev set | Recall 100%, false alarm 31.3%, precision 82.8%, recall on harm cases 100%; 40 tickets, `claude-haiku-5-5` | [t13-measure-dev2](docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-dev2.txt), 30 Nov |
| Rules + Forge LLM, deployed app, second dev set, measured again | Recall 100%, false alarm 31.3% (5 of 16: E08, E12, E25, E30, E31), precision 82.8%, recall on harm cases 100%; 40 tickets, 40 calls, run a5611149 | Admin page, Measurement, **Measure dev2**; [t10-measure-dev2](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-measure-dev2.txt) and [t10-dev2-analysis](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-dev2-analysis.txt), 2 Dec |
| Night round #1 on the Corvane demo data, 90 days (a demo result, not accuracy) | 412 closed requests reviewed, 2 already evaluated; 7 possible missed complaints (all 7 hidden complaints of the demo) plus 4 harm mentions held for a person (the 4 harm traps); 46.5 s (budget 120 s), 19 LLM calls (budget 30) | Queues, **Night round**, **Start night round**, then `forge logs -e development`; [t10-night-round](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-night-round.txt), 2 Dec |
| Night round #2, same data and window | The same 11 findings; 12.8 s, 0 LLM calls (the triage cache answered every request) | The same steps; [t10-second-run](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-second-run.txt), 2 Dec |
| Night round #3, 365 days, after 3 requests were reopened | 409 reviewed; 4 possible missed complaints plus 4 held harm mentions, 0 LLM calls; then the daily cap of 3 rounds showed and Start was disabled | Started by keyboard; [t11-a11y](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t11-a11y.txt), 2 Dec |
| Night round on 3 Dec, 90 days, after the fresh demo reload of Plan 5 (app 3.11.0) | 412 reviewed, 0 skipped, 2 already evaluated; the same 7 plus 4 held; 84 s (budget 120 s), 19 LLM calls (budget 30). The 84 s includes one Forge SQL platform error that the queue retried | Queues, **Night round**, **Start night round**, then `forge logs -e development`; [t13-night-round](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-night-round.txt), 3 Dec |
| Issue panel load, with the lot line (CORV-418) | Median **1,555 ms** over 5 warm reloads (max 1,809 ms). Budget: median ≤ 1,800 ms. **Passed** | Resource Timing in the Jira page; [t10-panel-perf](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-panel-perf.txt), 2 Dec |
| Night round page load | Median **1,503 ms** over 5 warm reloads (max 1,859 ms), on 3.11.0 with the light first call (R17); 1,648 ms over all 12 measured runs of three series. Budget: median ≤ 1,800 ms. **Passed**. On 3.4.0 (Plan 4) the warm median was 2,015 ms | Resource Timing in the Jira page; [t13-queue-perf](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-queue-perf.txt), 3 Dec |
| Forge LLM latency per ticket, async consumer | p50 3.5 s, p95 **5.2 s**, max 10.6 s; 59 tickets, 66 calls, 0 errors. Target: p95 under 10 s | [S7, run2](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md#s7-forge-llm-latency) |
| Forge LLM cost, upper bound | About $0.0028 per call. If the 300-calls-a-day cap were hit every day from 19 Nov 2026 to 3 Feb 2027: about $64. Target: $50 to $80 | [S7, cost line](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md#s7-forge-llm-latency) |
| Forge platform spikes | **11 of 11 PASS**, plus a fail-closed check after uninstall | [Spike results](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md) |

What these numbers mean:

- **The blind set is the honest number.** It was written before any rule existed, by an AI subagent that never saw the rules, from a scenario matrix modeled on FDA warning letters. It is locked with a hash ([`FROZEN.sha256`](eval/blind/FROZEN.sha256)), a test fails if it changes, and no rule is tuned on it. With 18 complaints in it, each case moves recall by 5.6 points.
- **Rules alone miss complaints told in plain words.** The design spec recorded 61.1% blind recall on 18 Nov, before the lexicon was extended on the second dev set; it is 66.7% now. That gap is why live triage always calls the LLM, while the cheaper rules-first path is kept for bulk scans only ([spec §15 item 9](docs/superpowers/specs/2026-11-18-nightround-design.md#15-amendments-to-the-first-version-18-nov)).
- **The LLM path meets the target on the blind set.** Run through the deployed app on `<demo-site>` on 30 Nov, rules plus Forge LLM found all 18 blind complaints at a 16.7% false alarm rate (2 of 12), against a target of at least 90% recall and at most 20% false alarms. It is one run of 30 cases, so each case moves recall by 5.6 points, and no rule, prompt or threshold was changed after it.
- **The LLM trades false alarms for recall on the second dev set.** There it found all 24 complaints where the rules alone found 22, and raised 5 false alarms where the rules raised 3 (31.3% against 18.8%). A false alarm costs a reviewer one look; a missed complaint is the failure Nightround exists to prevent.
- **Why the second dev set has 31.3% false alarms.** It was measured again on 2 Dec, with each false alarm's detail, and gave the same rate: 5 of 16 non-complaints, E08, E12, E25, E30 and E31. Two are the harm floor at work: the model judged the injury unrelated to the device, but a ticket with a harm signal is kept for a person, by design (spec §19 item 1). The other three are one case each: a third-party product's fault read as the device's, a self-described use error read as a usability allegation, and a how-to question read as a doubt about reliability. No rule or prompt was changed, because a rule fitted to single cases is tuning ([t10-dev2-analysis](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-dev2-analysis.txt)).
- **The night round numbers are demo results.** The Corvane data was written with 7 hidden complaints and 4 harm traps among 412 closed requests. Finding exactly those shows that the path works end to end on that data. It does not show that Nightround is accurate on real tickets.
- **Load times are measured from the Jira page.** Each figure runs from the start of the Forge iframe to the end of the app's first answer, read from Resource Timing, on one machine. On calm loads the night round page spent 608 to 1,061 ms before its first call (the bundle, the bridge and Jira's context token) and 817 to 1,694 ms on the call through Atlassian's gateway, so its median crosses 1,800 ms from one moment to the next. The budget was not moved.
- **Every set is synthetic.** All 88 cases were written by AI subagents; none is a real support ticket.

## Status

| Part | State | Evidence or date |
|---|---|---|
| `@nightround/udi`, `contract`, `screening` | **Shipped** in this repo, v0.1.0, MIT; not on npm | 779 tests (2 Dec, `npx vitest run packages`) |
| `nightround` CLI: `udi`, `screen`, `eval`, `scan` | **Shipped** | 117 tests, [README](packages/cli/README.md) |
| Evaluation sets and harness (blind, dev, dev2) | **Shipped** | [eval/README.md](eval/README.md) |
| JSON Schemas for the three issue properties | **Shipped** | [`packages/contract/schema/`](packages/contract/schema) |
| CI: lint, build, test, eval gates | **Shipped** | [`ci.yml`](.github/workflows/ci.yml) |
| Forge platform spikes S1 to S11 | **Done**, 19 Nov | [Results](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md) |
| Determination gate: validator, safety net, issue panel, live triage | **Shipped** on the development site, 30 Nov | [Plan 3 handoff](docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md) |
| Night round page, Realtime progress, Lots tab, CSV export, setup wizard, demo data | **Shipped** on the development site, 2 Dec (version 3.5.0). The page's load time is at its budget line, not passed | [Plan 4 handoff](docs/superpowers/plans/2026-12-01-nightround-plan-4-handoff.md) |
| Rovo agent, 8 actions and MCP tools, 3 skills, Automation action, examples | **Shipped** on the development site, 2 Dec (version 3.9.0) | [Plan 5 evidence](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence) |
| Health tab, "Set up the demo" and the judge guide, Runs on Atlassian check | **Shipped** on the development site, 3 Dec; version 3.16.0 on 4 Dec. Timed on 4 Dec: the app's own waits add up to about 4 min 20 s on a clean run, about 6 min when the demo load stopped once | [Plan 6 evidence](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/README.md) |
| Production deploy and installation link | **Shipped**: production 2.0.0 shared on 4 Dec; 2.1.0 and 2.2.0 on 10 Dec; 2.4.0 on 11 Dec; 3.0.0 on 12 Dec, which adds personal data reporting; each reported eligible for Runs on Atlassian | [t13-console](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/t13-console.txt), [t3-deploy-prod](docs/superpowers/plans/2026-12-10-fresh-install-evidence/t3-deploy-prod.txt), [t7-deploy-prod](docs/superpowers/plans/2026-12-10-fresh-install-evidence/t7-deploy-prod-rovo-plain-keys.txt), [c9-production](docs/superpowers/plans/2026-12-11-reporting-clocks-evidence/c9-app-rovo-production.txt), [p8-deploy-production](docs/superpowers/plans/2026-12-11-personal-data-evidence/p8-deploy-production.txt) |
| Fresh install on a brand-new site, judge path end to end | **Passed** on 10 Dec, on the second run, after fixing the blocker the first run found (no complaint reviewer on a fresh install). Setup took 2 min 40 s and 2 min 24 s | [Fresh-install evidence](docs/superpowers/plans/2026-12-10-fresh-install-evidence/README.md) |
| Demo video | **Published**: a live recording in Jira and Rovo, 4 min 04 s | [YouTube](https://youtu.be/ZVhrakYph78), [script](docs/submission/video-script.md) |
| Codegeist submission | **Submitted** on Devpost, 4 Dec; the deadline is 22 Dec 2026, 12:00 PT | [Draft](docs/submission/devpost-draft.md) |
| Public repository | **Public**, MIT | This repository |
| Atlassian Marketplace listing, npm publish | Listing **submitted** on 11 Dec as a free app, pending Atlassian approval; until it is approved, Nightround installs from a link. npm publish: not yet, planned after the contest ([early users wanted](#early-users-wanted)) | [l3-submitted](docs/superpowers/plans/2026-12-11-listing-evidence/l3-submitted.md) |

## How it works

### Flow A: the determination gate

```mermaid
flowchart LR
  A["Request created,<br/>commented or edited"] --> B[("Trigger and<br/>triage-queue:<br/>rules, then Haiku")]
  B --> C["Issue panel:<br/>quotes, categories,<br/>device, lot"]
  C -->|"unlikely,<br/>no harm"| D["Any agent:<br/>one click"]
  C -->|"possible, likely<br/>or harm"| E["Designated<br/>reviewer:<br/>full form"]
  D --> F["Determination in<br/>Forge SQL and an<br/>issue property"]
  E --> F
  F --> G{"Resolve"}
  G -->|"recorded"| H["Resolved"]
  G -->|"missing"| I["Blocked by<br/>the validator"]
```

- Triage runs on each new request and again whenever its content changes, so the determination at close time rests on the latest text. The gate itself is a Jira expression: it only checks that a determination exists.
- The full form records the outcome, the allegation quote, the deficiency categories, three adverse event facts (death, serious injury, malfunction: yes, no or unknown), day 0 with its source, and a rationale. Choosing **Complaint** with an adverse event fact of yes or unknown previews the nearest reporting deadline that has no condition. Once recorded, the panel shows **Reporting clocks**: the date each FDA (21 CFR 803.50(a), 803.53) and EU MDR (Art. 87(3), (4), (5)) deadline would fall on if the event is reportable, counted from day 0, with its status and any condition. Clocks that apply only under a condition (803.53 remedial action, the Art. 87(4) public health threat, Art. 87(5) for a serious injury alone) are listed with it but never set the nearest deadline or "overdue"; the remedial-action and threat clocks start when the need or threat becomes known, so their date is the earliest it can fall. A designated reviewer records the reportability decision per regime (reported, not reportable or not applicable) after a confirm step, append-only: **Change decision** records a newer one and the older stays in the history. Statuses use the reviewer's local date. The Night round page's **Reporting** tab lists the complaints with an open clock, nearest deadline first. Nightround does not decide whether a report is due.
- Forge SQL holds the determination, written append-only. The issue property is a copy for the validator, JQL and Automation to read, with a hash; the panel warns when the two disagree.

This is the validator's message, from spike S2 on the demo site. A Done transition without a determination returned 400; with one, the same transition returned 204:

<p align="center"><img src="docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s2-ui-block.png" alt="Jira's Mark as done dialog with a red banner: A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)." width="520"></p>

The gate expression, chosen in S3 because a presence-only check would let an unknown outcome through:

```text
['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')
```

### Flow B: the night round

```mermaid
flowchart LR
  A["Start night round:<br/>project and 30, 90 or 365 days"] --> B["JQL: requests closed<br/>in the window"]
  B --> C{"Determination<br/>already recorded?"}
  C -->|"yes"| D["Skip: already evaluated"]
  C -->|"no, or a fast path<br/>on a rules-only triage"| E[("scan-queue,<br/>batches of 50")]
  E --> F["Rules first; Haiku when<br/>flagged or harm"]
  F --> G["Finding cards stream in<br/>over Forge Realtime"]
  G --> H["Reviewer reopens for<br/>determination, or dismisses<br/>with a reason"]
```

- "Already evaluated" comes from the determination table in Forge SQL, not from JQL. A ticket closed on the fast path while the LLM was unavailable stays a candidate, and the night round gives it the LLM look it missed.
- Reopening moves the ticket back to an in-progress status and adds an internal comment, "Reopened by Night round #12: possible unevaluated complaint". Every finding can be exported as CSV with its handling status.
- Caps per installation: 300 LLM calls a day (shared with live triage), 500 tickets per scan, 3 scans a day. At the cap, Nightround switches to rules only and shows a "Rules only" badge.

### The per-ticket pipeline

The engine lives in [`packages/screening`](packages/screening). Each step below is in the [design spec, §5.1](docs/superpowers/specs/2026-11-18-nightround-design.md#51-per-ticket-pipeline).

1. **Normalize.** Join summary, description and every comment, keeping the source of each segment. The rules read the full text; only the copy sent to the LLM is cut at 6,000 characters ([`normalize.ts`](packages/screening/src/normalize.ts)).
2. **Rules.** A lexicon for the seven deficiency categories of ISO 13485 §3.4 (identity, quality, durability, reliability, usability, safety, performance). Separate harm signals: hospital or emergency care, DKA, hypo- or hyperglycemia, burns, seizures, rescue drugs, abnormal readings such as "glucose 320". Negation within five words, stopping at clause boundaries, so "no leaks so far" does not count. Phrases such as "the alarm didn't sound" count as a problem; "No alarms, everything works" does not. How-to questions get a flag and no penalty, because the Beta Bionics case was exactly a complaint closed as a support question ([`lexicon.ts`](packages/screening/src/lexicon.ts), [`rules.ts`](packages/screening/src/rules.ts), [`match.ts`](packages/screening/src/match.ts)).
3. **LLM.** Live triage always asks Claude Haiku for JSON: an assessment, categories, quotes with sources, adverse event facts and a rationale. The night round calls it only when the rules flag the ticket or see harm ([`llm.ts`](packages/screening/src/llm.ts), [`triage.ts`](packages/screening/src/triage.ts)).
4. **Anti-fabrication.** Any quote that is not an exact substring of its stated source is dropped. With no valid quote left, the rules' result stands ([`evidence.ts`](packages/screening/src/evidence.ts)).
5. **Merge with a safety floor.** A usable LLM verdict is the primary one, so the model can clear a false alarm. It can never go below `possible` when the rules found a harm signal, when the rules said `likely`, when a rules match sits in text the model did not see, or when the text tries to steer the model and the rules matched ([`merge.ts`](packages/screening/src/merge.ts)).

Each change to the lexicon or the prompt bumps `RULES_VERSION`, so cached results expire on their own.

### Device and lot context

[`packages/udi`](packages/udi) reads GS1 element strings with or without parentheses (GTIN check digit, expiry, lot, serial), HIBCC codes (mod 43 check character) and free-text lots such as "lot 2406A". The app looks each product and lot up in a Jira Assets schema, "Nightround Devices", that the setup wizard creates (S5). Where a site has no Assets workspace, the same `DeviceRegistry` interface falls back to tables in Forge SQL.

### Which identity writes

| Operation | Identity | Why |
|---|---|---|
| Write a determination, reopen a ticket | `asUser` | The audit trail must name the real decision-maker |
| Background triage, reading tickets in a scan | `asApp` | A queue consumer has no user |
| Safety net reopens a ticket | `asApp` | A trigger has no user; the comment says Nightround made it |
| Rovo and MCP actions | `asUser` | Results are filtered by JQL under the caller's permissions, so no one sees a ticket they cannot view |
| Jira Assets | `asUser`, from a click in the UI | `asApp` is reported to get 401 ([ECO-1808](https://jira.atlassian.com/browse/ECO-1808)); AQL reads as the app worked in S5, writes were not tried |

## Atlassian technology used, and how

| Technology | How Nightround uses it | Proven by |
|---|---|---|
| Forge, `nodejs24.x` | One app; the core packages bundle straight from the npm workspace | S9 |
| `jira:workflowValidator` and Jira expressions | The Resolve gate; costs 1 of the 10 expensive operations an expression may use | S2, S3 |
| Jira REST `POST /rest/api/3/workflows/update`, as the app | The setup wizard attaches the validator to every Done-category transition, "Cancel request" included, and reads it back | S2 |
| `jira:entityProperty` and JQL | Indexes `nightround-triage.verdict` and `nightround-determination.outcome`; matched within 0.6 s of the write | S4 |
| Issue properties | The public data contract read by the validator, JQL, Automation and outside tools | S3, S4, S11 |
| Triggers and Forge queue consumers | Live triage on created, commented and updated; the safety net; bulk scans | S7 (consumer) |
| Forge LLM | Picks the newest active Haiku from `list()` at runtime (`claude-haiku-5-5` on 19 and 30 Nov) | S7; Plan 3, live |
| Forge SQL | Determinations (append-only), the triage cache, LLM usage, night rounds and their findings, the lot index and the fallback device registry | Plans 3 and 4, live |
| Forge KVS | Settings: protected projects, reviewer list, the daily LLM limit, gate status, scan window, lot threshold; the wizard's progress and the app's own marks | Plans 3 and 4, live |
| Forge Realtime | Night round progress on a global channel, counts and the scan ID only; the page refetches the round, with 5-second polling as fallback | Plan 4, live |
| `jira:issuePanel` | "Complaint determination" panel | Plan 3, live |
| `jiraServiceManagement:queuePage` | "Night round" page beside the JSM queues | Plan 4, live |
| `jira:adminPage` | Setup wizard, reviewer list, diagnostics, **Remove gate** | S5 ran from an admin page |
| Jira Service Management templates | The wizard creates "Corvane Support" from `simplified-external-service-desk` | S1, S8; Plan 4, live |
| Jira Assets (AQL) | Product and Lot objects, created by the wizard as the user | S5; Plan 4, live |
| `rovo:agent` and actions | "Complaint Auditor" answers from determinations and findings, always with key and quote, through 8 `GET` actions that read Jira as the caller; it may quote a reporting clock's due date, always as a deadline if the event is reportable | S6; Plan 5, live |
| `rovo:skill` | 3 skills in the agentskills.io format; one SKILL.md serves Rovo and Claude Code | S10; Plan 5, live |
| `rovo:mcp` | 8 read-only tools for Claude, Cursor and other MCP clients, over OAuth | S6, S10; Plan 5, live |
| `automation:actionProvider` | The action "Check complaint determination"; later steps read `{{fetchedNightroundComplaint.outcome}}`, `.nextReportingDue` and `.reportingOverdue`, and any rule can read `{{issue.properties."nightround-determination".outcome}}` | S11; Plan 5, live |

Planned rows are named by the plan that builds them. A row with a spike number was run on the demo site on 19 Nov; "Plan 3, live" runs in the deployed app since 30 Nov ([evidence](docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence)), "Plan 4, live" since 2 Dec ([evidence](docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/README.md)), and "Plan 5, live" since 2 Dec as well ([evidence](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence)).

## Proven on a live site: the Forge spikes

Before writing the app, each platform feature it relies on was tried on a Forge demo site with a throwaway app, `apps/forge-probe`, which Plan 3 deleted; it stays in the git history. Every spike has a dated section in the [results](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md) and masked proof in the [evidence folder](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence): the site's hostname, cloud ID, account IDs and trigger URLs are never recorded.

| # | Question | Answer on 19 Nov | Proof |
|---|---|---|---|
| S1 | Does a demo site have Rovo Chat, an Assets workspace and a JSM template with a Resolve transition? | Yes, all three | [`probe-s1-site.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s1-site.txt) |
| S2 | Can the app attach the validator by REST and block Resolve? | Yes: 400 with the gate message without a determination, 204 with one. The system workflow `jira` cannot be edited, so it stays ungated and the safety net covers it | [`probe-s2-update.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s2-update.txt), [`probe-s2-block-test.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s2-block-test.txt) |
| S3 | Can a Jira expression read the determination property? | Yes; false for a missing property, an unknown outcome and a bare string | [`probe-s3-expression.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s3-expression.txt) |
| S4 | Does JQL work on indexed issue properties? | Yes, by search alias or `issue.property["nightround-triage"].verdict`, within 0.6 s | [`probe-s4-jql.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s4-jql.txt) |
| S5 | Can the admin page create and read Assets as the user? | Yes: schema, both types, the objects and the Lot-to-Product reference; every AQL read returned 1 | [`probe-s5-read.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s5-read.txt) |
| S6 | Do a Rovo agent and Claude Code (over `rovo:mcp`) call the same action? | Yes, both read the property as the user | [`s6-agent.png`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s6-agent.png), [`s6-mcp-call.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s6-mcp-call.txt) |
| S7 | Is Forge LLM fast enough in an async consumer? | p95 5.2 s per ticket, 0 API errors. It also found two parsing problems for Plan 3 to fix | [`probe-s7-report.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s7-report.txt) |
| S8 | Can the app create a JSM project and issues with properties in the create call? | Yes, single and bulk, as the user and as the app | [`probe-s8-create-issues.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s8-create-issues.txt) |
| S9 | Does `forge deploy` bundle the workspace packages? | Yes, with no extra build step | [`probe-s9-bundle.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/probe-s9-bundle.txt) |
| S10 | Does one SKILL.md work in Rovo and in Claude Code? | Yes, when `allowed-tools` lists the action keys and the MCP server | [`s10-claude-code.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s10-claude-code.txt), [`s10-rovo-both-names.png`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s10-rovo-both-names.png) |
| S11 | Does a Forge Automation action run in a JSM rule, and can rules read the property? | Yes, both | [`s11-audit.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s11-audit.txt), [`s11-smart-value.png`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s11-smart-value.png) |
| Fail-closed | What happens to the gate when the app is uninstalled? | Resolve stays blocked: Jira cannot find the validator. So the wizard's **Remove gate** must run first | [`fail-closed.txt`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/fail-closed.txt), [`fail-closed-blocked.png`](docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/fail-closed-blocked.png) |

S6, the Rovo agent reading a determination through the probe's action:

<p align="center"><img src="docs/superpowers/plans/2026-11-18-nightround-plan-2-evidence/s6-agent.png" alt="Rovo Chat answers: The determination outcome for issue key NRPB-15 is COMPLAINT. Summary: S6 agent check. Status: Open." width="400"></p>

## How Nightround fits Codegeist 2026

| Category | Fit |
|---|---|
| **Apps for Specialized Industries** (primary) | Built for one regulated industry and one clause: complaint handling under ISO 13485:2016 for medical device makers. The vocabulary, the gate message, the adverse event facts and the evaluation sets come from that domain |
| **Best app with Atlassian MCP** (bonus) | `rovo:mcp` exposes 8 read-only tools, and 3 open skills in the agentskills.io format tell outside agents how to use them. On 2 Dec, after a site admin turned the tools on and `/mcp` signed in, Claude Code listed all 8 tools, called `find-unevaluated-complaints`, `get-complaint-file` and `lot-complaint-summary` as the signed-in user, and ran a skill headless ([`t13-mcp-tools.txt`](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-mcp-tools.txt), [`t13-skills.txt`](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-skills.txt)) |
| **Best Agents** (also eligible) | The Rovo agent "Complaint Auditor" answers "Which closed requests in the last 90 days were never evaluated as complaints?" with keys and quotes, and never concludes on reporting obligations |

## Safety, privacy and data

- **Patient data stays small.** Nightround stores keys, dates and short quotes of at most 300 characters. It stores no names, addresses or phone numbers. When the app is uninstalled, Forge deletes its data.
- **Closed accounts are erased.** Once every 7 days Nightround reports the account IDs it stores through Atlassian's Personal data reporting API, and a daily run erases each account Atlassian says is closed ([privacy notes](docs/privacy.md#closed-accounts)).
- **No egress.** Forge LLM keeps ticket text inside Atlassian; there is no external model and no external server. A custom REST API through a web trigger was cut: the data contract, MCP and Automation cover integrations, and dynamic web triggers are not eligible for Runs on Atlassian ([spec §13](docs/superpowers/specs/2026-11-18-nightround-design.md#13-settled-decisions)).
- **Runs on Atlassian is guarded.** `apps/forge/test/runs-on-atlassian.test.ts` fails when the manifest declares egress, a remote, an endpoint, a web trigger or containers.
- **Permissions are respected.** Rovo and MCP actions run as the caller and filter every result with JQL under the caller's permissions.
- **Model output is checked.** Quotes that are not exact substrings are dropped. When a ticket's text tries to steer the model and the rules matched, the verdict cannot fall below `possible`.
- **The gate fails closed.** If the app is uninstalled with the validator still attached, Resolve stays blocked. The wizard's **Remove gate** takes it off every workflow it gated, and the admin guide says to run it first.
- **The gate never edits what it should not.** Workflows Jira marks as not editable, and workflows shared with another project, are not changed. The diagnostics panel lists them as "not gated", and the safety net reopens a ticket resolved there without a determination.
- **The CLI is local.** It neutralizes spreadsheet formulas in CSV output and escapes all ticket text in the HTML report.

## Evaluation method

The three sets and their rules are in [`eval/README.md`](eval/README.md).

| Set | Cases | Written | Use |
|---|---|---|---|
| `blind` | 30 (18 complaints, 12 not) | Before any rule, by an AI subagent that never saw the rules, from a scenario matrix modeled on FDA warning letters; locked with sha256 | Reported only; never tuned on, never a CI gate |
| `dev` | 18 (10, 8) | By the AI agent that built the rules, as it built them | Rules tuned on it; CI fails below 85% recall |
| `dev2` | 40 (24, 16) | After the rules, by an AI subagent that never saw the rules or the other sets, from a matrix of writing styles: agent shorthand, long threads, relayed reports, non-native English, complaints inside billing or shipping requests, hard negatives; labels checked by a second reviewer | Rules tuned on it; CI fails below 85% recall |

- A ticket is **flagged** when the engine says `likely` or `possible`.
- **Recall** is flagged complaints over all complaints. **False alarm rate** is flagged non-complaints over all non-complaints.
- A label is `complaint` when the ticket alleges a deficiency in a released device (ISO 13485:2016 §3.4), whatever its phrasing. Hypothetical questions, statements that the device works and harm unrelated to the device are not complaints.

`nightround eval` takes `--min-recall` and `--max-false-alarm`, so any team can gate its own CI on its own labeled tickets.

## For developers: one core, many surfaces

Every surface calls the same plain TypeScript packages, so there is no second copy of the logic to keep in step.

| Package | What it does |
|---|---|
| [`@nightround/udi`](packages/udi) | GS1 (with or without parentheses, GS separators, symbology prefixes) and HIBCC parsing with check characters; free-text lots. No dependencies |
| [`@nightround/contract`](packages/contract) | zod schemas, JSON Schemas and a canonical hash for `nightround-triage`, `nightround-determination` and `nightround-seed`, each with `schemaVersion` |
| [`@nightround/screening`](packages/screening) | Lexicon, negation, scoring, the LLM step, quote verification and the merge, with `llmPolicy: 'always' \| 'when-flagged'` |
| [`@nightround/cli`](packages/cli) | `nightround udi`, `screen`, `eval` and `scan` |

**The data contract** is how other tools integrate, without any endpoint of Nightround's own. Automation, ScriptRunner, an eQMS or a BI tool reads the issue properties through Jira's REST API, JQL or smart values:

```text
issue.property["nightround-triage"].verdict = likely
{{issue.properties."nightround-determination".outcome}}
```

Adding an optional field keeps `schemaVersion`; changing or removing one bumps it, and the app reads both versions for at least one release. The `hash` on a determination lets an outside tool detect a hand-edited property.

**MCP tools** (all `GET`, all as the caller): `find-unevaluated-complaints`, `get-complaint-file`, `lot-complaint-summary`, `get-night-round-results`, `screen-text`, `parse-udi`, `get-determination-status`, `list-reportability-pending`. `get-complaint-file`, `get-determination-status` and `list-reportability-pending` return the reporting `clocks` (regime, rule, due date, status, condition) and the current `reportability` decision per regime; `list-reportability-pending` lists every complaint with an open clock, whatever its age, nearest deadline with no condition first, as the Reporting tab does. Action and Automation dates are in UTC, and a clock with a condition carries `conditional: true`. A client connects with:

```bash
claude mcp add --transport http nightround https://mcp.atlassian.com/forge/<appId>
```

The server name `nightround` matters: tool names carry the Forge environment (`mcp__nightround__<action>_<environment>`), so the skills pre-approve the server, `mcp__nightround`, rather than single tool names (S6, S10).

**Skills**: `complaint-triage`, `night-round-review` and `lot-investigation`, in `apps/forge/skills/`, declared as `rovo:skill` for the agent and installable in Claude Code or any client that reads agentskills.io skills.

## Use Nightround from Claude Code

Three moves, the same ones the setup wizard's step 5 shows:

1. A site admin turns the tools on: in Atlassian Administration, open Connected apps, then Nightround, then Details, and under Tools, next to "Expose tools to MCP-compatible apps", select **Enable tools**.
2. Add the server, keeping the name `nightround`:

   ```bash
   claude mcp add --transport http nightround https://mcp.atlassian.com/forge/<appId>
   ```

   or copy [`examples/mcp/claude-code.mcp.json`](examples/mcp/claude-code.mcp.json) into your project's `.mcp.json`.
3. In Claude Code, run `/mcp` and sign in to Atlassian. The tools then run as you, with your Jira permissions.

For the skills, copy the folders in [`apps/forge/skills/`](apps/forge/skills) into `.claude/skills/`. They pre-approve the tools of a server named `nightround`. A headless run (`claude -p`) must also allow the Skill tool, for example `--allowedTools "mcp__nightround Skill"`; with `mcp__nightround` alone the skill is refused.

## How to evaluate Nightround in 5 minutes

You need Node.js 24 or later and git. No Atlassian site, no account, no key.

1. **Build** (from a clone):
   ```bash
   npm ci
   npm run build
   ```
2. **Screen a ticket and run a night round** on the sample export, as in [Try the engine now](#try-the-engine-now-without-jira):
   ```bash
   npx nightround screen --text "The cartridge leaked and the patient went to the ER"
   npx nightround scan examples/jira-export-sample.csv
   ```
   Open `nightround-report.html`.
3. **Check the honest number:**
   ```bash
   npm run eval:blind
   ```
   It prints the blind set's aggregates only (recall 66.7% on 19 Nov), never its cases.
4. **Run everything CI runs:** lint, build, 1,731 tests and both dev-set gates. The tests took 56 s on the builder's Windows machine on 10 Dec.
   ```bash
   npm run check
   ```
5. **Read the platform proof.** Open the [spike results](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md) and the two screenshots above.

## For judges

The Forge app on a Jira Service Management site: one button, "Set up the demo", creates the demo project and loads the data, then a guide card shows the four screens to open. The step-by-step path, from the installation link to the Lots tab, is in [docs/judges.md](docs/judges.md), with the time each screen took on the development site: setup 2 min 30 s on a clean run, the night round 42 s over 412 requests, about 4 min 20 s of waiting in all. On 10 Dec the same path was walked on a brand-new site from the installation link, and passed end to end on production 2.1.0 ([proof](docs/superpowers/plans/2026-12-10-fresh-install-evidence/t4-judge-path.txt)). To see it without installing anything, watch the [4-minute live recording](https://youtu.be/ZVhrakYph78).

## Where things are in this repository

```text
packages/udi/          UDI and lot parser
packages/contract/     issue property schemas, JSON Schema, hash
packages/screening/    the screening engine
packages/cli/          the nightround command
apps/forge/            the Forge app: triage, issue panel, Resolve gate, safety net, admin page (Plan 3);
                       night round page, setup wizard, Corvane demo data (Plan 4);
                       Rovo agent, 8 actions and MCP tools, Automation action (Plan 5);
                       Health tab, "Set up the demo" (Plan 6)
apps/forge/skills/     the 3 skills, for Rovo and Claude Code
eval/                  blind, dev and dev2 sets
examples/              help desk export samples (Jira, Zendesk, Freshdesk), Automation recipes, the MCP config
docs/superpowers/      design spec, plans, spike results and evidence
```

| Document | What is in it |
|---|---|
| [Design spec](docs/superpowers/specs/2026-11-18-nightround-design.md) | Goals, architecture, data model, engine, screens, demo data, error handling, schedule, settled decisions, verified Forge facts |
| [Plan 1](docs/superpowers/plans/2026-11-18-nightround-plan-1-foundation-engine.md) and its [handoff](docs/superpowers/plans/2026-11-18-nightround-plan-1-handoff.md) | The packages, CLI and eval harness |
| [Plan 2](docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md) and its [results](docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md) | Spikes S1 to S11 and what each decided |
| [Plan 3](docs/superpowers/plans/2026-11-30-nightround-plan-3-core-app.md) and its [handoff](docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md) | The Forge app's determination gate, its live proof and the LLM measurement |
| [Plan 4](docs/superpowers/plans/2026-12-01-nightround-plan-4-night-round.md) and its [handoff](docs/superpowers/plans/2026-12-01-nightround-plan-4-handoff.md) | The night round, the setup wizard and the Corvane demo data, with their live proof |
| [Plan 5](docs/superpowers/plans/2026-12-02-nightround-plan-5-rovo-mcp.md) and its [evidence](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence) | The Rovo agent, the actions and MCP tools, the skills and the Automation action, with their live proof |
| [Plan 6](docs/superpowers/plans/2026-12-03-nightround-plan-6-health-judge-path.md) and its [evidence](docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/README.md) | The Health tab, "Set up the demo", the judge guide and the production deploy |
| [Fresh-install evidence](docs/superpowers/plans/2026-12-10-fresh-install-evidence/README.md) | Production installed on a brand-new site from the link, the judge path walked twice, the blocker it found and its fix |
| [Privacy notes](docs/privacy.md) | What Nightround reads and stores, where it lives and who can see it |

## Development

Requires Node.js 24 or later.

| Command | What it does |
|---|---|
| `npm ci` | Installs the workspace |
| `npm run build` | Compiles every package (`tsc -b`) |
| `npm test` | Runs Vitest |
| `npm run lint` / `npm run format` | Biome check / fix |
| `npm run eval:dev`, `npm run eval:dev2` | Dev-set gates, recall ≥ 85% |
| `npm run eval:blind` | Blind-set aggregates, reported only |
| `npm run check` | All of the above except `eval:blind`; this is what CI runs |

CI runs `npm ci` and `npm run check` on Ubuntu with Node 24 on every push and pull request.

## Limits, stated plainly

- **Young, and not on the Marketplace.** The production version has been installed on one site so far, a brand-new site for the fresh-install check on 10 Dec; the app is also deployed to the builder's development site. No real team uses it yet. It installs from a link, not from the Atlassian Marketplace.
- **The night round page's load depends on Jira.** On 3 Dec its median was 1,503 ms against 1,800 ms, a pass, but single reloads lost up to 84 s before Jira itself started the app's frame, and one reload took 26 s while another process held the CPU ([t13-queue-perf](docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/t13-queue-perf.txt)). The budget measures from the frame's start.
- **Rules alone are below target on the blind set.** They reach 66.7% recall at a 25.0% false alarm rate, against a target of at least 90% and at most 20%. Live triage always calls Forge LLM, and with it the deployed app met the target (100% recall, 16.7% false alarms), in one run of 30 synthetic cases. With the LLM switched off or its daily limit reached, triage falls back to the rules alone and the panel says so.
- **Small, synthetic test sets.** 88 cases in all, written by AI subagents and modeled on public warning letters. They are not real support tickets, and 18 blind complaints make every percentage coarse.
- **English only.** The lexicon and the prompt read English tickets.
- **Not validated, not a reporting tool.** A company that uses Nightround inside its quality system must validate it for that use (ISO 13485:2016 §4.1.6). Nightround shows the dates FDA and EU MDR deadlines would fall on if an event is reportable, and records the decision a person makes; it never says whether an event is reportable and files nothing. It fills no eMDR, EUDAMED or MIR form, covers no other region (Health Canada, TGA, PMDA), computes no supplemental-report (803.56) clock and sends no reminder email. The 803.53 work-day count skips the 11 U.S. federal holidays, not one-off federal closures by executive order.
- **Some workflows cannot be gated.** Jira does not let any app edit the system workflow `jira`, and Nightround leaves shared workflows alone. Tickets there get the safety net, which reopens a ticket after it was resolved rather than blocking it, so the customer may already have been told it was resolved.
- **The gate outlives the app.** After an uninstall the validator fails closed and blocks Resolve until an admin removes it. **Remove gate** exists for that, but someone has to run it.
- **Two known LLM parsing faults, handled.** Haiku 5.5 counts reasoning tokens as output, and some replies end with a stray `,"`. S7 found both; the app gives each call 1,500 output tokens and its parser repairs that one damaged tail, with tests. The 88 tickets measured on 30 Nov had no fallback.
- **Cost figures are an upper bound.** Forge LLM bills in credits. The dollar figures use Haiku 4.5's published prices, and Haiku 5.5 lists half of Haiku 4.5's credits.
- **Demo dates.** The Jira API cannot backdate created and resolved dates, so on a fresh site every demo ticket carries the load date. Comments carry the story's timestamps.
- **The spikes ran on one site.** One Forge demo site, one JSM template; the Service Request Fulfilment transitions were gated by read-back, and the wizard's block check covers them on each install.

## Failure handling

Designed in [spec §9](docs/superpowers/specs/2026-11-18-nightround-design.md#9-error-handling) and built in Plans 3 to 6.

| Failure | What Nightround does |
|---|---|
| LLM error, timeout or daily cap reached | Rules-only result with a "Rules only" badge; the job retries up to 3 times |
| The validator cannot be attached | Safety net on; the panel shows "Gate not active"; the wizard guides manual attachment and offers **Verify** |
| Assets returns 401 or is missing | Device registry in Forge SQL; the reason appears in the diagnostics panel |
| A scan is interrupted | The scan resumes from its cursor; a unique key on scan and issue prevents duplicates; status `partial` |
| Jira returns 429 | Waits for `Retry-After` and requeues the job |
| Realtime disconnects | The page polls for progress every 5 seconds |
| The SQL record and the issue property disagree | The panel warns and lets a reviewer rewrite the determination |
| The app is uninstalled with the gate attached | Resolve stays blocked (proven); run **Remove gate** first |

## The case against Nightround

- **Another click on every ticket.** Even with the one-click fast path, support agents carry a step they did not have before. A team that already screens every ticket by hand may not want it.
- **False alarms cost reviewer time.** With the LLM, the blind set measured a 16.7% false alarm rate (30 Nov), about one non-complaint in six reaching a reviewer; on the second dev set it is 31.3%. Every false alarm costs a reviewer a read.
- **An LLM in a regulated process.** Quote checks and a safety floor narrow what the model can do, but a quality team still has to validate the whole tool for its use, and an auditor may ask for more than a hackathon project provides.
- **Admins can remove the gate.** A Jira admin can edit the workflow and take the validator off. Nightround makes closing a ticket without a determination hard, not impossible.
- **One builder, five weeks.** The engine and the app are tested, but only with demo data, on the development site and one fresh site; nothing has run on a real complaint queue. That is what the [pilot](#early-users-wanted) is for.

## Libraries, templates and AI-assisted code

| Part | Built with |
|---|---|
| Packages and CLI | TypeScript 7, zod 4, commander 15, csv-parse 7 |
| Tests and tooling | Vitest 5, Biome 2, `@types/node` 24 |
| Forge probe | `@forge/api`, `bridge`, `events`, `kvs`, `llm`, `react`, `resolver`, and `@forge/cli` 15.1.0 |
| CI | GitHub Actions, with `actions/checkout` and `actions/setup-node` v4 |

**AI-assisted code.** Nightround is built with Claude Code, Anthropic's AI coding agent, which wrote most of the code, tests and documentation, including this README. The builder decides what to build and when each pull request merges. Every commit so far carries a `Co-Authored-By: Claude` trailer. All three evaluation sets were written by AI agents; the blind and dev2 sets by separate subagents that never saw the rules. Each task of Plan 1, and Plan 2 as a whole, was reviewed by fresh AI reviewers. No human has audited the code. At runtime the app's only model is Claude Haiku through Forge LLM.

## License

[MIT](LICENSE). Demo data uses Corvane Medical, a fictional company, and GTINs from GS1's 952 prefix, which is reserved for examples.
