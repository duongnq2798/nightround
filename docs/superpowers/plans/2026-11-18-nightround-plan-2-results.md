# Nightround Plan 2: spike results

Plan: `docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md`. Spec: `docs/superpowers/specs/2026-11-18-nightround-design.md` §10.

The probes ran from `apps/forge-probe`, a throwaway Forge app, on a Forge demo development site. This file writes that site as `<demo-site>`. Its hostname, cloud ID, account IDs and the web trigger URL are never recorded.

## Summary

| # | Test | Result | Decision | Spec change |
|---|---|---|---|---|
| S1 | Demo site: Rovo Chat, Assets workspace, JSM template with a Resolve transition | pending | | |
| S2 | Attach the validator by REST; a ticket is blocked without a determination | pending | | |
| S3 | Jira expression reads the determination property | pending | | |
| S4 | JQL on indexed issue properties; `IS EMPTY` | pending | | |
| S5 | Assets create and AQL read `asUser` from the admin page | pending | | |
| S6 | Rovo agent + action + `rovo:mcp`, called from Claude Code | pending | | |
| S7 | Forge LLM latency in an async consumer; `list()` | pending | | |
| S8 | Create a JSM project `asUser`; issues with `properties` in the create call | pending | | |
| S9 | Workspace packages bundled by `forge deploy` | pending | | |
| S10 | `rovo:skill` used by the agent; same folder in Claude Code | pending | | |
| S11 | Automation action in a JSM rule; issue-property smart value | pending | | |

Result values: **PASS**, the spec's success criterion holds. **FALLBACK**, the spec's fallback is taken. **PARTIAL**, part holds; the section says which part and what the spec does.

## Environment

| Item | Value |
|---|---|
| Dates | |
| Node | 24.22.2 (nvm), used for the Forge CLI only; the workspace build and tests stay on the machine's Node 24.12.0 |
| Forge CLI | `@forge/cli` 15.1.0, logged in with a Forge-scoped API token |
| `@forge/*` | |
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

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S2: validator attached by REST

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S3: Jira expression on an issue property

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S4: JQL on indexed issue properties

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S5: Assets from the admin page

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S6: Rovo agent and MCP

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S7: Forge LLM latency

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S8: project and issue creation

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S9: workspace packages in a Forge bundle

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S10: Rovo skill and Claude Code skill

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## S11: Automation action and smart value

- **Date:**
- **Probe:**
- **Evidence:**
- **Result:**
- **Decision:**
- **Spec change:**

## Fail-closed check after uninstall (Review Focus 3)

- **Date:**
- **Evidence:**
- **Consequence for the product:**
