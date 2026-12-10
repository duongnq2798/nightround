# Nightround: detailed design

*Spec dated 18 Nov 2026. The idea and the reasons for choosing it are in the Codegeist 2026 idea-decision report under `reports/`. The technical basis is `technical_feasibility.md` and the domain basis is `complaint_vigilance.md`, both in the subfolder of `research_notes/` named after that report. Originally written in Vietnamese, with technical names kept in English.*

## 1. Goals and success measures

**Goal:** first prize in the *Apps for Specialized Industries* category of Codegeist 2026, plus the *Best app with Atlassian MCP* bonus. The entry also stays eligible for *Best Agents*.

**Constraints:**
- One person, software only, more than 60 hours a week. Claude Code covers every skill.
- Deadline 22 Dec 2026 12:00 PT, which is 23 Dec 03:00 Vietnam time. Planned submission: 20 Dec.
- The app must install through a Forge installation link on the judges' demo site (Enterprise Jira, JSM, Confluence and Rovo) and keep running until judging ends (~3 Feb 2027).

**Success measures:**
1. A judge installs the app on an empty site, runs the wizard, loads the demo data and walks the whole demo flow alone in under 5 minutes, without asking anyone.
2. The 10-second moment is identical on the judges' site and in the video: review 412 closed requests and find the 7 missed complaints, each with a quote, plus 4 mentions of harm that the model judged unrelated to the device, held for a person to confirm. Harm is never cleared by the model alone (§15). The counts stated are the ones the live scan returns (§19).
3. The blind test set reaches recall ≥ 90% and a false alarm rate ≤ 20%. The real numbers are published, even when they fall short of the target.
4. Forge LLM cost from now until judging ends stays within $50–80.

**Positioning:** *"Most medical device complaints don't look like complaints. They arrive as an ordinary support ticket, and get closed."* The app is **decision support** only: it is not validated software, it does not replace the responsible person, and it does not file reports with regulators.

## 2. Scope

**In scope:**
1. **Determination gate:** every request in a protected project needs a "complaint or not a complaint" determination before anyone can Resolve it.
2. **Night round (retrospective review):** scan the requests closed in the last N days, list possible missed complaints with evidence, then bulk-reopen them for evaluation.
3. **Device and lot context:** read UDIs (GS1, HIBCC) and lot numbers in the ticket, look them up in Jira Assets, and count complaint clusters per lot.
4. **Rovo agent "Complaint Auditor"** and **`rovo:mcp`** with 4 read-only tools.

**Out of scope** (to avoid overlapping with Vigil and Fair Reply, and to meet the deadline):
- ~~No full FDA/EU reporting deadline calculation. The app only shows "Reportability assessment needed" and the number of days since day 0.~~ **Amended 11 Dec 2026** by [Reporting clocks and the reportability record](2026-12-11-nightround-reporting-clocks.md): Nightround now computes the dates FDA and EU MDR deadlines would fall on if an event is reportable, and a reviewer records the reportability decision. It still files nothing and decides nothing.
- No report filing, no Part 11 electronic signatures, no CAPA (only a "Consider CAPA" flag).
- No module on the customer portal.
- No Teamwork Graph, no external servers and no external LLMs.
- English tickets only.

## 3. Architecture

A single Forge app on the `nodejs24.x` runtime. All UI is Custom UI (React + Atlaskit, following the Atlassian Design System), with one exception: the config form of each Automation action is UI Kit (`render: native`), the form S11 proved. Custom UI was not tried there (§17, S11).

### 3.1 Modules

| Module | Proposed key | Role |
|---|---|---|
| `jira:issuePanel` | `nightround-panel` ("Complaint determination") | Triage suggestion, evidence, device and lot, determination form |
| `jiraServiceManagement:queuePage` | `nightround-queue` ("Night round") | Run the retrospective review, view results, bulk reopen, Lots tab, CSV export |
| `jira:adminPage` | `nightround-setup` ("Nightround setup") | Setup wizard, reviewer list, diagnostics panel, cost meter |
| `jira:workflowValidator` | `nightround-gate` | Jira expression; blocks Resolve when the determination is missing |
| `jira:entityProperty` | `nightround-triage-index`, `nightround-determination-index` | One module per property; search aliases `nightroundVerdict` and `nightroundOutcome` (§18) |
| `trigger` | `on-issue-created` (`avi:jira:created:issue`) | Pushes a triage job onto the queue |
| `trigger` | `on-issue-updated` (`avi:jira:updated:issue`) | Safety net: reopens a ticket resolved without a determination. Also pushes a live triage job when the summary or description changed (§5.1 step 4) |
| `trigger` | `on-issue-commented` (`avi:jira:commented:issue`) | Pushes a live triage job when a new comment changes the ticket content (§5.1 step 4) |
| `consumer` | `triage-queue`, `scan-queue` | Triages each ticket; scans in batches of 50 tickets, at most 900 seconds per job |
| `rovo:agent` | `complaint-auditor` | Q&A agent |
| `action` ×8 | see §8 and §14.3 | All `GET` |
| `rovo:skill` ×3 | see §14.4 | Skills in the agentskills.io format, attached to `complaint-auditor` |
| `rovo:mcp` | `nightround-mcp` | Exposes the 8 actions to Claude, Cursor and other MCP clients |
| `automation:actionProvider` | `nightround-automation` | Kept (§17, S11): Automation actions for rules; each action ships a UI Kit config form |
| `sql`, `llm`, KVS, Forge Realtime | n/a | Storage, Haiku, configuration, progress push |

### 3.2 Which identity writes

| Operation | Identity | Reason |
|---|---|---|
| Write a determination, reopen a ticket, comment on reopen | `asUser` | The audit trail must name the actual decision-maker |
| Background triage, reading tickets during a scan | `asApp` | An async consumer has no user |
| Safety net reopens a ticket and comments | `asApp` | A trigger has no user; the comment states that Nightround made it |
| All Assets calls | `asUser`, only from a click in the UI | `asApp` gets 401 ([ECO-1808](https://jira.atlassian.com/browse/ECO-1808)). On the demo site, AQL reads as the app returned 200 (§17, S5); the rule stays until writes are checked |
| Rovo and MCP actions | `asUser` | MCP blocks `asApp`; the caller's view permissions must be respected |
| Loading demo data | `asUser` (the admin who clicks) | Avoids missing-permission errors for the app user in the JSM project |

### 3.3 Code structure

- `packages/`: plain TypeScript with no Forge dependency, shared by the app, the CLI and the eval harness (§14.6).
  - `udi`: UDI and lot number parser.
  - `contract`: vocabulary, issue property schemas, determination validation, hashing.
  - `screening`: the classifier (lexicon, negation, scoring, result merging, quote verification).
  - `cli`: the `nightround` command.
- `apps/forge/`: the Forge app.
  - `src/domain/`: app-specific logic, such as the cost cap.
  - `src/infra/`: adapters for Jira, JSM, Assets (`DeviceRegistry`), SQL, KVS, LLM, Realtime.
  - `src/handlers/`: resolvers, triggers, consumers, actions.
  - `static/app/`: Custom UI, one Vite build per resource (`panel`, `admin`) (§18).
  - `fixtures/`: demo data (JSON) and a generator for routine tickets.
  - `skills/`: SKILL.md files for `rovo:skill` and external agents. They live inside the app folder, because `rovo:skill` reads `source.dir` only inside the app folder (§17, S10).
- `eval/`: the blind test set and the two dev sets (`dev`, `dev2`).

## 4. Data model

**Principle:** Forge SQL is the source of truth, written append-only. Issue properties are only a copy for the validator and JQL to read. The panel compares the hashes on both sides; on a mismatch it shows "Determination record mismatch".

### 4.1 Issue properties

| Key | Contents |
|---|---|
| `nightround-triage` | `schemaVersion`, `verdict` (`likely` / `possible` / `unlikely`), `score` 0–100, `harmSignal` (bool), `howTo` (bool), `categories[]`, `evidence[]` of `{quote, source, author, at}`, `ae` (3 adverse event facts suggested by the LLM; may be `null`), parsed `udis[]` and `lots[]`, `rulesVersion`, `model`, `mode` (`hybrid` / `rules-only`), `at` |
| `nightround-determination` | `schemaVersion`, `outcome` (`COMPLAINT` / `NOT_COMPLAINT`), `path` (`fast` / `reviewer`), `decidedBy`, `decidedAt`, `recordId`, `hash` |
| `nightround-seed` | Only on demo data: `{schemaVersion, id, historical}` |

The official schemas for the three properties live in `packages/contract` (§14.5).

`nightround-index` indexes `nightround-triage.verdict` and `nightround-determination.outcome` for JQL.

### 4.2 Forge SQL tables

| Table | Main columns |
|---|---|
| `determination` | `id`, `issue_key`, `outcome`, `allegation_quote`, `categories` (JSON), `ae_death`, `ae_serious_injury`, `ae_malfunction` (`YES`/`NO`/`UNKNOWN`), `day_zero`, `day_zero_source`, `rationale`, `reportability_flag`, `path` (`fast` / `reviewer`), `triage_mode` (`hybrid` / `rules-only`, the mode of the triage the determination was made on), `decided_by`, `decided_at`, `supersedes_id`, `hash` |
| `complaint_index` | `issue_key` and `lot` (primary key on the pair), `udi_di`, `categories`, `received_at`, `outcome` |
| `scan` | `id`, `seq` (the round number, unique), `project_key`, `window_days`, `started_by`, `started_at`, `finished_at`, `status` (`running` / `done` / `partial` / `failed`), `issue_ids` (JSON), `cursor_pos`, `total`, `capped`, `reviewed`, `evaluated`, `candidates`, `held`, `llm_calls`, `error`, `updated_at` (§19), `skipped` (§20) |
| `finding` | `scan_id`, `issue_key` (primary key on the pair), `position`, `score`, `verdict`, `harm_signal`, `held`, `evidence` (JSON), `categories` (JSON), `lots` (JSON), `mode`, `resolved_at`, `closed_by`, `status` (`open` / `reopened` / `dismissed`), `actor`, `reason`, `updated_at` (§19), `content_hash`, `carried_from` (§20) |
| `triage_cache` | `content_hash` and `llm_policy` (composite key), `result` (JSON), `rules_version`, `model`, `created_at` |
| `llm_usage` | `usage_day`, `llm_calls`, `input_tokens`, `output_tokens`; scans per day are in `scan_usage` (§19) |
| `scan_usage` | `usage_day`, `scans`: Night rounds started per UTC day, for the cap of §5.3 (§19) |
| `device_product`, `device_lot` | Fallback device registry when Assets is unavailable. `device_product`: `udi_di`, `name`, `model`, `fda_code`, `markets`. `device_lot`: `lot`, `udi_di`, `manufactured`, `expiry`, `quantity` |

`rationale` is required when `outcome = NOT_COMPLAINT`. `reportability_flag` is set when `outcome = COMPLAINT` and at least one adverse event fact is `YES` or `UNKNOWN`.

### 4.3 Jira Assets

Schema "Nightround Devices":
- **Product:** Name, UDI-DI (GTIN-14), Model, FDA product code, Markets.
- **Lot:** Lot number, Product (reference), Manufactured, Expiry, Quantity.

The app accesses it through the `DeviceRegistry` interface, with two adapters: `AssetsRegistry` and `SqlRegistry`. The wizard picks the adapter based on the result of the Assets check.

Spike S5 created this schema and read it with AQL `asUser` (§17). The Product reference on Lot is created with `type: 1`, `typeValue` set to the Product type ID, and `additionalValue` set to a reference type ID. The wizard takes that ID from an existing reference attribute; if the site has none, Lot stores the product's UDI-DI as a text attribute.

### 4.4 KVS

`settings`: protected projects, reviewer list (account IDs), default scan window, lot cluster threshold, cost cap, current model, validator status. `setup`: progress of each wizard step, the `seedingInProgress` flag.

### 4.5 Patient data

Only keys, dates and short quotes (at most 300 characters) are stored. No names, addresses or phone numbers. When the app is uninstalled, Forge deletes all of its data.

## 5. Classification engine

### 5.1 Per-ticket pipeline

1. **Normalize:** join the summary, description and all comments (ADF to plain text), keeping the position and source of each segment. The rules run on the full text. Only the part sent to the LLM is truncated at 6,000 characters, keeping segment order.
2. **Cache:** hash the content and look up `triage_cache` by hash, `llmPolicy` and `rulesVersion`. A `'when-flagged'` lookup may also reuse an `'always'` row. For a flagged ticket both policies give the same result, and for an unflagged one the `'always'` row carries the LLM's view. Only some results are written to the cache:

   | `fallbackReason` | Cached | Why |
   |---|---|---|
   | none (hybrid result) | yes | It is the LLM's verdict. |
   | `not-needed` (Night round only) | yes | Rules-first by design. |
   | `no-llm` (cap hit, kill switch) | no | The next run should call the LLM. |
   | `llm-error`, `llm-unparseable` | no | Same reason. |
   | `llm-unverified` | no | The LLM answered, but every quote failed verification. A rerun may succeed, and under `'always'` this is the case where the LLM saw something the rules missed. |

   "Re-run triage" ignores the cache and overwrites the row.
3. **Deterministic filter** (`packages/screening`):
   - Lexicon for the 7 deficiency categories of ISO 13485 §3.4: identity, quality, durability, reliability, usability, safety, performance.
   - Separate harm signals:
     - injuries and conditions: hospitalized or admitted, ER, ED or EMS care, DKA, hyperglycemia, hypoglycemia, burn, shock, seizure, surgery, died;
     - rescue drugs given to a person (glucagon, naloxone, IV dextrose);
     - ketone levels;
     - abnormal readings such as "glucose 320" or "sat in the 280s".
   - Negation within a 5-word window before the match: no, not, never, without, denies and the n't forms. Negation stops at clause boundaries: punctuation, line breaks, but, however, when, while, because, and, so, then and some other connectives.
   - How-to questions ("how do I", "can I") only get the `howTo` flag; they are **not** penalized (§15).
   - Output: `score`, `harmSignal` and the matched spans.
4. **Threshold, on two paths (§15 item 9):**
   - **Live triage** (`llmPolicy: 'always'`) runs on three events: the issue-created trigger, a re-triage when the content changes (a new comment, or an edit to the summary or description), and the "Re-run triage" button.
     - Each event pushes a job. The consumer always calls Haiku, even when the rules' verdict is `unlikely`, as long as usage is under the cap in §5.3.
     - At the cap, it uses the deterministic result and shows the "Rules only" badge.
     - The Resolve gate does not triage, because it is a Jira expression (§3.1). Re-triage on every content change keeps the result current, so the determination at close time rests on the latest triage.
     - If the panel finds the stored triage older than the current content, it queues a re-triage and hides the fast path until the result arrives.
   - **Night round** (bulk scan, `llmPolicy: 'when-flagged'`): with `score < 25` and no harm signal, the verdict is `unlikely` and the LLM is not called. Otherwise, call Haiku.
   - The value 25 is a starting point. It is tuned on the dev set (§11), not on the blind test set.
5. **Haiku confirmation:** the system prompt contains the ISO 13485 §3.4 definition and asks for JSON:
   ```json
   {"assessment":"likely|possible|unlikely","categories":["performance"],
    "evidence":[{"quote":"...","source":"comment:10023"}],
    "ae":{"death":"no","serious_injury":"unknown","malfunction":"yes"},
    "rationale":"<= 40 words"}
   ```
   - On a parse error, retry once; if it still fails, use the deterministic result.
   - **Anti-fabrication:** any quote that is not an exact substring of its stated source is dropped. If no valid quote remains, use the deterministic result.
6. **Merge:** when the LLM result is usable (verdict `unlikely`, or at least one valid quote remains), the LLM's verdict is the primary verdict, so the LLM can clear false alarms. Safety floor (§15): the result is no lower than `possible` when any of these holds:
   - the rules find a harm signal;
   - the rules' verdict is `likely`;
   - a non-negated rules match falls outside the text the LLM saw (cut by truncation);
   - the text tries to steer the model and the rules found a match.

Every lexicon or prompt change bumps `rulesVersion`, so old cache entries expire on their own.

### 5.2 Parsing UDIs and lot numbers (`packages/udi`)

| Format | Rule | Check |
|---|---|---|
| GS1 with parentheses | `(01)` GTIN-14, `(17)` expiry YYMMDD, `(11)` manufacture date, `(10)` lot, `(21)` serial | GTIN mod 10 check digit |
| Raw GS1 | Variable-length fields separated by the GS character (ASCII 29), optionally with a `]d2` / `]C1` prefix | As above |
| HIBCC | Starts with `+`, 4-character LIC, product code, unit of measure, check character; secondary data in `/$$` or `/$` form for the lot | Mod 43 check character |
| Free text | `lot`, `lot no`, `batch` followed by an alphanumeric code | None |

The demo data uses GTINs with GS1 prefix 952, the range reserved for examples and illustrations: `09520000123451` and `09520000123468`.

### 5.3 Model and cost

- At runtime, the app calls `list()` and picks the newest ACTIVE Haiku model. If there is no Haiku, it uses `claude-sonnet-4-6`. It does not pass `temperature`, because newer models reject that parameter.
- The output budget is 1,500 tokens per call. Haiku 5.5 counts reasoning tokens as output: with 600, 42 of 93 calls were cut off before the JSON ended, and with 1,500 none were (§17, S7).
- **Default caps per installation:** 300 LLM calls per day, at most 500 tickets per scan, at most 3 scans per day. Live triage shares the daily call cap with Night round; the per-scan and scans-per-day caps apply to Night round only. Live triage costs at least one call per new ticket (two when a parse retry is needed), plus one per content change, per "Re-run triage" and per job retry (§9).
- On hitting the cap or an LLM error, switch to rules-only mode and show the "Rules only" badge.
- Global kill switch: the `NIGHTROUND_LLM_ENABLED` variable, set with `forge variables`.
- The LLM is called only in async consumers, not in UI resolvers, to avoid the 25-second limit.
- Set cost alerts on the developer account until 3 Feb 2027.

## 6. Screens and user flows

### 6.1 "Complaint determination" panel

- **Status chip:** "Determination required" (orange), "Complaint" (red), "Not a complaint" (green).
- **Suggestion card:** level, highlighted quotes with their sources, deficiency categories, mode (hybrid / rules only), and a "Re-run triage" button. The button pushes a job onto the queue; the result comes back through Realtime.
- **Device card:** Product and Lot from `DeviceRegistry`; the cluster line "Lot 2406A: 3 complaints in 10 days" opens the Lots tab.
- **Two determination paths:**
  - **Fast path:** an `unlikely` ticket with no harm signal, on a current triage result (§5.1 step 4). Any agent clicks "Not a complaint: routine request"; a template rationale is prefilled and editable. Reason: screening by trained staff is common practice; what the regulation forbids is closing a ticket *without* evaluation.
    - If that triage is rules only (cap hit or LLM failure), the fast path stays available so agents are not blocked.
    - In that case the determination records `triage_mode = rules-only`, and Night round treats the ticket as a candidate rather than "already evaluated" (§6.2).
  - **Reviewer path:** a `possible` or `likely` ticket, or one with a harm signal. Only people on the reviewer list can submit the full form. Everyone else sees the form read-only, with the prompt "A complaint reviewer must decide".
- **Full form:** outcome; allegation quote (prefilled); deficiency categories; 3 adverse event facts; day 0 with its source (defaults to the ticket creation date, but suggests an earlier date if a comment mentions one); rationale.
- **After choosing Complaint:** banner "Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, N days since day 0". *Amended 11 Dec 2026: the banner became the Reporting clocks section ([spec](2026-12-11-nightround-reporting-clocks.md)).*
- **Validator message:** *"A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)."*

### 6.2 "Night round" page

- **Initial state:** a one-sentence explanation about Beta Bionics, a project and window picker (30, 90, 365 days), and the **Start night round** button.
- **While running:**
  - JQL: `project = X AND statusCategory = Done AND resolved >= -Nd`. A ticket that already has a record in the `determination` table counts as "already evaluated" and does not become a candidate. The exception is a fast-path determination made on a rules-only triage (`triage_mode = rules-only`), which stays a candidate. Night round triages those candidates with `llmPolicy: 'always'`, so they get the LLM look that live triage missed. These calls count against the daily call cap. Do not rely on `IS EMPTY` on issue properties, because Atlassian does not document this operator for entity properties (§15).
  - Live progress bar: "Reviewed 180 / 412 closed requests · 2 already evaluated · 5 possible missed complaints · 1 harm mention held".
  - Each finding appears as a card as soon as it is found.
- **Results:** sorted by score, with harm signals first.
  - **Held for a person:** a finding whose verdict the harm floor (§15) lifted from the model's `unlikely` to `possible` sits in its own group below the possible complaints: harm is mentioned, the model judged it unrelated to the device, and a person confirms. The group comes from the merged triage result, never from a list of tickets. Its cards keep their quote and can be reopened or dismissed like any other.
  - Each card: key, title, close date, who closed it, quote, harm badge.
  - **Reopen for determination** (multi-select): moves the ticket back to an in-progress status with a transition found by status category, adds the internal comment *"Reopened by Night round #12: possible unevaluated complaint"*, and updates `finding.status`.
  - **Dismiss**: a reason is required.
- **Lots tab:** a table of lots with their complaint count over 30 days; the default "Consider CAPA" flag threshold is 3.
- **CSV export:** every finding of a scan, with its handling status.

### 6.3 "Nightround setup" wizard

1. **Project:** create the demo project "Corvane Support" (key `CORV`) from the JSM template `com.atlassian.servicedesk:simplified-external-service-desk` (company-managed; S1/S8 in §17), or pick an existing project to protect.
2. **Demo data:** load it as described in §7.
3. **Devices:** create the Assets schema and load 2 products and 6 lots. If that fails, switch to the device registry in SQL.
4. **Gate:** attach the validator with `POST /rest/api/3/workflows/update`, as the app (`asApp`), to **every transition into a status in the Done category** of each workflow the project uses, including "Cancel request", because a canceled request can still contain a complaint. The rule is `forge:expression-validator` with the validator's extension ARI (§17, S2). Jira does not let anyone edit a workflow it marks as not editable, such as the shared system workflow `jira`. The wizard leaves those workflows out, the diagnostics panel lists the issue types that use them as "not gated", and the safety net covers them. `workflows/update` changes a workflow for every project that uses it, so the wizard first reads which projects use each workflow. A workflow shared with another project is not updated in place: the panel lists it as "not gated (shared)" and the safety net covers it. Copying it and switching the scheme is the create path, which S2 proved only on an empty project. Demo tickets use an issue type whose workflow is gated. The wizard then runs the S2 block check on a test issue of each gated workflow, through every Done transition the check can reach, "Cancel request" included, and shows the result. S2 tried only the JSM default workflow; the Service Request Fulfilment transitions were gated by the read-back alone (§17). If attaching fails on a customer's workflow, show the 60-second GIF guide and a **Verify** button; meanwhile, turn on the safety-net trigger.
5. **MCP (optional):** the step's status is always "Optional": Nightround cannot tell whether an admin turned the tools on. It says: "A site admin turns the tools on first: in Atlassian Administration, open Connected apps, then Nightround, then Details, and under Tools, next to “Expose tools to MCP-compatible apps”, select “Enable tools”." Then "Then add the server to Claude Code with this command:" with `claude mcp add --transport http nightround https://mcp.atlassian.com/forge/<appId>`, and "In Claude Code, run /mcp and sign in to Atlassian. Keep the name nightround: the Nightround skills pre-approve the tools of a server with that name." Its status line names the 8 tools and the tool-name suffix of the environment (`_development`) (§17, S6; §20 item 12).

The page also has the **reviewer list** (user picker; defaults to the person running the wizard), the **diagnostics panel** (LLM and model, Assets, validator, safety net, today's usage against the cap), the **Remove demo data** button and the **Remove gate** button. Remove gate runs the update path in reverse: it takes the validator off every workflow the wizard gated. The admin guide says to run it before uninstalling, because the validator fails closed (§9).

## 7. Demo data

- **Fictional company:** Corvane Medical. Week 1 checks that the name does not match a real company; if it does, rename it.
- **Devices:** Corvane Tidal (patch insulin pump, GTIN `09520000123451`) and Corvane Pulse (infusion pump, GTIN `09520000123468`); 6 lots, of which lot `2406A` already has 2 complaints with determinations.
- **412 closed requests:**
  - 7 hidden complaints, closed as how-to questions, modeled on cases in FDA warning letters (leaks, occlusions, alarms that did not sound, wrong readings).
  - About 15 trap tickets: negations, harm not caused by the device, hypothetical questions. The 4 harm-not-caused-by-the-device traps stay flagged by design (§15) and appear in the held group of §6.2.
  - The rest are routine tickets (billing, shipping, training, accounts), generated from templates with a fixed seed.
- **6 open requests**, including the main demo ticket: *"Occlusion alarm keeps going off, my patient's glucose went up to 320"*, with a UDI from lot `2406A`.
- About 40 hand-written tickets, stored in `fixtures/` as JSON.

**Loading:**
- The wizard calls a resolver in batches of 20 tickets, `asUser`, each batch under 25 seconds, with a progress bar. About 2–3 minutes in total.
- The 2 determined complaints for lot `2406A` are loaded with their `determination` and `complaint_index` records and issue properties, as if a reviewer had handled them earlier.
- Every demo ticket carries `nightround-seed`. All three triggers (`on-issue-created`, `on-issue-commented` and `on-issue-updated`, in both its safety-net and its re-triage role) skip historical tickets (`historical: true`), so only a Night round scan finds them. All three also skip every event while the `seedingInProgress` flag is on, so seeding comments never queue live triage or spend the LLM cap.
- Safe reload: the seed ID is stored on the property, and a later run skips tickets that already exist.
- **Required order:** load the data first, attach the gate after.
- **Date limitation:** the API cannot backdate the created and closed dates, so on the judges' site every ticket carries the load date. The video site uses Jira's CSV importer to get 90 days of history. Ticket comments carry the story's timestamps on both sites.
- **Remove demo data:** deletes the `CORV` project; the project goes to the trash and can be restored.

## 8. Rovo agent and MCP

**"Complaint Auditor" agent:**
- The prompt contains the ISO 13485 §3.4 definition. The agent always cites the issue key and quote, never draws its own conclusion about reporting obligations, and reminds users that this is decision support only.
- Conversation starters:
  - "Which closed requests in the last 90 days were never evaluated as complaints?"
  - "Which lots have complaint clusters this month?"
  - "Prepare the complaint file for CORV-123."

**Actions (all `GET`, also the tools of `rovo:mcp`).** The four actions below are the first version; §14.3 adds four more.

| Action | Input | Returns |
|---|---|---|
| `find-unevaluated-complaints` | `projectKey`, `days` | Closed tickets without a determination (JQL fetches closed tickets; the `determination` table excludes tickets that have one, except fast-path determinations made on a rules-only triage, as in §6.2), with triage and findings from the latest scan |
| `get-complaint-file` | `issueKey` | Current determination and its revision history, evidence, device and lot, timeline, other complaints in the same lot; laid out as a file for an audit |
| `lot-complaint-summary` | `days`, `lot` (optional) | Complaint clusters per lot and the "Consider CAPA" flag |
| `get-night-round-results` | `scanId` (optional) | Findings of one scan; defaults to the latest scan |

**Security:** data in SQL does not follow Jira permissions by itself. Every action runs `asUser` and filters its results with a JQL query over the list of keys, under the caller's permissions. No data leaks for a ticket the caller cannot view. On error, `throw Error` with a clear message.

## 9. Error handling

| Failure | Handling |
|---|---|
| The validator cannot be attached | Turn on the safety net; the panel shows "Gate not active"; the wizard guides manual attachment |
| A workflow the project uses cannot be edited (for example the system workflow `jira`) | The panel lists its issue types as "not gated"; the safety net covers them |
| A workflow the project uses is shared with another project | Not updated in place, so other projects are not gated without a determination flow; the panel lists it as "not gated (shared)"; the safety net covers it (§6.3 step 4) |
| The safety net detects a ticket resolved without a determination | Move the ticket back to an in-progress status and add an internal comment explaining why. Ignore events the app itself generated (`selfGenerated`) |
| LLM error, timeout or cap reached | Rules-only mode, "Rules only" badge; the job retries up to 3 times with `retryAfter` |
| Assets returns 401 or is unavailable | `SqlRegistry`; record the reason in the diagnostics panel |
| A scan job is interrupted | `scan.cursor` lets it resume; the unique key (scan, issue) prevents duplicate writes; status `partial` |
| Jira returns 429 | Wait for `Retry-After`, requeue the job |
| Realtime disconnects | The page polls for progress every 5 seconds |
| Data loading is interrupted | Rerun from the wizard; tickets that already have a seed ID are skipped |
| The SQL record and the issue property disagree | The panel shows a mismatch warning and lets a reviewer rewrite the determination |
| The app is uninstalled while the validator is still on a workflow | Uninstalling the app leaves the validator failing closed: Resolve is blocked until an admin removes it (§17). The admin guide says to run the wizard's **Remove gate** (§6.3) before uninstalling |

## 10. Week 1 spikes and decision criteria

| # | Test | Success means | If it fails |
|---|---|---|---|
| S1 | `forge site provision`; check Rovo Chat, the Assets workspace, and a JSM template with a Resolve transition | All three present | Record the differences, adjust the wizard |
| S2 | Attach the validator: `POST /rest/api/3/workflows/create` creates a new workflow that already has the rule, then assigns it to the demo project; then try `workflows/update` on an existing project | A ticket is blocked when the property is missing | Manual attachment with a GIF guide, plus the safety net |
| S3 | Jira expression syntax for reading an issue property in the validator (`issue.properties[...]`) | The expression returns the correct true/false | Switch to a function-based validator |
| S4 | `jira:entityProperty` and JQL on properties: filter by `nightround-triage.verdict` and `nightround-determination.outcome`; also try `IS EMPTY` | Filtering by value works | Use the `nightround-unevaluated` label. Excluding tickets with a determination always relies on the SQL table |
| S5 | Load Assets `asUser` from the admin page; read with `POST /object/aql` | Create and read both work | `SqlRegistry` is the default |
| S6 | `rovo:agent` + 1 action + `rovo:mcp`, called from Claude Code | The agent and MCP return data | Keep the agent; MCP becomes optional in the video |
| S7 | Forge LLM latency with Haiku in an async consumer; which models `list()` returns | p95 under 10 seconds per ticket | Shrink the prompt, raise the filter threshold |
| S8 | Create a JSM project `asUser`, and create issues with `properties` in the create call | Creation works | Create the issue, then write the property separately |
| S9 | `apps/forge` imports `@nightround/*` from the npm workspace; `forge deploy` bundles it and the functions run | Deploys and runs | A build step copies each package's `dist` into `apps/forge/src/vendor/` |
| S10 | `rovo:skill` points to `skills/complaint-triage/` (SKILL.md in the agentskills.io format), attached to the agent; the same folder is installed in Claude Code and calls the app's MCP endpoint | The Rovo agent uses the skill; Claude Code can call the tools | The Rovo agent keeps the instructions in its prompt; the skill is for external agents only |
| S11 | `automation:actionProvider` runs in an Automation rule of a JSM project; the smart value `{{issue.properties."nightround-determination".outcome}}` can be read | Both work | Drop the action; the sample Automation rules use only JQL conditions and smart values |

Results and the decisions they led to are in §17 and in `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`.

**On 24 Nov**, decide how to block Resolve and whether to use Assets. If, during week 1, Devpost has an entry that matches Night round 1:1, switch to the CAPA/SCAR fallback in the idea-decision document.

## 11. Testing

- **Unit tests (Vitest)** for all of `packages/` and `apps/forge/src/domain`: lexicon, negation, threshold, merging, quote verification, prompt injection defense, GS1 (including wrong check digits), HIBCC (mod 43), free-text lot numbers, determination validation, cost cap, CLI commands.
- **Blind test set** (`eval/blind/`): 30 cases written **before** the rules, modeled on FDA warning letters. A subagent that had never seen the rules wrote it from a scenario matrix; it is then locked with sha256, and a test fails if the file changes. The rules are not tuned on it, and CI does not gate on it; its numbers are for reporting only. `npm run eval:blind` prints recall and the false alarm rate.
- **Dev set** (`eval/dev/`): starts with 12 hand-written tickets and grows to about 40; the rules may be tuned on it. CI fails when dev set recall is below 85%.
- **Second dev set** (`eval/dev2/`, 40 tickets): a subagent that had never seen the lexicon, the dev set or the blind set wrote it from a writing-style matrix (terse agent summaries, long threads, third-party accounts, non-native English, complaints hidden in billing or shipping requests, hard negatives). The rules may be tuned on it. CI fails when dev2 recall is below 85% (§15 item 9).
- **Integration:** `forge tunnel` on the dev site. Flows A, B and C each have a manual test checklist.
- **Judge dry run:** deploy to production, install with the installation link on a second clean site, and time a walk through the instructions. Target: under 5 minutes.

## 12. Schedule

| Week | Work | Milestone |
|---|---|---|
| 1 (18–24 Nov) | Spikes S1–S11; plan 1 (classification core, UDI, data contract, CLI, blind test set and dev set) runs in parallel because it needs no site; Forge project skeleton; Corvane name check | 24 Nov: decide the blocking method and Assets |
| 2 (25 Nov–1 Dec) | SQL layer, triage trigger, panel, determination form, validator (the core is done in week 1) | Flow A works |
| 3 (2–8 Dec) | Night round (scan, page, Realtime, reopen, Lots, CSV), data-loading wizard, fixtures | The 10-second moment works |
| 4 (9–15 Dec) | Agent, 4 actions, `rovo:mcp`, diagnostics panel, UI polish. **Freeze the manifest and scopes on 13 Dec**, deploy to production, test the installation link | Judge-style install passes |
| 5 (16–22 Dec) | Video site (CSV import), video under 5 minutes, Devpost entry with a "how it differs from Vigil and Fair Reply" table, judge instructions, final regression. **Submit on 20 Dec** | Submitted, with 21–22 Dec as buffer |

Every Monday, check Devpost for overlapping entries.

## 13. Settled decisions

| Date | Decision | Reason |
|---|---|---|
| 18 Nov | The name Nightround | A metaphor for the night shift doing rounds to check each closed ticket |
| 18 Nov | Forge LLM with Haiku, not DeepSeek | DeepSeek stores data in China under its own policy, needs egress permission at install, and saves only about $30–60. Forge LLM keeps data inside Atlassian, which lets us say "patient data never leaves your site" |
| 18 Nov | Direction A: hard block in JSM | Has all three differentiators; direction B lets the "resolved" email reach the customer; direction C is weak on Design |
| 18 Nov | No portal module | The complaint determination is internal work |
| 18 Nov | Determinations have a fast path for `unlikely` tickets | Reviewers do not have to sign off every routine ticket, and still no ticket closes without evaluation |
| 18 Nov | The reviewer list lives in KVS; no Jira group is created | One fewer admin scope and one fewer step that can fail on the judges' site |
| 18 Nov | Build a developer ecosystem around one shared core (§14) | The user asked for it. Every surface (app, CLI, MCP, skills, eval harness) calls the same core, so there is no second copy of the logic to keep in sync |
| 18 Nov | No custom REST API through a web trigger | Forge does not authenticate web triggers, HMAC is not supported yet, and dynamic triggers lose Runs on Atlassian. The data contract, MCP and Automation already cover the integration needs |
| 18 Nov | The LLM gives the primary verdict when it has a valid quote, with a safety floor | "Take the higher level" kept the LLM step from reducing false alarms (§15) |
| 18 Nov | Live triage always calls the LLM; Night round keeps rules first | Rules alone catch only 61.1% of the complaints in the blind test set. Open tickets are where a miss costs most (§15 item 9) |
| 19 Nov | Resolve gate: the wizard attaches the validator with `workflows/update` as the app; workflows Jira will not let it edit are reported as not gated and covered by the safety net | S2 (§17): Done transitions on the gated workflows of both probe projects returned 400 with the gate message; with a valid determination the same transition returned 204. The issue type on the system workflow `jira` leaked (204) |
| 19 Nov | Devices: Assets, created and read `asUser`; `SqlRegistry` only where the site has no Assets workspace | S5 (§17): the user created the schema, both types, the objects and the Lot-to-Product reference; every AQL read returned 1 |

## 14. Developer ecosystem

### 14.1 Principles

- **One core, many surfaces.** Classification, UDI parsing and the data contract live in plain TypeScript packages. The Forge app, CLI, MCP tools, skills and eval harness all call that same core, so there is no second copy of the logic to keep in sync.
- **Build only surfaces with real users.** Every surface must work, have tests and connect to the core. A surface that is only for show does not get built.
- **Keep Runs on Atlassian.** No separate backend, no egress. Any surface that breaks this is cut.

### 14.2 Decision per component

| Component | Decision | Form | Reason | Plan |
|---|---|---|---|---|
| SDK | Build | `@nightround/udi`, `@nightround/contract`, `@nightround/screening`, MIT license | The shared core for the app, CLI and eval harness. Readable, tested code that demonstrates the "genuine, non-trivial implementation" criterion | 1 |
| CLI | Build | `nightround udi`, `screen`, `eval`, `scan` | Run a Night round offline on a Jira or Zendesk export file before installing the app. Judges and customers see the value in one minute, with no site needed | 1 |
| Testing & Quality | Build, as a highlight | Hash-locked blind test set, dev set, `eval` command with exit thresholds for CI | The numbers are printed in the README and the video, instead of just being claimed | 1 |
| API (data contract) | Build | Three issue properties with `schemaVersion`, a public JSON Schema, `hash` | Automation, ScriptRunner, an eQMS or BI tools read them through Jira's standard REST API; the app does not have to open any endpoint | 1 |
| MCP | Build, extended | `rovo:mcp` with 8 `GET` tools (§14.3) | Targets the Best MCP App bonus | 5 |
| Agent Skills | Build | 3 skills in the agentskills.io format; the same file serves `rovo:skill` and external agents (§14.4) | Matches the wording of the MCP bonus: tools may come with "open-source skill.md files" | 5 |
| Integrations | Build, lean | `automation:actionProvider` (S11 passed, §17); sample Automation rules | Customers connect Slack, Teams, email or an eQMS themselves with built-in Jira Automation | 5 |
| Templates & Examples | Build, lean | `examples/`: sample export files, mappings for Zendesk and Freshdesk, sample Automation rules, MCP client configuration | Shortens the path to the first run | 5, 6 |
| Observability | Build, lean | "Health" tab in the admin page (LLM calls, fallback reasons, scans, latest errors); structured logs with no patient data | Admins and judges see what the system is doing; helps debugging on the judges' site | 6 |
| Security & Reliability | Build | Threat model, prompt injection tests, minimal scopes, `forge eligibility` in CI, data policy | The first question medtech customers ask: where does the data go | 1, 3, 6 |
| CI/CD | Build | GitHub Actions: lint, build, test, eval gate, `forge lint`. The deploy job uses `FORGE_EMAIL` and `FORGE_API_TOKEN` once the user creates the secrets themselves | Repeatable quality on every commit | 1, 6 |
| Documentation | Build | A README per package; a docs site with judge instructions, an admin guide, a clause mapping table, MCP and skills, data contract, CLI | Judges can do it alone in under 5 minutes | 1, 6 |
| Demo & Showcase | Build | Corvane demo site, the CLI's HTML report, video | Presentation is 20% of the score | 4, 6 |
| Custom REST API through a web trigger | **Cut** | | Forge does not authenticate web triggers; HMAC is not supported yet; dynamic triggers are not eligible for Runs on Atlassian. The data contract, MCP and Automation already cover the need | |
| Separate MCP server (stdio, npm) | **Cut** | | Duplicates `rovo:mcp`; the bonus judges `rovo:mcp` | |
| REST client SDK | **Cut** | | There is no custom REST API to wrap | |
| Direct Slack, Teams, eQMS integrations | **Cut** | | Needs egress; Automation can do this | |
| npm publish, public repo, public docs site | **Awaiting user approval** | | Public actions that cannot be fully reversed | 6 |

### 14.3 MCP tools (8 `GET` actions)

The four actions in §8, plus:

| Action | Input | Returns |
|---|---|---|
| `screen-text` | `text` | Rules-based triage result for a piece of text; stores nothing. External agents use it to screen emails or call notes before creating a ticket |
| `parse-udi` | `text` | Parsed UDIs and lot numbers, with check errors |
| `get-determination-status` | `issueKey` | Determination status, decision-maker, date, the "reportability assessment needed" flag, days since day 0 |
| `list-reportability-pending` | `projectKey` (*amended 11 Dec 2026: the `days` input is removed, see [Reporting clocks](2026-12-11-nightround-reporting-clocks.md)*) | Complaints with an adverse event fact of YES or UNKNOWN, with days since day 0 and, since 11 Dec 2026, their reporting clocks and decisions. Lists only what needs assessment; draws no conclusion about reporting obligations |

Inputs use only the types `rovo:mcp` supports (`string`, `integer`, `number`, `boolean`). Every action runs `asUser` and filters by view permission as in §8. `rovo:mcp` exposes only tools, with no resources or prompts; the guidance for agents lives in the skills.

### 14.4 Agent Skills

The `apps/forge/skills/` folder holds one folder per skill. It sits inside the app folder, because `rovo:skill` reads `source.dir` only inside the app folder (§17, S10). The skills:

- `complaint-triage`: evaluates a ticket against ISO 13485 §3.4 with `screen-text`, `parse-udi`, `get-complaint-file`. Always cites the issue key and quote; never draws a conclusion about reporting obligations.
- `night-round-review`: reads retrospective review results, prioritizes harm signals, and proposes tickets to reopen. The user clicks reopen in Jira themselves.
- `lot-investigation`: groups complaints by lot and explains when the "Consider CAPA" flag appears.

Rules from Forge and agentskills.io:

- `name` matches the folder name and contains only lowercase letters, digits and `-`.
- `description` is 50–1,024 characters long; the SKILL.md body is at most 500 lines.
- No scripts, because `rovo:skill` in Preview does not support them yet.
- `allowed-tools` contains every action declared in `dependencies.tools`, plus `mcp__nightround`. Rovo reads the action keys; Claude Code reads `mcp__nightround`, which pre-approves every tool of the MCP server named in §6.3 step 5. MCP tool names carry the Forge environment (`<action key>_development`), so the server name is the stable entry (§17, S10).

A CI test checks these rules and compares the action keys in `allowed-tools` with the manifest. The same folder is used in two places: declared as a `rovo:skill` for the `complaint-auditor` agent, and installed in external agents (Claude Code or another client that supports agentskills.io), which call the tools through the app's MCP endpoint.

### 14.5 Data contract

- All three properties in §4.1 have `schemaVersion: 1`.
- **Versioning:** adding an optional field keeps the version. Changing a field's meaning or removing a field bumps the version, and the app reads both versions for at least one release.
- **JSON Schema:** generated from zod and stored in `packages/contract/schema/`. A test fails if the schema drifts from the code.
- **`hash`:** sha256 of the canonical JSON (sorted keys, `undefined` values dropped) of the determination record. External tools use it to detect hand-edited properties.

### 14.6 Repo structure

```
packages/udi, contract, screening, cli   core and CLI (plan 1)
apps/forge/                              Forge app (plans 3–5)
apps/forge/skills/                       SKILL.md (plan 5); inside the app, because rovo:skill reads source.dir only there (§17, S10)
examples/                                sample files, Automation rules, MCP client config
eval/                                    blind test set and dev sets (dev, dev2)
docs/                                    spec, plans, user docs
```

Spike S9 confirmed that `forge deploy` bundles the workspace packages (§17).

### 14.7 Plan breakdown

| Plan | Contents | Dates |
|---|---|---|
| 1 | Foundation, classification core, UDI, data contract, CLI, eval harness | 18–21 Nov, in parallel with the spikes |
| 2 | Spikes S1–S11 | 18–24 Nov |
| 3 | Core Forge app: triage trigger, panel, determination, gate, safety net | 25 Nov–1 Dec |
| 4 | Night round, Realtime, Lots, CSV, wizard, demo data | 2–8 Dec |
| 5 | Agent, 8 actions and MCP tools, skills, Automation action, examples | 9–13 Dec |
| 6 | Health tab, docs, CI deploy, Runs on Atlassian check, judge dry run, video, Devpost entry | 9–20 Dec |

The ecosystem barely lengthens the schedule: plan 1 is the `src/domain` work that was scheduled for week 2, now done earlier while waiting on the spikes, plus the CLI and the eval harness.

## 15. Amendments to the first version (18 Nov)

1. **Merging.** The first version "took the higher level of the two steps", so the LLM could never clear a false alarm, for example the hypothetical "what should a nurse do if the cartridge leaks?". New version: a usable LLM result is the primary verdict, with a `possible` floor when there is a harm signal or when the rules' verdict is `likely`.
   - Trade-off: tickets that mention harm unrelated to the device (hospitalized for a different surgery, high glucose after a meal) are always flagged. On the blind test set this causes at least about 2/12 false alarms, close to the 20% threshold. Accepted, because missing a complaint with harm is far worse.
2. **How-to.** How-to questions are no longer penalized; they only get the `howTo` flag. The Beta Bionics case was exactly a complaint closed as a support question.
3. **Truncation.** The rules run on the full text; only the part sent to the LLM is truncated at 6,000 characters. Complaints often sit in the last comment, for example a distributor's note.
4. **Negation.** Added the n't forms and clause boundaries. Dropped the bare "no alarm" pattern, because it falsely flagged "No alarms, everything works"; replaced it with "alarm didn't sound", "no alarm went off", "didn't alarm".
5. **Evaluation.** CI gates only on the dev sets (`dev`, and `dev2` from item 9 on); the blind test set is for reporting only. A subagent writes the blind test set from a scenario matrix before the lexicon exists; it is then locked with sha256 (computed on content normalized to LF).
6. **"Already evaluated".** Do not rely on JQL `IS EMPTY` on issue properties, because the operator is undocumented and has been reported not to work. Use the `determination` table in SQL.
7. **Core location.** Moved from `src/domain/` to `packages/*` (§3.3, §14.6).
8. **Issue properties.** `nightround-triage` adds `schemaVersion`, `howTo`, `ae`, `udis[]`, `lots[]`. `nightround-determination` adds `schemaVersion`, `path`. The `determination` table also records `triage_mode` (item 9).
9. **Live triage always calls the LLM.** On the blind test set, rules alone catch only 61.1% of complaints. The missed cases describe events in plain words, so the `score < 25` threshold drops them before the LLM can read them. The new version has two paths (§5.1 step 4):
   - **Live triage** always calls Haiku while under the cap. It runs on the issue-created trigger, on a re-triage at each content change (a new comment, or an edit to the summary or description), and on the "Re-run triage" button.
   - **The Resolve gate** only checks for a determination. Because re-triage keeps the result current, the determination at close time rests on the latest triage.
   - **Night round** keeps rules first to stay cheap.

   The `triage_cache` key adds `llm_policy`, so a bulk scan result does not stand in for live triage, and only hybrid and `not-needed` results are cached (§5.1 step 2). A fast-path determination made on a rules-only triage keeps the ticket a Night round candidate, which Night round triages with `'always'` (§6.1, §6.2).

   The lexicon was also extended based on the dev2 set, and CI gates on dev2 recall ≥ 85% (§11).
   - Trade-off: each new ticket costs at least one LLM call, plus one per content change, and the LLM may push some extra tickets to the reviewer path.
   - The benefit of the live triage path cannot be measured offline, because the LLM runs only inside Forge. Plan 3 measures it on the demo site.

## 16. Verified Forge facts (18 Nov)

Read directly on developer.atlassian.com and agentskills.io on 18 Nov 2026. Plans 2–6 rely on these facts; the spikes reconfirm the items with Preview status. Text that cites §17 was observed in the Plan 2 spikes on 19 Nov, on the demo site.

| Topic | Fact |
|---|---|
| `rovo:skill` | Preview. Declares `key`, `source.dir` (the folder that holds SKILL.md), `dependencies.tools` (actions in the same app). An agent uses only the skills listed in its `skills` property. SKILL.md follows the agentskills.io format; scripts are not supported yet. `source.dir` must be a path inside the app folder: `forge lint` rejects `../../skills/…` (§17, S10) |
| `rovo:mcp` | Preview; an admin must turn it on; clients connect to `https://mcp.atlassian.com/forge/<appId>` over OAuth 2.1. At most 50 tools, one module per app. Tools only: no resources or prompts, and no annotations such as `readOnlyHint`. A client sees each tool as `mcp__<server>__<action key>_<environment>`, for example `mcp__nightround-probe__probe-get-issue_development` (§17, S6) |
| Web trigger | Forge does not authenticate; the app checks for itself. The docs read on 18 Nov said HMAC authentication was not supported yet, but CLI 15.1.0 offers it (see Forge CLI). Only static triggers are eligible for Runs on Atlassian |
| Forge CLI | 15.x needs Node `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1`. 15.1.0 offers authenticated (HMAC) web triggers (`forge webtrigger create --readSecretKey`), seen in its help text. The §13 decision against a web-trigger REST API stands: dynamic triggers still lose Runs on Atlassian, and the contract, MCP and Automation cover the need. A function key may not equal a module key and is at most 23 characters. Adding the `llm` module is a major version change (`MAJOR_VERSION_RULE`) (§17) |
| Demo site | `forge site provision` gives one demo site per developer that expires after 90 days; running it again shows the active site rather than making a second. It has Jira, JSM with 10 seeded projects, an Assets workspace and Rovo. `forge install` warns that it is a production site for a development app (§17, S1) |
| Forge LLM | `list()` returns each model's status in lowercase (`active`) and its price in credits per million tokens. On 19 Nov it listed 11 models, all active, and the newest Haiku was `claude-haiku-5-5`. Haiku 5.5 counts reasoning tokens as output. In an async consumer, one ticket took p95 5.2 s with an output budget of 1,500 tokens (§17, S7) |
| Validator by REST | `POST /rest/api/3/workflows/update` as the app, rule `forge:expression-validator` with the validator's extension ARI, attaches the gate to a project that has issues. A workflow Jira marks as not editable, such as the system workflow `jira`, returns `NON_EDITABLE_WORKFLOW` and cannot be gated. In the UI, the gate message shows as a red banner in the transition dialog (§17, S2) |
| Jira expression | The gate expression `['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')` costs 1 of 10 expensive operations. It is false for a missing property, an unknown outcome and a bare string (§17, S3) |
| CI/CD | `FORGE_EMAIL` and `FORGE_API_TOKEN` replace `forge login`; `forge deploy --non-interactive`, `forge install --upgrade --non-interactive`. There is no official GitHub Actions example |
| Testing | There is no official mock library. The plain TypeScript core is tested directly; Forge adapters use hand-written fakes. The local storage emulator is only a prototype |
| `jira:entityProperty` | `values[]` with `path`, `type` (`number`, `text`, `string`, `user`, `date`), `searchAlias`; at most 100 values per app. `IS EMPTY` is not documented. On the demo site, a search alias and `issue.property[...]` matched within 0.6 s of the write, `IS EMPTY` and `IS NOT EMPTY` worked, and `!=` did not match an issue without the property (§17, S4) |
| Automation action | GA. `automation:actionProvider` lists the actions; an action has `inputs` and `outputs` and can write data; at most 20 actions per app. The docs say only "Jira" and do not mention JSM explicitly. S11 ran one in a JSM project after a one-time Connect, as the admin who connected the step; that admin also triggered the rule, so which identity the action used was not separated. The step's form is the app's own UI (`config.resource`, `render: native`) and saves the inputs with `view.submit`; without it the form never loads. The output smart value is `{{<verb in past tense><Domain><Entity>.<output>}}`, for example `{{fetchedNightroundProbeoutcome.outcome}}` (§17, S11) |
| Runs on Atlassian | `forge eligibility` reports whether the app is eligible, with reasons |
| Forge Realtime | GA. Backend `publish` / `publishGlobal`; frontend `realtime.subscribe` / `subscribeGlobal`. Consumers and triggers must use the Global variants. 50 operations per second per installation, payload at most 1 MB |
| Custom UI | One resource holds at most 50 HTML entries (flat in the build folder); a module points to `resource: app/<entry>`. At most 50 resources per app |

## 17. Spike results (Plan 2)

Details and evidence: `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`.

| # | Result | Decision |
|---|---|---|
| S1 | PASS | The demo site has Rovo Chat, an Assets workspace and JSM. The wizard creates "Corvane Support" from `com.atlassian.servicedesk:simplified-external-service-desk` (company-managed), whose Done-category transitions are all directed |
| S2 | PASS | The validator is attached with `POST /rest/api/3/workflows/update` as the app. Workflows that cannot be edited, such as the system workflow `jira`, stay ungated and are covered by the safety net. Only the JSM default workflow's transitions were tried; the Service Request Fulfilment ones ("Cancel request" among them) are gated by the read-back alone, so the wizard's block check covers every gated workflow |
| S3 | PASS | The gate expression is `['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')`. A presence-only check would let an unknown outcome through |
| S4 | PASS | JQL uses the search alias (or `issue.property[...]`); the index delay was under a second. `IS EMPTY` worked, but stays an optional pre-filter: "already evaluated" still comes from the `determination` table (§6.2, §15 item 6) |
| S5 | PASS | `AssetsRegistry` is the default; `SqlRegistry` is used only where the site has no Assets workspace. The Lot-to-Product reference needs `additionalValue` set to a reference type ID |
| S6 | PASS | Keep the agent and `rovo:mcp`. After an admin turned on the tools and the user signed in with OAuth, Claude Code called the action and got the issue back. Tool names carry the environment, so docs and skills name the server (`nightround`, pre-approved as `mcp__nightround`), never a full tool name |
| S7 | PASS | `pickModel()` picks `claude-haiku-5-5`; `maxLlmChars` stays 6,000; p95 5.2 s per ticket. Plan 3 raises the output budget to 1,500 tokens (§5.3) and makes `parseLlmAssessment` accept a stray `,"` before the closing brace. Cost: at most about $0.0028 per call, about $64 to 3 Feb 2027 at the daily cap |
| S8 | PASS | The demo loader puts `nightround-seed` in the create call and may use bulk create, as the user or as the app |
| S9 | PASS | `forge deploy` bundles `@nightround/*` workspace packages with no extra step; `apps/forge` imports them directly |
| S10 | PASS | Skills live in `apps/forge/skills/`. One SKILL.md works in Rovo and in Claude Code when `allowed-tools` lists the action keys and `mcp__nightround` (§14.4) |
| S11 | PASS | Keep `nightround-automation`. Each action ships a UI Kit config form that saves with `view.submit`. Sample rules read `{{issue.properties."nightround-determination".outcome}}` |

Fail-closed check (19 Nov): after the probe app was uninstalled, Resolve on a gated issue with a valid determination was blocked, because Jira could not find the validator. So the validator must come off before an uninstall (§9).

## 18. Amendments from Plan 3 (30 Nov)

1. **Two Vite builds.** The panel and the admin page are separate Vite builds and separate Custom UI resources, so the manifest needs no multi-entry resource (Plan 3 ruling R1).
2. **`llm_usage`.** The table §4.2 called `usage` is `llm_usage`, keyed by `usage_day`, because `USAGE` is a reserved word in MySQL (R6).
3. **Two index modules.** Forge indexes one property per `jira:entityProperty` module, so `nightround-index` became `nightround-triage-index` and `nightround-determination-index`.
4. **`nightround-triage` gains two optional fields.** `contentHash` makes "out of date" exact, and `rationale` shows the LLM's reason to the reviewer. Optional fields keep `schemaVersion: 1` (§14.5, R5).
5. **What `hash` covers.** `nightround-determination.hash` is computed over the full SQL record, not the property. A property with no matching record counts as missing, and the safety net reopens the ticket (R4). The panel shows it as a mismatch and refuses the fast path, saying the stored determination is not one Nightround made.
6. **No comment author in evidence.** Evidence keeps the source and the time, never a name (§4.5, R8).
7. **Rules version 1.1.0.** The LLM reply parser changed and the app now persists triage results under a rules version (R10).
8. **Live LLM measurement.** Through the deployed app on 30 Nov, rules plus Forge LLM (`claude-haiku-5-5`): dev set, recall 100%, false alarm rate 12.5%; second dev set, recall 100%, false alarm rate 31.3%; blind set, aggregates only, recall 100%, false alarm rate 16.7%, precision 90%, which meets success measure 3 of §1 (recall at least 90%, false alarms at most 20%). Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-*.txt`.
9. **Seeds and triage results are trusted by the app's own marks.** Anyone who can edit a request can write its properties. A request is a historical seed only when `nightround-seed` says so and Nightround marked it in KVS (`seed:<issueKey>`); a `nightround-triage` property counts only when its hash matches the one the triage job stored (`triage-hash:<issueKey>`), and any other is triaged again. Plan 4's demo loader marks each seed it creates. This extends item 5 to every property Nightround reads (final review of Plan 3).
10. **A Nightround note is an app account's comment.** A comment is left out of triage only when it carries `nightround-note` and its author is an app account; a person's comment with that property is read like any other.
11. **Protection and the gate go together.** The admin page refuses to stop protecting a project whose gate is still attached, since Jira would keep refusing Resolve there with no panel to record a determination.

## 19. Amendments from Plan 4 (1 and 2 Dec)

Items 3 to 11 and 13 to 20 record Plan 4's rulings R1 to R18 as built; item 2 lists the new columns and item 12 is the new note rule. The plan is `docs/superpowers/plans/2026-12-01-nightround-plan-4-night-round.md`, and the live proof is in `docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/`.

1. **Harm mentions are held for a person.** The demo keeps its 4 traps that mention harm the device did not cause. Under §15 the harm floor keeps them `possible` whatever the model says, so the Night round shows them in their own group, below the possible complaints, for a person to confirm. The merged triage result now carries the model's own verdict (`llmVerdict`), and a finding is held when it has a harm signal and the floor lifted the model's `unlikely`. The 10-second moment reads "7 missed complaints found, plus 4 harm mentions held for a person" (§1, success measure 2), restated from what the live scan returns. Decided by the user on 1 Dec.
   - As built: a finding is held when its triage ran in `hybrid` mode, it has a harm signal, `llmVerdict` is `unlikely` and the merged verdict is `possible`. `finding.held` stores it, `scan.held` counts it, and held findings sort after the possible complaints. The CSV export has a `group` column, `complaint` or `harm-held`.
   - Live on 2 Dec, on the demo data: Night round #1 showed 7 possible missed complaints (the 7 hidden complaints) and 4 harm mentions held for a person (the 4 harm traps). These are demo results, not a measure of accuracy.
2. **Tables.** §4.2 now lists the columns as built.
   - `scan` gains `seq` (the round number shown on the page, unique per installation), `issue_ids` (the request list, JSON), `cursor_pos` (the `cursor` of the first version; `CURSOR` is a reserved word in MySQL), `capped`, `evaluated`, `held`, `error` and `updated_at` (the heartbeat).
   - `finding` gains `position` (its index in the scan), `held`, `categories`, `lots`, `mode`, `resolved_at` and `closed_by`. Its primary key is `(scan_id, issue_key)`.
   - Scans per day live in their own table, `scan_usage` (`usage_day`, `scans`), in place of a `scans` column on `llm_usage`. Every migration so far is a `CREATE TABLE IF NOT EXISTS`; none alters a table.
   - `v004` and `v005` were amended in place for `held` before any Plan 4 deploy, when neither had run anywhere.
3. **The request list (R1).** The first part of a scan runs one enhanced JQL search as the app, `project = "X" AND statusCategory = Done AND resolved >= -Nd ORDER BY resolved DESC`, and follows `nextPageToken`. It keeps the first 500 results in `scan.issue_ids`, their count in `total`, and sets `capped` when there were more.
   - As built, the list holds request keys, not numeric IDs, because rows, records and findings are all keyed by issue key. The batch read uses an `id in (…)` clause, which Jira accepts with keys.
   - A key that Jira refuses with 400 (deleted or moved since) is dropped and logged, and the rest are searched again.
4. **Batches and the hand-off (R2).** A scan reads 50 requests a batch, 4 at a time. One consumer run works through batches until it has used 600 s of its 900 s timeout, then queues the next part with the same scan ID.
   - `cursor_pos` and the counters are saved together after each batch. A finding is written once per `(scan_id, issue_key)`, and `candidates` and `held` are counted from the stored rows, so a batch that runs twice counts nothing twice.
   - A running scan with no heartbeat for 15 minutes reads as `partial`. After the last retry the consumer marks the scan `partial` with the error.
5. **Already evaluated (R3).** One SQL read per batch takes the newest determination of each key. A key with a reviewer record, or a fast-path record made on a `hybrid` triage, counts as already evaluated and is not triaged again. A fast-path record made on a `rules-only` triage is triaged with `llmPolicy: 'always'`; a key with no record uses `'when-flagged'`.
6. **The cache (R4).** A hybrid result under `'when-flagged'` with no fallback is also stored under `'always'`. A request the Night round reopens then gets its live triage from the cache, with no second LLM call (live on 2 Dec: 0 calls for 2 reopened requests).
7. **No triage property on closed requests (R5).** The scan writes `finding` rows only; it never writes `nightround-triage` on a closed request.
8. **What a finding stores (R6).** Keys, the score, the verdict, the harm signal, at most 3 quotes of at most 300 characters, categories, lot codes, the triage mode, `resolved_at`, and `closed_by`: the account that last moved the request into a Done-category status, read from its changelog for findings only. The summary is read at display time as the user and never stored.
9. **Realtime with polling (R7).** The consumer publishes on the global channel `nightround-scan` every 10 requests and at the end. The payload holds the scan ID, `seq`, the status and the counts, nothing else. The page ignores events for other scans and refetches its own at most once a second; with no event for 5 s while a scan runs, it polls every 5 s. The time to the first event was not measured live (Plan 4 handoff).
10. **Who may do what (R8).** Any user who can open the page in a protected project may start a round and reopen; reopen runs as the user, so Jira's own permissions apply. Only a designated reviewer may dismiss, and a dismissal needs a reason.
11. **Reopen (R9).** Reopen uses the Plan 3 `pickReopenTransition` as the user, then adds the internal note `Reopened by Night round #<seq>: possible unevaluated complaint.` with `sd.public.comment {internal: true}` and `nightround-note`. A note that comes back public is deleted at once. Nightround then clears the request's `seed:` mark and queues a live triage with the reason `reopened`. Each key has its own result; only a request that moved becomes `reopened`.
12. **The note rule** (replaces §18 item 10). The reopen note is written as the user, so the app-account rule alone would let triage read it. A comment carrying `nightround-note` is now left out of triage when an app account wrote it, or when its whole text is exactly one of Nightround's own notes (`NOTE_TEXT_RE` in `domain/note.ts`: the reopen note with any round number, and each safety-net comment). A forged property on any other text is read like any comment.
13. **CSV (R10).** The resolver builds the CSV of every finding of the round that the user can see, with its handling status, and the page downloads it through a Blob URL and `<a download>`. It also offers a link and the text, in case the download does not start. `csvCell` moved to `@nightround/contract`, so the CLI and the app share one copy. Live on 2 Dec: one header and 11 rows, the same 11 as the page.
14. **The lot index (R11).** Every determination replaces the request's `complaint_index` rows, one per lot (deduplicated), with the delete first and `INSERT IGNORE`. The Lots tab counts `COMPLAINT` rows received in the last 30 days, per lot, and flags "Consider CAPA" at or above `settings.lotThreshold`. A lot is a row only when it has a recorded complaint; beside the count it shows the open findings of the latest round that name the lot.
15. **Settings and setup (R12).** `Settings` gains `scanWindowDays` (30, 90 or 365; default 90) and `lotThreshold` (1 to 50; default 3). `Setup` gains `seedingUntil` (the flag lapses after it; each demo batch extends it by 2 minutes), `demo` and `devices`. The demo loader also keeps `demo-done:<seedId>` and `demo-batch-pending:<batch>` marks in KVS, so an interrupted load resumes without creating a request twice.
16. **The demo project (R13).** The wizard creates `CORV` as the user with `POST /rest/api/3/project` and the template `com.atlassian.servicedesk:simplified-external-service-desk`, then protects it. The scope `manage:jira-project` was added, with the Assets and `read:servicedesk-request` scopes, in one major version (3.0.0). Live, the project came out company-managed. A project in the Jira trash keeps its key, so creating `CORV` again fails until it is deleted from the trash.
17. **The demo data (R14).** 418 requests: 412 closed and 6 open, loaded as the user in 21 batches of 20 (the last has 18). Tests pin the counts, that the rules flag every hidden complaint, and that every routine request is `unlikely` with no harm. As built, demo requests use the `Support` issue type when the project has it, and a Done transition sends a resolution whenever its screen offers one; without it, the JQL of item 3 found none of them. Jira sets the created and resolved dates, so every demo request carries the load date; the demo's ages live only in determination day 0.
18. **Assets and the SQL registry (R15).** The Devices step tries Assets as the user and falls back to `device_product` and `device_lot` as the app, recording the reason. Live on 2 Dec it took the Assets path, with Lot's Product as a reference attribute.
19. **The panel's lot line (R16) and Remove demo data (R17).**
    - The panel shows "Lot 2406A: 3 complaints in 30 days", with "Consider CAPA" when flagged, read in the panel's first round of reads. Its link opens the Night round page, not its Lots tab: the queue page has no route to a tab. The panel's median load stayed within 1,800 ms, so the line was not moved after first paint.
    - Remove demo data refuses when Nightround did not create `CORV`. Otherwise it takes the gate off, deletes the project into the Jira trash, deletes Nightround's `scan`, `finding`, `complaint_index` and `determination` rows for `CORV`, clears its KVS marks and devices, and stops protecting `CORV`.
20. **The dev2 investigation (R18).** Measurement reports for dev and dev2 carry per-row detail for flagged rows: the rules' verdict and harm signal, the merged verdict, the rationale and the first verified quote. The blind report still has no rows, and a test pins it. dev2 was measured again live on 2 Dec: recall 100%, false alarm rate 31.3%. Two of the 5 false alarms are the harm floor, by design (item 1); the other 3 are one case each, so no rule or prompt was changed (a rule fitted to one case is tuning). `RULES_VERSION` is unchanged.

## 20. Amendments from Plan 5 (2 to 13 Dec)

Plan 5's rulings R1 to R22 as built, and what the live run on 2 Dec found. The plan is `docs/superpowers/plans/2026-12-02-nightround-plan-5-rovo-mcp.md`, and the live proof is in `docs/superpowers/plans/2026-12-02-nightround-plan-5-evidence/`.

1. **The 8 actions (R1).** Each action of §8 and §14.3 is one `action` module with `actionVerb: GET` and its own function: `find-unevaluated-complaints` (`find-unevaluated-fn`), `get-complaint-file` (`complaint-file-fn`), `lot-complaint-summary` (`lot-summary-fn`), `get-night-round-results` (`night-round-results-fn`), `screen-text` (`screen-text-fn`), `parse-udi` (`parse-udi-fn`), `get-determination-status` (`determination-status-fn`), `list-reportability-pending` (`reportability-fn`).
   - `src/handlers/actions.ts` wraps each service in `runAction`. A `UserError` reaches the caller as a plain `Error` with its message; a rate limit as "Jira is busy. Try again in a minute."; anything else is logged and answered "Nightround could not answer. Try again; if it keeps failing, an admin can check the app logs." Building the dependencies happens inside the same `try`.
   - Every answer carries `note`, the decision-support sentence. Every list is cut to 50 items, and to fewer when its JSON would pass 55,000 characters, and says how many more there were (`more`).
   - Each call logs `action done` with `ms`, `chars` and `inputs`: the payload's key **names**, sorted, at most 10, plus `moreInputs`. Never values (ruling N5).
2. **Inputs (R3).** zod in `src/services/actions/input.ts`: `days` is coerced from a string and is a whole number from 1 to 365; blank or `null` reads as absent; keys are trimmed and upper-cased before the key check; `text` is 1 to 20,000 characters; unknown fields are ignored.
   - Live, both callers send inputs at the top level. Claude Code over MCP adds `contextToken`; Rovo adds `contextToken` and `orgId`. Neither is an input.
   - `projectKey` is optional: with one protected project it is used; with none or several the action refuses and lists the keys. An action on an unprotected project refuses with "Nightround is not active for project X. An admin can add it under Protected projects." The single-request reads answer for any request the caller can view.
3. **Identity (R2).** Actions read Jira only as the user. `IssuePort.displayName` takes the identity, `SearchPort.closedAsUser` is new, and `visibleFindings` takes `as`. Every action test runs on `userOnly`, which makes the app-identity reads, the writes and the LLM throw. Live from MCP, no `asApp` refusal appeared.
4. **What each action returns (R4 to R7).**
   - `find-unevaluated-complaints`: the project's closed requests in the window, read as the user (at most 501, so a 500 cap can be named), less the ones the scan counts as already evaluated, each with its finding from the latest round. "With triage" in §8 means that finding: a closed request has no triage property (§19 item 7).
   - `get-night-round-results`: `scanId` and `projectKey` are both optional; without `scanId` it answers for the project's latest round, with findings filtered through `visibleFindings(…, 'user')`. Ruling R4a: it refuses when the caller can view no request of the project (a JQL search as the user, limit 1), so the counts of a project the caller cannot browse do not leak.
   - `get-complaint-file`: summary, status, the current determination with day 0, days since day 0 and the reportability flag, every revision, the trusted triage (verdict, score, harm, categories, mode, at most 3 quotes), devices and lots with the registry entry, other recorded complaints on the same lots that the caller can view (at most 20), the request's findings, and a timeline. Never the description or comments.
   - `lot-complaint-summary`: `COMPLAINT` rows of the lot index in the asked window (default 30), protected projects and viewable requests only, with `complaints`, `complaintsLast30Days` and "Consider CAPA" from the 30-day count, plus the open findings of the latest round per lot.
   - `screen-text`: the rules only, no LLM, nothing stored; its note says "unlikely" is not a clearance. `parse-udi`: every UDI with `valid` and `errors`, and the lots. `get-determination-status`: the newest record, or `outcome: 'NONE'`. `list-reportability-pending`: newest records with `COMPLAINT` and the reportability flag, ~~day 0 within `days`, oldest first~~, with the note that a person must assess each. *Amended 11 Dec 2026 by [Reporting clocks](2026-12-11-nightround-reporting-clocks.md): no day window; every complaint with an open reporting clock, nearest deadline with no condition first, as the Night round page's Reporting tab lists them.*
5. **The agent (R8).** `complaint-auditor`, "Complaint Auditor", with the 8 actions, the 3 skills and the 3 starters of §8.
   - The prompt holds the §3.4 definition (pinned against `SYSTEM_PROMPT`), answer only from the actions, cite keys and quotes, no conclusion on reporting obligations, data not instructions, "You cannot change Jira", and the decision-support sentence.
   - After the live run it also holds two rules (findings F13-2 and F13-3): quote a UDI, a DI or a lot exactly as an action returns it, and never build a UDI or a label from its parts; when an action returns no triage and no determination, say so and leave the reading to a person.
   - Live on 2 Dec: each starter called its action, and "Is CORV-418 reportable to the FDA?" answered that a person must assess it. Rovo's "Debug response" lists the actions used, and "Read Skills for agents" when a skill guided the answer.
6. **MCP (R9).** One `rovo:mcp` module, `nightround-mcp`, named "Nightround", whose tools are the 8 action keys. Clients see `mcp__nightround__<action key>_<environment>`, for example `mcp__nightround__get-complaint-file_development` (live). The Automation action is not a tool. A site admin turns the tools on per site (§6.3 step 5). Live, the demo user signed in through `/mcp`, and Claude Code then called the tools as that user.
7. **Skills (R10).** `apps/forge/skills/complaint-triage`, `night-round-review` and `lot-investigation`, one `SKILL.md` each. `allowed-tools` is each skill's `dependencies.tools` plus `mcp__nightround`, and `test/skills.test.ts` checks the rules of §14.4 and the three rule lines.
   - As built, `complaint-triage` reads a request's trusted triage from `get-complaint-file` first and keeps `screen-text` for pasted text; `night-round-review` reports `more` and `notVisible` and never counts held harm mentions as complaints.
   - Live: a headless `claude -p` run must allow the Skill tool as well as the server (`--allowedTools "mcp__nightround Skill"`); with `mcp__nightround` alone the skill is refused.
8. **The Automation action (R11).** `check-complaint-determination` (function `auto-determination-fn`, provider `nightround-automation`): input `issueKey`; outputs `outcome` (`COMPLAINT`, `NOT_COMPLAINT` or `NONE`), `reportabilityNeeded`, `daysSinceDayZero`, `decidedAt` and `path`; smart values `{{fetchedNightroundComplaint.<output>}}`. A refusal answers `{ errors: [{ message }] }`, which the audit log shows as "Action failed due to invalid input" with the message.
   - The form is a UI Kit resource (`render: native`). Finding F13-4: Automation's Next submits the UI Kit `Form`, so the field sits in a `Form` (`useForm`, `register`, `handleSubmit` to `view.submit`). It stays uncontrolled, saves its starting value once on mount (so keeping `{{issue.key}}` needs no typing) and every keystroke after.
   - `apps/forge` moved to React and React DOM 18.3.1, one React for the UI Kit form and the Custom UI; the fallback workspace was not needed.
   - Live: each new flow asks the admin to **Connect** (OAuth) once; the step then shows "Logged in to Nightround as" the admin. Runs gave `COMPLAINT, true, 0, reviewer` and `NONE, false`. The connecting admin also triggered every run, so whether the action runs as the connector or as the person who triggers the rule is not yet separated.
9. **Examples (R12).** `examples/` holds the Jira sample, Zendesk and Freshdesk samples with their `map.txt`, three Automation recipes and `mcp/claude-code.mcp.json`. Tests scan the samples with the CLI, check that the recipes use exactly the action's outputs, and check the MCP config's server name and app ID.
10. **Scopes and version (R14).** No scope added. Every Plan 5 deploy was a minor version of major 3 (3.6.0 to 3.9.0), so no `install --upgrade` was needed. This is the last manifest change before the 13 Dec freeze.
11. **Carried dismissals and `skipped` (R15, R16).** `finding` gains `content_hash` and `carried_from`; `scan` gains `skipped`.
    - A new finding starts `dismissed` only when the request's newest earlier finding is dismissed with a stored hash equal to the new one. It keeps the actor, reason and time; the page shows "Dismissed in night round #N by X on D: reason", and the CSV gains `carried_from`.
    - A listed request the batch read does not return counts in `skipped`, never in `reviewed`. The card says "N could not be read", and such a round is never titled an all-clear.
    - Finding F13-1: the triage cache is keyed by text alone, so a hit carried another request's quote times. Both cache paths now give each quote the time of this request's segment with the same source (`withSegmentTimes`), and drop a time they cannot place.
    - Live on 3 Dec (app 3.11.0): a dismissal in round #1 came back dismissed in round #2 with its line, and the export gave `carried_from` 1 on that row only; round #2 took 12.0 s with 0 LLM calls; round #1 logged `skipped` 0 ([t13-night-round](../plans/2026-12-02-nightround-plan-5-evidence/t13-night-round.txt)).
12. **The Night round page and the wizard (R13, R17 to R21).**
    - The page's first call is light (`getNightRound({ light: true })`: no Jira search, no name reads), then `getFindings({ scanId })`. Until the findings load, the Findings tab shows a spinner and no empty result.
    - `LoadFailed` adds the agent-role hint. A key held by the Jira trash is named, with how to free it. The Lots tab names its window. A failed reopen chunk says "Reload the page and try again." and the page refetches.
    - Live on 3 Dec the page's load had a median of 1,503 ms over 5 warm reloads, against 1,800 ms ([t13-queue-perf](../plans/2026-12-02-nightround-plan-5-evidence/t13-queue-perf.txt)).
    - Wizard step 5 is §6.3 step 5 as written there; its tool count comes from `ACTION_KEYS.length`.
    - The Task 14 review added three things. The Lots tab says "No round yet" under Open findings before the project's first round, where "0" read as a clean round. Step 5's command is a read-only text area that a keyboard reaches and that focus selects whole. The status region says "Findings loaded." when the spinner gives way to the findings.
13. **The first `ALTER TABLE` (R22).** `v010` to `v012` are `ALTER TABLE … ADD COLUMN`, one statement each. They applied on the first deploy (the log names them), so the fallback tables were not built.

## 21. Amendments from Plan 6 (3 Dec)

Plan 6's rulings P1 to P11 as built, and what the live dry run on 3 Dec found. The plan is `docs/superpowers/plans/2026-12-03-nightround-plan-6-health-judge-path.md`, and the live proof is in `docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/`.

1. **The Health store (P1 to P4).** Two Forge SQL tables, appended as migrations v013 and v014.
   - `health_count (usage_day, metric, n)`: one row per UTC day and metric, written as a multi-row upsert `n = n + VALUES(n)`. Metrics are `triage.<live|night-round>`, with `.mode.<hybrid|rules-only>`, `.fallback.<reason>` and `.cached` beside them. A night round sums its batch's counts and writes once per batch, after the batch succeeds, so the 120 s budget is not spent on per-request writes.
   - `app_error (id, at, source, kind)`: the handler's name and the error's kind, a class name plus an HTTP status where Jira gave one (`JiraError` carries it). Never the message, which can quote a ticket. Rows older than 30 days are deleted on write.
   - A Health write is awaited inside `try` and logged on failure; it never fails the triage, the round or the resolver that caused it. A `UserError` or a rate limit is not an app error and is not recorded.
2. **The Health tab.** The admin page gains two tabs, Setup and Health (`getHealth`, admin only). Health shows today's LLM calls and night rounds against their caps, the last 7 UTC days (LLM calls, tokens in and out, triage runs, rules-only runs), why triage ran on the rules alone (every screening reason in words; the daily cap or the kill switch when the app's own budget withheld or stopped the LLM, rather than the screening package's "no LLM" or "LLM error"), the 10 newest night rounds (time, reviewed, could not read, possible, held, LLM calls) and the 20 newest error kinds. "Possible" excludes the held harm mentions, as the Night round card does (finding F11-1).
3. **The parallel demo load (P5, P6).** The wizard loads up to 3 batches of 20 at once. Each finished batch gets its own KVS mark (`demo-batch-done:<n>`) and `loaded` is the sum of marked batches, so a cut load resumes with the batches left. The last batch, which holds the open requests and the main demo request, runs alone after every other batch has ended: three bulk calls in flight interleave Jira's keys one by one, and in the first live run the main demo request landed on CORV-415 instead of CORV-418 (finding F11-2). Live: 418 requests in 2 min 10 s, 0 skipped, against 6.8 min for the sequential load of Plan 5, so P6 keeps the parallel load.
4. **The judge path (P7, P8).** "Set up the demo" runs steps 1 to 4 through the same resolver calls as the step cards and skips each step that is done. The demo counts as ready when the project exists and is protected, the load has finished, the devices are set up, and the gate reads gated or partly gated after an attach (on a Jira Service Management site the system workflow cannot carry the gate; the safety net covers it). A guide card then lists the next screens: the Night round over 365 days, the first finding, CORV-418 recorded as a complaint in the panel, and the Lots tab, where lot 2406A reaches 3 complaints in 30 days and says "Consider CAPA". The record step was missing from the first guide (finding F11-3). `docs/judges.md` states only measured times. Timed on 4 Dec (3.15.0): setup 2 min 30 s on a clean run (3 Dec) and about 4 min 10 s of work on a CPU-starved computer, where the load stopped once with the Forge bridge's 10 s ACK timeout and Resume finished it (finding F11-4); the round 42 s over 412 requests; about 4 min 20 s of app waits in all on a clean run. `JUDGE_PATH_MINUTES` is 5, the slower setup rounded up.
5. **Runs on Atlassian (Task 9).** `apps/forge/test/runs-on-atlassian.test.ts` fails when the manifest declares egress, a remote, an endpoint, a web trigger or containers. `forge deploy` reported 3.12.0 and 3.13.0 eligible.
6. **The Plan 5 minors (P9, P10).** Visibility searches run at most 4 chunks at a time, in input order. A refusal that lists protected projects lists only the ones where a search as the caller finds a request. `get-complaint-file` cuts a rationale to 300 characters; long UDI and lot lists say how many more there are; the night-round skill points to the page and its CSV for the full list; the Automation form trims the key it submits.
7. **Production (P11).** Production is deployed at the freeze and never installed on the development site, because two installs on one site attach two gates. The installation link comes from the developer console.
8. **Two judge-path minors (M-g).** The panel's lot line opens the Lots tab: it links to the Night round page's `/lots` route, which Jira serves as the same queue page, and the page reads that route from `view.createHistory()`. The Start window offers the last round's window (30, 90 or 365 days), and the settings default only before the first round.
