# Nightround Plan 2: spike results

Plan: `docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md`. Spec: `docs/superpowers/specs/2026-11-18-nightround-design.md` §10.

The probes ran from `apps/forge-probe`, a throwaway Forge app, on a Forge demo development site. This file writes that site as `<demo-site>`. Its hostname, cloud ID, account IDs and the web trigger URL are never recorded.

## Summary

| # | Test | Result | Decision | Spec change |
|---|---|---|---|---|
| S1 | Demo site: Rovo Chat, Assets workspace, JSM template with a Resolve transition | PASS | Wizard uses `simplified-external-service-desk` | §6.3 names the template |
| S2 | Attach the validator by REST; a ticket is blocked without a determination | PASS | Wizard attaches the gate with `workflows/update` as the app; issue types on the system workflow `jira` are reported as not gated | §6.3 step 4, §9, §13, §17 |
| S3 | Jira expression reads the determination property | PASS | Gate expression E2 (outcome is COMPLAINT or NOT_COMPLAINT) | none |
| S4 | JQL on indexed issue properties; `IS EMPTY` | PASS | JQL uses the search alias; `IS EMPTY` worked but stays a pre-filter only | none |
| S5 | Assets create and AQL read `asUser` from the admin page | PASS | `AssetsRegistry` is the default; `SqlRegistry` stays the fallback | §4.3, §3.2, §13, §17 |
| S6 | Rovo agent + action + `rovo:mcp`, called from Claude Code | PASS | Keep agent and MCP; tool names carry the environment, so skills pre-approve the server (`mcp__nightround`), not tool names | §6.3 step 5, §16 |
| S7 | Forge LLM latency in an async consumer; `list()` | PASS | `claude-haiku-5-5`; `maxLlmChars` 6,000; Plan 3 raises the output budget to 1,500 and fixes a JSON-tail parse failure | §5.3 output budget |
| S8 | Create a JSM project `asUser`; issues with `properties` in the create call | PASS | Seed property goes in the create call; bulk create allowed | none |
| S9 | Workspace packages bundled by `forge deploy` | PASS | Plan 3 imports `@nightround/*` from the workspace | none |
| S10 | `rovo:skill` used by the agent; same folder in Claude Code | PASS | Skills folder lives in the app folder; `allowed-tools` lists the action keys and `mcp__nightround` | §3.3, §14.4, §14.6 |
| S11 | Automation action in a JSM rule; issue-property smart value | PASS | Keep `nightround-automation`; each action ships a UI Kit config form that saves with `view.submit` | §3.1, §16 |

Result values: **PASS**, the spec's success criterion holds. **FALLBACK**, the spec's fallback is taken. **PARTIAL**, part holds; the section says which part and what the spec does.

## Environment

| Item | Value |
|---|---|
| Dates | 19 Nov 2026 onward |
| Node | 24.22.2 (nvm), used for the Forge CLI only; the workspace build and tests stay on the machine's Node 24.12.0 |
| Forge CLI | `@forge/cli` 15.1.0, logged in with a Forge-scoped API token |
| `@forge/*` | api 8.5.0, bridge 7.3.0, events 3.0.10, kvs 2.1.2, llm 1.0.10, react 12.5.0, resolver 2.0.2 |
| Forge runtime | `nodejs24.x`, which reported Node v24.22.3 |
| App environment | development |
| Site | Forge demo development site from `forge site provision`, expires 17 Feb 2027 |

## Prerequisite findings (18 Nov)

- The `forge` on the development machine's PATH is Foundry's Solidity tool. The Atlassian CLI is `@forge/cli`, a devDependency of `apps/forge-probe`, run as `npx forge`.
- `@forge/cli` 15.x refuses to start on Node 24.12.0: it requires `^22.23.4 || ^24.22.1 || >=26.12.1`.
- `@forge/cli` 15.1.0 offers authenticated (HMAC) web triggers (`forge webtrigger create --readSecretKey`). Spec §13 and §16 say HMAC is not supported yet. This was seen in the CLI's own help text; the docs were not checked.

## Checkpoint A (19 Nov)

Proof: `2026-11-18-nightround-plan-2-evidence/checkpoint-a-*.txt`.

- `forge login` takes an API token with scopes whose app is Forge, not a classic token.
- `forge register` requires a Developer Space, and every new Forge app must belong to one. With no space, the CLI asks for a name to create one. The prompt needs a terminal, so the user ran `register` themselves.
- `forge site provision` has no status command. Running it again prints the active demo site and does not provision a second one.

## S1: demo site

- **Date:** 19 Nov 2026
- **Probe:** `s1-site` as the app through the web trigger. Rovo was checked in the signed-in user's browser.
- **Evidence:**
  - `serverInfo.deploymentType` is `Cloud`.
  - Assets: `GET /rest/servicedeskapi/assets/workspace` returns 200 with 1 workspace, as the app.
  - 10 seeded JSM projects: CLSD, ENGS, FAC, HAM, HR, INV, ITO, ITS, MS, SECOPS.
  - Application roles: `jira-customer-service`, `jira-product-discovery`, `jira-servicedesk`, `jira-software`.
  - Rovo: the top bar shows "Ask Rovo" and "Open Rovo Chat". The chat answered "What can you do?" in about 15 seconds. The agent picker lists agents such as Work Item Planner and Customer Insights, plus "Create agent".
  - The first `s1-site` call, right after a deploy that followed a stopped `forge tunnel`, returned 424 Failed Dependency from the web trigger with no function log. A retry 30 seconds later passed.
  - `forge install` warns that the demo site is a production site for a development app.
  - Templates (from S8, all company-managed). Transitions into Done-category statuses; every one is DIRECTED, none GLOBAL:
    - `com.atlassian.servicedesk:simplified-external-service-desk` (NRPA, NRPB). "Service Request Fulfilment" workflow: "Resolve this issue" → Resolved, "Close" → Closed, "Cancel request" → Canceled. "Jira Service Management default workflow": "Mark as done" → Done. The shared system workflow `jira` also appears: "Resolve Issue" → Resolved, "Close Issue" → Closed.
    - `com.atlassian.servicedesk:company-managed-general-service-project` (NRPC). "Default ESM workflow" and "Simple ESM workflow": "Resolved" → Done. "Jira Service Management default workflow": "Mark as done" → Done.
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-s1-site.txt`, `s1-rovo.txt`, `s1-templates.txt`, `s1-deploy.txt`, `s1-logs.txt`, `s9-install-user.txt`.
- **Result:** PASS. Rovo Chat works, an Assets workspace exists, and the company-managed template has a Resolve transition into a Done-category status.
- **Decision:** the wizard creates "Corvane Support" from `com.atlassian.servicedesk:simplified-external-service-desk`, the NRPB template.
- **Spec change (Task 14):** §6.3 step 1: replace "from a built-in JSM template" with "from the JSM template `com.atlassian.servicedesk:simplified-external-service-desk` (company-managed; S1/S8 in §17)".

## S2: validator attached by REST

- **Date:** 19 Nov 2026
- **Probe:** every op ran as the app through the web trigger. The `probe-gate` module uses the S3 expression E2. The rule was variant a, with no `strip` and no override.
  - `s2-capabilities` on NRPB listed `probe-gate` with `ruleKey` `forge:expression-validator` and an id equal to the key the probe sends.
  - `s2-update` on NRPB, which has issues. The first dry run failed validation with `NON_EDITABLE_WORKFLOW`, "You cannot edit system workflows.": the project's issue types use the shared system workflow `jira` as well as the project's own two. The probe now leaves out workflows named `jira` or marked not editable. The next dry run was clean, and the real run applied.
  - `s2-create` on NRPA, which was empty: dry run, then the real run.
  - `s2-block-test` on NRPB (New Feature), on NRPA, and on NRPB with the issue type mapped to `jira` (Developer escalation). `s2-scheme` read NRPB's issue type mapping.
- **Evidence:**
  - Update path: validation 200 with no errors; `workflows/update` 200, `ruleUpdateErrors` null, no task. Afterwards every Done-category transition in "NRPB: Service Request Fulfilment workflow" ("Cancel request", "Resolve this issue", "Close") and "NRPB: Jira Service Management default workflow" ("Mark as done") has the gate. The system workflow `jira` ("Resolve Issue", "Close Issue") has none.
  - Create path: validation 200; `workflows/create` 200; `POST /workflowscheme` 201; `PUT /workflowscheme/project` 204 on the empty project. Every Done-category transition of the new workflow has the gate. The probe copied the project's first workflow, which here was the system workflow `jira`, and made it the scheme default, so NRPA lost its JSM workflows. A real wizard must map each issue type.
  - NRPB's scheme: New Feature and Bug use the JSM default workflow, Support uses Service Request Fulfilment, and Developer escalation uses `jira`.
  - Block tests:

    | Project (issue type) | From | Transition | Status | Gate message |
    |---|---|---|---|---|
    | NRPB (New Feature) | Open | Mark as done | 400 | yes |
    | NRPB (New Feature) | Work in progress | Mark as done | 400 | yes |
    | NRPA | Open | Resolve Issue | 400 | yes |
    | NRPA | Open | Close Issue | 400 | yes |
    | NRPA | In Progress | Resolve Issue | 400 | yes |
    | NRPA | In Progress | Close Issue | 400 | yes |
    | NRPB (Developer escalation, system workflow) | Open | Resolve Issue | **204, leaked** | no |

    On NRPB and NRPA, an outcome of `MAYBE` was blocked (400, gate message), and a valid `NOT_COMPLAINT` written just before the transition let it through (204). Read-after-write holds.
  - UI (NRPB-10, in the user's browser): "Mark as done" opens a transition screen that requires Resolution. Update shows the gate message as an inline red banner at the top of the dialog, not as a flag: "A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)." While the dialog is open, the status pill behind it reads "Done"; after Cancel, Discard and a reload, the issue is still Open.
  - Not tried: the Service Request Fulfilment workflow, which NRPB's Support type (10011) uses and which holds "Cancel request", "Resolve this issue" and "Close". Its transitions carry the gate according to the workflow read-back (`probe-s2-update.txt`), but no block test or UI test ran on them. The walker follows one path and sees only the transitions the app is offered, so it cannot by itself show that every Done transition is blocked (Review Focus 1, found by the final review).
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-s2-*.txt`, `s2-ui.txt`, `s2-ui-block.png`, `s2-deploy.txt`, `s2-lint.txt`.
- **Result:** PASS. The update path attached the gate as the app on a project that has issues, the create path worked on an empty project, and the block test passed on both. Two gaps:
  - Issue types mapped to the shared system workflow `jira` cannot be gated by either path, because it cannot be edited.
  - The Service Request Fulfilment transitions, "Cancel request" among them, are gated by the read-back only. So §6.3 step 4's block check runs on every gated workflow, and Plan 3 also tries a customer's cancel from the portal.
- **Decision (19 Nov, Task 8):** update path works (asApp). The wizard attaches the gate with `workflows/update` as the app. Issue types on a workflow that cannot be edited are reported as not gated and covered by the safety net.
- **Spec change (done in Task 8):**
  - §6.3 step 4 is rewritten. It names the update path as the app and the rule key, and says what happens to workflows that cannot be edited: they are left out, listed as "not gated", and covered by the safety net. Demo tickets use a gated issue type.
  - §9 has a new row for a workflow that cannot be edited.
  - §13 and §17 record the decision.

## S3: Jira expression on an issue property

- **Date:** 19 Nov 2026
- **Probe:** `s3-expression` on NRPB-7 as the app. For each case it sets or deletes `nightround-determination`, then evaluates E1–E4 with `POST /rest/api/3/expression/evaluate?expand=meta.complexity`.
- **Evidence:** every evaluation used `evaluate` and cost 1 of 10 expensive operations.

  | Case | Expected | E1 | E2 | E3 | E4 |
  |---|---|---|---|---|---|
  | absent | false | false | false | false | false |
  | complaint | true | true | true | true | true |
  | not-complaint | true | true | true | true | true |
  | unknown-outcome | false | **true** | false | false | false |
  | no-outcome | false | **true** | false | false | false |
  | bare-string | false | **true** | false | false | false |

  E1 checks presence only, so it passes values the gate must block. E2, E3 and E4 are right in every case, including a bare string, which evaluates to false rather than an error. Proof: `2026-11-18-nightround-plan-2-evidence/s3-table.txt`, `probe-s3-expression.txt`, `probe-make-issue.txt`.
- **Result:** PASS. `chosen` is E2.
- **Decision:** the gate expression is `['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')`.
- **Spec change:** none

## S4: JQL on indexed issue properties

- **Date:** 19 Nov 2026
- **Probe:**
  - The manifest gained two `jira:entityProperty` modules. One indexes `nightround-triage.verdict` as `nrProbeVerdict`; the other indexes `nightround-determination.outcome` as `nrProbeOutcome`. The probe aliases keep the `nightround*` names free for Plan 3. `forge lint` reported no issues.
  - `s4-jql` ran as the app on NRPB, one run. It created three issues:
    - NRPB-11: triage `likely` and determination `COMPLAINT`;
    - NRPB-12: triage `unlikely` only;
    - NRPB-13: no properties.
  - It then polled `POST /rest/api/3/search/jql` every 2 seconds until each query returned the expected keys.
  - Finally it created a fourth issue, wrote its triage property, and searched for it at once, with and without `reconcileIssues`.
- **Evidence:** every query returned 200.

  | # | JQL (after `project = NRPB AND key in (NRPB-11, NRPB-12, NRPB-13) AND`) | Expected | Last keys | Matched after |
  |---|---|---|---|---|
  | Q1 | `nrProbeVerdict = likely` | NRPB-11 | NRPB-11 | 0.6 s |
  | Q2 | `issue.property["nightround-triage"].verdict = likely` | NRPB-11 | NRPB-11 | 0.9 s |
  | Q3 | `nrProbeOutcome = COMPLAINT` | NRPB-11 | NRPB-11 | 1.3 s |
  | Q4 | `nrProbeOutcome IS EMPTY` | NRPB-12, NRPB-13 | NRPB-12, NRPB-13 | 1.5 s |
  | Q5 | `nrProbeOutcome IS NOT EMPTY` | NRPB-11 | NRPB-11 | 1.7 s |
  | Q6 | `nrProbeVerdict != likely` | NRPB-12 | NRPB-12 | 1.9 s |

  - Each query matched on its first try. The times are when each query ran in the first pass, so the real index delay is under 0.6 s.
  - Q6 left out NRPB-13, which has no property. `!=` does not match an issue that lacks the property, so excluding by value needs `IS EMPTY` as well.
  - Read-after-write: a search right after the write found the fourth issue without `reconcileIssues` and with it (`plain: true`, `reconciled: true`).
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-s4-jql.txt`, `s4-lint.txt`, `s4-deploy.txt`.
- **Result:** PASS. Q1, Q2 and Q3 matched, and on this site `IS EMPTY` and `IS NOT EMPTY` work on an indexed property too.
- **Decision:**
  - Plan 4 uses the search alias, for example `nightroundOutcome = COMPLAINT`. `issue.property[...]` also works and needs no alias.
  - The index delay seen was under a second.
  - `IS EMPTY` worked here (Q4, Q5), but Atlassian does not document it. Spec §6.2 and §15 item 6 keep excluding tickets that have a determination through the `determination` table. Night round may use `IS EMPTY` only as an optional pre-filter.
- **Spec change:** none. The task names no spec change for a PASS, and §6.2 already avoids relying on `IS EMPTY`. Task 14 adds the S4 row to §17.

## S5: Assets from the admin page

- **Date:** 19 Nov 2026
- **Probe:**
  - `s5-assets` ran as the user from the admin page. It created schema `NRPROBE`, then a Product type with a UDI-DI text attribute and one object, then a Lot type with a Product reference attribute and one object. It then ran two AQL reads with `POST /object/aql`.
  - The reference attribute failed with the brief's body: `{name, type: 1, typeValue: <Product type id>}` returned 400 with empty `errors`, so the run fell back to a text attribute. The error named no field, and a rerun of `s5-assets` would create the types a second time. So a new op, `s5-reference`, retried the reference on the existing types:
    - it read the reference attributes of the site's other schemas;
    - it took their reference type id as `additionalValue`;
    - it created a second Lot (`2406B`) that points at the Product;
    - it read the Lot back through the reference.
  - `GET /config/referencetype` would list reference types, but it needs the scope `read:cmdb-config:jira`. Without it, the user call threw "Authentication Required", so the op does not call it.
  - `s5-read` ran as the app through the web trigger.
- **Evidence:**

  | Step (as the user) | Status |
  |---|---|
  | create schema | 201 |
  | list icons | 200 |
  | create Product type | 201 |
  | create UDI-DI text attribute | 201 |
  | create Product object | 201 |
  | create Lot type | 201 |
  | create Product reference attribute, `{name, type: 1, typeValue}` | 400, empty `errors` |
  | create Product UDI-DI text attribute (fallback) | 201 |
  | create Lot object | 201 |
  | `s5-reference`: create the reference attribute, `{name: "Product", type: 1, typeValue: <Product type id>, additionalValue: <reference type id>}` | 201 |
  | `s5-reference`: create Lot `2406B` with the Product's object key as the value | 201 |

  - AQL as the user:
    - `objectType = "Product" AND "UDI-DI" = "<GTIN>"`: 200, count 1;
    - `objectType = "Lot" AND Name = "2406A"`: 200, count 1;
    - `objectType = "Lot" AND Product = "Corvane Tidal"` (the Product's label): 200, count 1;
    - `objectType = "Lot" AND Product."UDI-DI" = "<GTIN>"`: 200, count 1.
  - The reference type came from another schema ("Depends On" in `A_BP`), and Assets accepted it for the probe schema.
  - AQL as the app: `s5-read` found the schema and returned 200, count 1. On this site, reads as the app work; ECO-1808 did not show for reads.
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-last.txt` (the user runs of `s5-assets` and `s5-reference`), `probe-s5-read.txt`, `s5-deploy.txt`.
- **Result:** PASS. The user identity created the schema, both types and the objects, and every AQL read returned 1. The Lot-to-Product reference works when `additionalValue` carries a reference type id.
- **Decision (19 Nov, Task 8):** Assets works asUser (reference attribute: yes, with `additionalValue` set to a reference type id). `AssetsRegistry` is the default, and `SqlRegistry` is used only where the site has no Assets workspace. AQL reads also work as the app.
- **Spec change (done in Task 8):**
  - §4.3 says S5 created and read the schema. It gives the reference attribute body and the text-attribute fallback for a site with no reference attribute in use.
  - The §3.2 Assets row notes that AQL reads as the app returned 200. Writes stay as the user, from a click.
  - §13 and §17 record the decision. §6.3 step 3 is unchanged.

## S6: Rovo agent and MCP

- **Date:** 19 Nov 2026
- **Probe:**
  - The manifest gained three modules in the development environment:
    - the `rovo:agent` "Nightround Probe Auditor" (`probe-auditor`);
    - the `action` `probe-get-issue` (`actionVerb: GET`, input `issueKey`), whose function key is `probe-get-issue-fn` under the Task 2 ruling;
    - `rovo:mcp` `probe-mcp`, which lists that action as its only tool.
  - `forge lint` reported no issues. The deploy needed no major version, so there was no install upgrade.
  - The action reads the issue and its `nightround-determination` property as the caller (`asUser`) and stores each call under `last:action:probe-get-issue`.
  - `make-issue` created NRPB-15 with a COMPLAINT determination.
  - Agent: in Rovo Chat on NRPB-15, in the user's browser, the agent was picked and asked "What is the determination outcome of NRPB-15?".
  - MCP: on the user's yes (19 Nov), the admin setting was turned on in the user's browser, and `claude mcp add --transport http nightround-probe https://mcp.atlassian.com/forge/<appId>` was run. The server went into Claude Code's local config for `apps/forge-probe`. The OAuth sign-in and the tool call are the user's.
- **Evidence:**
  - The agent answered: "The determination outcome for issue key **NRPB-15** is **COMPLAINT**. Summary: S6 agent check. Status: Open." (screenshot `s6-agent.png`).
  - The stored action record has `at` 04:54:30Z, `issueKey` NRPB-15, `determinationOutcome` COMPLAINT, `status` Open and `summary` "S6 agent check". So the agent called the action, and the action read the property as the user.
  - The admin setting is in Atlassian Administration, under the site's Connected apps, then nightround-probe, then Details, in the **TOOLS** section. Its label is **"Expose tools to MCP-compatible apps"**, it was **Disabled** until an admin clicks **Enable tools** and confirms, and it is now **Enabled** (`s6-mcp-setting.png`). It is not the org-level "Atlassian MCP server" page under Connectors, which only lists allowed AI domains.
  - Before sign-in, `claude mcp list` shows `nightround-probe … (HTTP) - ! Needs authentication`.
  - The user signed in with OAuth from `/mcp` in their own terminal, which reported "Authentication successful. Connected to nightround-probe." After that, `claude mcp list` shows `✔ Connected`.
  - The user's interactive session could not reach the model: first `401 Invalid API key`, then `API error` after an update to 2.1.328. That error is in Claude Code's own call to Anthropic, not in the MCP server. So the question ran headless with `claude -p` in the same folder, on the same sign-in, with model `claude-sonnet-5-5` and `--allowedTools mcp__nightround-probe` (`s6-mcp-call.txt`).
  - **MCP tool call:**
    - The server is `connected`. Its one tool is named **`mcp__nightround-probe__probe-get-issue_development`**: the action key plus a `_development` suffix for the Forge environment.
    - The call `{"issueKey":"NRPB-15"}` returned the raw result `{"issueKey":"NRPB-15","summary":"S6 agent check","status":"Open","determinationOutcome":"COMPLAINT"}`.
    - The app stored the call at 06:16:50Z, as the signed-in user.
  - Proof: `2026-11-18-nightround-plan-2-evidence/s6-lint.txt`, `s6-deploy.txt`, `probe-make-issue.txt`, `probe-last.txt` (the action records), `s6-agent.png`, `s6-mcp-setting.png`, `s6-mcp.txt`, `s6-mcp-call.txt`.
- **Result:** PASS. The Rovo agent called the action, and Claude Code called the same action as an MCP tool over OAuth. Both read the property as the user.
- **Decision:**
  - Keep `rovo:agent` and `rovo:mcp` as specified.
  - MCP tool names carry the environment, as in `<action key>_development`. So docs and skills name the server, `mcp__nightround`, never a full tool name.
- **Spec change (Task 14):**
  - §6.3 step 5 names the admin path and the label "Expose tools to MCP-compatible apps" (Connected apps, the app, Details, TOOLS, **Enable tools**).
  - §16's `rovo:mcp` row adds the tool name form.

## S7: Forge LLM latency

- **Date:** 19 Nov 2026
- **Probe:**
  - The manifest gained an `llm` module (model `claude`), a queue consumer and its function, with a 300-second timeout. Adding `llm` is a major version change, and `forge lint` flagged it as `MAJOR_VERSION_RULE`. On the user's yes (19 Nov), the deploy ran with `--approve MAJOR_VERSION_RULE` (version 3.0.0), then `forge install --upgrade` on the demo site.
  - Every op ran as the app through the web trigger:
    - `s7-models`;
    - `s7-start` and `s7-report`, for 59 cases: dev (18) and dev2 (40), tuning sets reported for context, plus the synthetic L01 at 6,162 characters.
  - Each case was one queue event. The consumer ran `triage()` from `@nightround/screening` with `llmPolicy: 'always'` through `ForgeLlmClient`.
  - run1 used the package's request as it is, with `maxOutputTokens` 600.
  - run1 showed that the replies are cut off, and why (see Evidence). So run2 was used for that cause, not for latency. It repeated the 59 cases with the probe's client overriding the output budget to 1,500 tokens, and recorded the start and end of each reply. `maxLlmChars` stayed at 6,000.
  - One extra one-case run (`diag1`, E06) recorded the end of a long reply.
- **Evidence:**
  - Models from `list()`. All 11 are `active`, and pricing is in credits per million tokens, the same for input and output:
    - `claude-haiku-5-5`: 5;
    - `claude-haiku-4-5-20251001`: 10;
    - `claude-sonnet-5`, `claude-sonnet-5-5`: 20;
    - `claude-sonnet-4-5-20250929`, `claude-sonnet-4-6`: 30;
    - `claude-opus-5-5`: 40;
    - `claude-opus-4-6`, `claude-opus-4-7`, `claude-opus-4-8`, `claude-opus-5`: 50.

    `pickModel()` chose `claude-haiku-5-5`.

  | | run1 (budget 600) | run2 (budget 1,500) |
  |---|---|---|
  | Received | 59 | 59 |
  | Ticket ms p50 / p95 / max | 4,600 / 9,276 / 9,309 | 3,540 / 5,161 / 10,580 |
  | Call ms p50 / p95 / max | 3,754 / 4,695 / 6,153 | 2,778 / 4,840 / 5,203 |
  | Calls (errors) | 93 (0) | 66 (0) |
  | Tickets with a parse retry | 34 | 7 |
  | Finish reasons | `end_turn` 51, `max_tokens` 42 | `end_turn` 66 |
  | Output tokens per call p50 / p95 / max | 457 / 600 / 600 | 307 / 886 / 992 |
  | Tokens per ticket, input / output | 1,306 / 625 | 917 / 448 |
  | Fallbacks | `llm-unparseable` 26, hybrid 33 | `llm-unparseable` 3, hybrid 56 |
  | With the LLM, recall / false alarms (dev + dev2 + L01) | 33/35, 4/24 | 35/35, 5/24 |
  | L01 | `possible`, 2.8 s | `possible`, 2.6 s |

  - **Why run1 replies were cut off.** 42 of 93 calls stopped at `max_tokens`, so the JSON was cut off and could not be parsed. The replies are short, but Haiku 5.5 counts reasoning tokens as output:
    - E06 in `diag1`: the full visible reply is about 600 characters, yet `outputTokens` is 893;
    - run2 calls reached 992 output tokens with every reply complete.

    With a budget of 1,500, no call was cut off.
  - **The 3 replies run2 could not parse.** D16, D17 and E25, all `unlikely`, ended their JSON with a stray `,"` before the closing brace (`"rationale":"…alleged.","}`), on both attempts. `parseLlmAssessment` rejects that. Those tickets fell back to the rules, which is safe for an `unlikely` ticket.
  - L01's complaint sits beyond the 6,000-character cut. In both runs it came out `possible`, not `unlikely`: the merge's safety floor held.
  - The plan expected `slowest` to include L01 (Review Focus 5). It did not, in either run:
    - run1's three slowest were E28, E01 and E30 (1,413, 931 and 546 characters), each with 2 calls;
    - run2's were E06 (1,817 characters, 2 calls, 10.6 s), then E21 and E16 (765 and 1,311 characters, 1 call);
    - L01, at 6,162 characters, took 2.8 s and 2.6 s.

    So a second call after a reply that does not parse sets the p95, not ticket length. §10's fallback "shrink the prompt" is the wrong lever; fixing the replies is the right one.
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-s7-models.txt`, `probe-s7-start.txt`, `probe-s7-report.txt` (run1, run1 again with finish reasons, run2, run2 again with the replies it could not parse), `probe-last.txt` (stored rows of E28 in run1 and E06 in `diag1`), `s7-lint.txt`, `s7-deploy.txt`, `s7-install.txt`.
- **Cost line:**
  - Forge LLM bills in credits. The pricing page gives dollar prices only for older models, so these figures use Haiku 4.5's $1 in / $5 out per 1M tokens. Haiku 5.5 lists half of Haiku 4.5's credits, so they are an upper bound.
  - Per call in run2: 819 input and 400 output tokens, about $0.0028. The ceiling of 300 calls a day is about $0.84 a day, or about $64 from 19 Nov to 3 Feb 2027 if every day hits the cap.
  - That is within §1 measure 4 ($50–80) before the credit discount.
- **Result:** PASS. run1 p95 was 9.3 s with the package as it is, and run2 p95 was 5.2 s once replies were no longer cut off. Neither run made an API error.

  Two parsing problems do not change the latency result, but Plan 3 must fix them:
  - an output budget that reasoning tokens use up;
  - a stray `,"` at the end of some replies.
- **Decision:**
  - Plan 3 uses `pickModel()`, which picks `claude-haiku-5-5` today, and keeps `maxLlmChars` at 6,000.
  - In `packages/screening`, Plan 3 raises `maxOutputTokens` from 600 to 1,500, and makes `parseLlmAssessment` accept a stray `,"` before the closing brace. Each change gets a failing test first.
- **Spec change (Task 14):** §5.3 states the output budget of 1,500 tokens and the reason (Haiku 5.5 counts reasoning tokens as output). The chosen model is a Haiku, so the model bullet stays. §1 measure 4 holds by the cost line.

## S8: project and issue creation

- **Date:** 19 Nov 2026
- **Probe:** `s8-create-project` three times and `s8-create-issues` once, as the user from the "Nightround probe" admin page, driven in the user's browser. Then `s8-create-issues` as the app through the web trigger.
- **Evidence:**
  - `POST /rest/api/3/project` returned 201 for NRPA and NRPB (`com.atlassian.servicedesk:simplified-external-service-desk`) and NRPC (`com.atlassian.servicedesk:company-managed-general-service-project`). All three have `style` `classic`. No consent prompt appeared for the user identity.
  - As the user: a single `POST /rest/api/3/issue` with `properties` (NRPB-1) and a bulk `POST /rest/api/3/issue/bulk` with two issues (NRPB-2, NRPB-3, status 201, no errors). In every issue, `nightround-seed` was present and matched the id sent.
  - As the app: the same calls created NRPB-4 to NRPB-6 with the same result.
  - Proof: `2026-11-18-nightround-plan-2-evidence/probe-last.txt` (the user runs), `probe-s8-create-issues.txt` (the app run), `s8-deploy.txt`.
- **Result:** PASS, for single and bulk create, as the user and as the app.
- **Decision:** the loader puts `nightround-seed` in the create call and may use bulk create. The app identity can create issues as well.
- **Spec change:** none

## S9: workspace packages in a Forge bundle

- **Date:** 19 Nov 2026
- **Probe:** `s9-bundle` imports `@nightround/screening`, `@nightround/udi` and `@nightround/contract/hash` from the npm workspace. It ran as the app through the web trigger, once on the deployed bundle and once through `forge tunnel`.
- **Evidence:** `forge deploy` bundled the workspace links with no extra step. The deployed run returned, on Node v24.22.3:

  ```json
  { "rulesVersion": "1.0.0", "verdict": "likely", "harmSignal": true, "fallbackReason": "no-llm",
    "udis": [{ "di": "09520000123451", "lot": "2406A", "expiry": "2027-12-31", "valid": true }],
    "lots": ["2406A"], "hash": "1aa3fcaa140a9ff20462c086d284d4afcadc4d1ddaf901da62ca02b414fd842f" }
  ```

  These are the values the packages give under plain Node. The tunnel bundled the same code and served the call: the tunnel log shows the `index.webtrigger` invocation, and the run reported the local Node v24.22.2. `forge lint` first rejected a function key equal to the web trigger key; the function is now `probe-webtrigger-fn`. Proof: `2026-11-18-nightround-plan-2-evidence/s9-*.txt` and `probe-s9-bundle.txt`.
- **Result:** PASS
- **Decision:** Plan 3's `apps/forge` imports `@nightround/*` from the workspace. Function keys never equal a module key.
- **Spec change:** none

## S10: Rovo skill and Claude Code skill

- **Date:** 19 Nov 2026
- **Probe:**
  - `SKILL.md` for `probe-triage` follows the brief, and it meets the §14.4 rules:
    - the name matches the folder;
    - the description is 200 characters;
    - the body is 8 lines, with no scripts;
    - `allowed-tools: probe-get-issue`.

    The skill tells the agent to end each answer with `Checked by probe-triage skill.`. That line is in neither the agent's prompt nor the action.
  - The manifest gained a `rovo:skill` `probe-triage` with `dependencies.tools: [probe-get-issue]`, and the `probe-auditor` agent gained `skills: [probe-triage]`.
  - The first try used the repo-root folder (`source.dir: ../../skills/probe-triage`). `forge lint` rejected it: "Skill probe-triage has an invalid source. Must define source.dir as a relative path from the manifest root."
  - The folder was copied to `apps/forge-probe/skills/probe-triage/`, with `dir: skills/probe-triage`. Then lint passed and the deploy went through as a minor version, 3.8.0. It adds no scopes, so there was no install upgrade.
  - Rovo: a new chat with "Nightround Probe Auditor" on NRPB-15, in the user's browser, asked "Run a Nightround probe check on NRPB-15."
  - Claude Code: the same `SKILL.md` was copied, untracked, to `apps/forge-probe/.claude/skills/probe-triage/`. That is the folder whose local config holds the `nightround-probe` MCP server (S6). The user's interactive session could not reach the model (S6), so the question ran headless with `claude -p` (Claude Code 2.1.328, `claude-sonnet-5-5`), after the user's OAuth sign-in. Headless mode denies a tool that is not pre-approved, where an interactive session would ask. The question was run four times (`s10-claude-code.txt`):
    - A: nothing pre-approved;
    - B: only `Skill(probe-triage)` pre-approved;
    - C: the skill and the server `mcp__nightround-probe` pre-approved;
    - D: like B, with the untracked copy's `allowed-tools` changed to `probe-get-issue mcp__nightround-probe`.
  - Run D worked, so the app's copy got the same two-name `allowed-tools`. It was linted and deployed (3.9.0), and Rovo was asked the same question in a new chat.
- **Evidence:**
  - Rovo, with `allowed-tools: probe-get-issue`, answered: "For the issue **NRPB-15**: **Summary**: S6 agent check; **Status**: Open; **Determination Outcome**: COMPLAINT. Checked by probe-triage skill." (`s10-rovo.png`). The stored action record has `at` 05:53:26Z, during that chat.
  - Claude Code:
    - A: Claude Code picked the `probe-triage` skill on its own. The skill and the tool were both denied.
    - B: the skill launched. The call to `mcp__nightround-probe__probe-get-issue_development` was still denied, because `allowed-tools: probe-get-issue` does not match the MCP tool name. The answer ended with the marker anyway.
    - C: skill, then tool, then COMPLAINT, then the marker. No denials.
    - D: the same as C, with only the skill pre-approved. The skill's `mcp__nightround-probe` entry approved the tool.
  - Rovo, with `allowed-tools: probe-get-issue mcp__nightround-probe`: the same answer, ending with the marker (`s10-rovo-both-names.png`). The action record has `at` 06:22:37Z. `forge lint` accepted the extra entry.
  - Proof: `2026-11-18-nightround-plan-2-evidence/s10-lint.txt` (the rejection, then two passes), `s10-deploy.txt` (two deploys), `probe-last.txt`, `s10-rovo.png`, `s10-claude-code.txt`, `s10-rovo-both-names.png`.
- **Result:** PASS. Both answers carry the marker, and Claude Code called the tool through the skill. One file works for both clients once `allowed-tools` names the action key for Rovo and the MCP server for Claude Code.
- **Decision:**
  - The skills folder lives inside the Forge app folder.
  - Each SKILL.md's `allowed-tools` lists the action keys and `mcp__nightround`, the server name §6.3 step 5 tells users to add. A user who names the server differently gets a permission prompt instead.
- **Spec change (Task 14):**
  - In §3.3, §14.4 and §14.6, the skills folder is `apps/forge/skills/`, "because `rovo:skill` reads `source.dir` only inside the app folder (§17, S10)".
  - §14.4's rules list adds the two-name `allowed-tools` form.

## S11: Automation action and smart value

- **Date:** 19 Nov 2026
- **Probe:**
  - The manifest gained `automation:actionProvider` `probe-automation`, which lists one `action`, `probe-echo-determination`:
    - `actionVerb: GET`, input `issueKey`, output `outcome` (string);
    - `outputContext` entity `probeoutcome`, domain `nightround`.

    Its function key is `probe-echo-fn`, because `forge lint` caps a function key at 23 characters. Lint also required a `description` on each output.
  - The handler reads the issue and its `nightround-determination` property as the user (`readIssueAsUser`), stores each run under `last:action:probe-echo-determination`, and returns `{ outcome }`.
  - `make-issue` created NRPB-16 with a COMPLAINT determination.
  - The rule was built in the user's browser, on the user's yes (19 Nov), in NRPB (a JSM project). Its name is "NR probe S11". It has three steps:
    1. a manual trigger from the work item;
    2. "Probe echo determination", with Issue key `{{issue.key}}`;
    3. a Log action with `forge={{fetchedNightroundProbeoutcome.outcome}} quoted={{issue.properties."nightround-determination".outcome}} dotted={{issue.properties.nightround-determination.outcome}}`.

    The rule was saved, turned on, and run from NRPB-16's Automation menu.
  - Before the step could be configured, Automation asked to connect it to the app. On the user's yes, **Connect** was clicked. The step then showed "Logged in to Nightround-probe as" the site admin. The step says the action runs as that user. The same admin triggered the rule and is the rule actor, so this run does not separate the three.
  - **The plan's manifest was not enough.** With no `config` on the action, the step's form stayed on a loading spinner, and the page logged a rejected `Response`. The Forge docs say the form is the app's own UI: a `config.resource` with `render: native`, which saves the inputs with `view.submit({ issueKey })`. The probe added a UI Kit resource `probe-automation-config` (`src/frontend/automation-config.jsx`), and the form then loaded.
  - The first version of that form held the field value in React state. Fast typing lost characters, because each key round-trips through the bridge. The second deploy made the field uncontrolled. Typing one key at a time worked. It is not verified whether Automation served the second version on this run: it caches actions for up to 20 minutes.
- **Evidence:**
  - The action was listed in the JSM rule editor under "Other apps" (`s11-action-connect.jpg`).
  - For the output, the smart value panel offers `{{fetchedNightroundProbeoutcome.outcome}}`. Its operator is the past tense of the verb, then the domain, then the entity: GET, `nightround`, `probeoutcome` (`s11-smart-value.png`).
  - Audit record `532d418f`, Success, 2 steps, 2.40 s (`s11-audit.jpg`, `s11-audit.txt`):
    - the manual trigger ran on NRPB-16;
    - "Probe echo determination" reported "Action executed successfully";
    - the Log line was `forge=COMPLAINT quoted=COMPLAINT dotted=COMPLAINT`.
  - The stored action record has `at` 05:47:09Z, `issueKey` NRPB-16, `determinationOutcome` COMPLAINT, `status` Open and `summary` "S11 automation check". So the action read the property. The admin who clicked Connect also triggered the rule and is the rule actor, and the action record stores no identity, so this run cannot tell which of those identities the action used.
  - Proof: `2026-11-18-nightround-plan-2-evidence/s11-lint.txt`, `s11-deploy.txt` (three deploys), `probe-make-issue.txt`, `probe-last.txt` (the action record), `s11-action-connect.jpg`, `s11-rule.jpg`, `s11-smart-value.png`, `s11-audit.jpg`, `s11-audit.txt`.
- **Result:** PASS. The Forge action ran in a JSM rule, as the admin who connected the step (not separated from the user who triggered it), and its output smart value carried the outcome. `quoted` read the property, and so did `dotted`.
- **Decision:**
  - Plan 3 keeps `nightround-automation`.
  - Each Nightround action ships a UI Kit config form (`config.resource`, `render: native`) whose field is uncontrolled and saves with `view.submit`. Plan 3 checks the form with normal typing.
  - The sample rules use the quoted smart value form, `{{issue.properties."nightround-determination".outcome}}`, which the spec already names.
- **Spec change (Task 14):**
  - The §3.1 `automation:actionProvider` row becomes "Kept (§17, S11)".
  - The §16 Automation action row adds four facts: S11 ran it in a JSM project; an action needs a `config` UI resource; the inputs are saved with `view.submit`; the output smart value is `{{<verb past tense><Domain><Entity>.<output>}}`.

## Fail-closed check after uninstall (Review Focus 3)

- **Date:** 19 Nov 2026, 06:28Z to 06:38Z.
- **Steps:**
  - `make-issue` made NRPB-17 (New Feature, on the JSM default workflow that S2 gated) with determination NOT_COMPLAINT.
  - `s5-cleanup`, run as the user from the admin page, deleted the probe Assets schema (200).
  - The probe web trigger URL was deleted; a call to it then returned 404. `.probe-url` was deleted.
  - The rule "NR probe S11" was turned off, not deleted.
  - `forge uninstall -e development`; `forge install list` then said the app is not installed anywhere.
  - In the browser, NRPB-17: Mark as done, Resolution Done, Update.
  - `claude mcp remove nightround-probe`. Afterwards, `claude mcp list` from `apps/forge-probe` showed no `nightround-probe`, and a read of Claude Code's config found it in no project and not at user level (`fail-closed.txt`).
- **Evidence:** Resolve was **blocked**, although the issue had a valid determination. The dialog showed a red banner: "The transition failed because we couldn't find validator "probe-gate". Check if the app that provided it is still installed and declares the extension in the manifest." After Cancel and a reload, NRPB-17 is still Open. Proof: `2026-11-18-nightround-plan-2-evidence/fail-closed.txt`, `fail-closed-blocked.png`, `probe-make-issue.txt`, `probe-last.txt` (the stored `s5-cleanup` run), `probe-ping.txt` (the 404).
- **Consequence for the product:**
  - The validator fails closed after an uninstall: every gated Done transition is blocked until an admin takes the validator off. Jira's message names the validator key, not the app.
  - Plan 3's admin guide and the wizard's **Remove** path take the validator off before uninstalling. Spec §9 gets a row, and §17 a note.
  - NRPA, NRPB and NRPC stay on the demo site with their gated workflows, so their Done transitions stay blocked until the validators are removed or the projects are deleted.
