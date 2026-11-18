# Nightround Plan 2: Week-1 spikes S1–S11

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run the eleven Week-1 spikes of spec §10 against a live Forge demo site, record a PASS or FALLBACK result for each, decide the Resolve-gate mechanism and the use of Assets by 24 Nov 2026, and amend the spec wherever a fallback is taken.

**Architecture:** A throwaway Forge app, `apps/forge-probe`, is an npm workspace member, so it exercises the same layout Plan 3's `apps/forge` will use. Every probe is an *op*: a function `(jira, args) => result` in `src/ops/`. Ops run as the app through a web trigger that the controller calls with curl. They run as the signed-in user from a UI Kit admin page that the user clicks. Both entry points store each op's last result in Forge storage, so the controller can read back what a user-run op returned. Findings go into one results file. The spec changes only where a spike says it must.

**Tech Stack:** Forge CLI `@forge/cli` 15.1.0, runtime `nodejs24.x`, `@forge/api` 8.5, `@forge/events` 3.0, `@forge/kvs` 2.1, `@forge/llm` 1.0, `@forge/resolver` 2.0, `@forge/react` 12.5 (UI Kit), `@forge/bridge` 7.3, the Plan 1 packages `@nightround/*`, curl, Claude Code as the MCP client.

**Spec:** `docs/superpowers/specs/2026-11-18-nightround-design.md`. The spike table is §10; also §3, §6.3, §12, §14 and §16. Read with `docs/superpowers/plans/2026-11-18-nightround-plan-1-handoff.md`.

## Global Constraints

- Deadline from spec §10: "On 24 Nov, decide how to block Resolve and whether to use Assets." Task 8 writes both decisions into the spec.
- Everything committed is English only.
- Never read or stage `reports/`, `research_notes/`, `external_research/` or `prompts/`. Stage files by explicit path only (`git add <path>`); never `git add -A`, `git add .` or `git commit -a`.
- Never open `eval/blind/cases.json` or `eval/blind/scenarios.md`. The probe never imports or receives anything from `eval/blind/`. S7 uses `eval/dev` and `eval/dev2` only.
- The controller never types credentials or tokens. The user runs `forge login`, `forge site provision` and `forge register`, and accepts every terms or permission prompt (first install, scope or LLM consent, "Allow access", MCP OAuth).
- No site hostname, cloud ID, account ID, email address or web trigger URL goes into any committed file. The results file writes the site as `<demo-site>`. `probe.sh` masks hostnames, account IDs, cloud IDs and email addresses in what it prints.
- The web trigger URL is a bearer capability: anyone holding it can run every op as the app. It lives only in `apps/forge-probe/.probe-url`, which is gitignored, and Task 14 deletes it.
- The LLM is Forge LLM (spec §5.3: the newest ACTIVE Haiku, otherwise `claude-sonnet-4-6`, no `temperature`). S7 runs at most two runs of 59 tickets.
- No egress: the probe calls only Atlassian product APIs and Forge services.
- `npm run check` stays green on every commit. Run `npm run format` before it.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- The repo stays private. Push and open the PR only when the user says so; never merge.
- The `forge` on this machine's PATH is Foundry's Solidity tool. The Atlassian CLI is a devDependency of `apps/forge-probe`. It is always run as `npx forge …` from `apps/forge-probe`, which resolves the workspace's `node_modules/.bin/forge`.
- `@forge/cli` 15 requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`. Use Node 24 at 24.22.1 or newer, the Forge runtime's major.
- Commands are written for Git Bash from the worktree root. `<demo-site>` in a command means the hostname the user shared in chat. `$SCRATCH` is the controller's scratchpad directory, outside the repo.
- Probe projects use the keys `NRPA`, `NRPB` and `NRPC`. Never use `CORV`; the Corvane name check is still pending.

## Review Focus

1. **Done transitions other than Resolve.** The transitions into Done also include "Cancel request", Close and global "from any status" transitions. A probe that tests only Resolve passes while canceled complaints leak. Task 6's `s2-block-test` walks the workflow and tries every transition into a Done-category status.
2. **Read-after-write, and an invalid value.** The validator must see a determination written a moment before the transition, because the panel writes and then resolves. A determination value that is present but wrong (`outcome: "MAYBE"`) must still block. Task 6's block test writes and then transitions with no pause, and tries the wrong value first. Task 5 covers the same wrong values in the expression.
3. **The gate fails closed when the app is gone.** Jira treats an expression validator of an uninstalled app as false. Uninstalling Nightround would then block Resolve on every protected project. Task 14 uninstalls the probe and tries Resolve on an `NRPB` issue that has a valid determination.
4. **Identity.** The same call can work `asUser` and fail `asApp` (Assets ECO-1808, admin APIs, MCP consent). Every run record stores its identity. Task 7 runs the Assets reads both ways. Task 6 records which identity could attach the validator.
5. **Long tickets near the 6,000-character LLM limit.** These set the p95 latency. Task 10 adds a synthetic ticket over the limit, with the complaint in the last comment. Its report lists the three slowest tickets with their length.

---

## File Structure

```
apps/forge-probe/                  throwaway probe app; Plan 3 deletes it once apps/forge exists
  package.json                     workspace member: @forge/* runtime packages, @nightround/*, @forge/cli
  tsconfig.json                    read by the Forge bundler's ts-loader; also used for a local type check
  manifest.yml                     scopes declared once in Task 1; modules added task by task
  README.md                        what the probe is and how to run an op
  probe.sh                         calls one op through the web trigger and masks site identifiers
  .probe-url                       web trigger URL (gitignored, never committed)
  src/index.ts                     re-exports every handler named in manifest.yml
  src/http.ts                      Jira requester for asApp/asUser, JSON helpers
  src/op.ts                        Op and Args types, argument helpers
  src/ops.ts                       op table and runOp(), shared by both entry points
  src/entry-webtrigger.ts          asApp entry: ?op=<name>, JSON body = args
  src/entry-resolver.ts            asUser entry: the admin page resolver
  src/frontend/index.jsx           UI Kit admin page: op name, JSON args, Run, output
  src/jira-helpers.ts              projects, issues, properties, transitions (Task 4)
  src/workflows.ts                 workflow read, summary, gate rule, update and create payloads (Tasks 4, 6)
  src/forge-llm.ts                 LlmClient over @forge/llm, model choice (Task 10)
  src/llm-consumer.ts              queue consumer that times triage() per ticket (Task 10)
  src/actions.ts                   Rovo/MCP action and Automation action handlers (Tasks 11, 13)
  src/ops/s9-bundle.ts … s7-llm.ts one file per spike
skills/probe-triage/SKILL.md       S10 probe skill; Plan 3 deletes or replaces it
docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md    this plan
docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md   findings, one section per spike
docs/superpowers/specs/2026-11-18-nightround-design.md           amended in Tasks 8 and 14
package.json, package-lock.json    "apps/*" added to workspaces
.gitignore                         apps/forge-probe/.probe-url
```

The probe has no unit tests. It is deleted after Plan 2. Each op's live output is the test, and every task states the exact output that counts as a pass. Plan 3 writes tested adapters from what the probe learns.

---

### Task 1: Worktree, workspace and probe skeleton (offline)

**Files:**
- Create: `apps/forge-probe/package.json`, `apps/forge-probe/tsconfig.json`, `apps/forge-probe/manifest.yml`, `apps/forge-probe/README.md`, `apps/forge-probe/probe.sh`, `apps/forge-probe/src/index.ts`, `apps/forge-probe/src/http.ts`, `apps/forge-probe/src/op.ts`, `apps/forge-probe/src/ops.ts`, `apps/forge-probe/src/entry-webtrigger.ts`, `apps/forge-probe/src/entry-resolver.ts`, `apps/forge-probe/src/frontend/index.jsx`, `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`
- Modify: `package.json` (workspaces), `package-lock.json`, `.gitignore`

**Interfaces:**
- Produces:
  - `type Identity = 'app' | 'user'`
  - `interface Jira { identity; request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply> }`, with `Reply = { status: number; body: unknown }`
  - `ok<T>(reply, what): T`, `field(value, ...path): unknown`, `list(value): unknown[]`
  - `type Op = (jira: Jira, args: Args) => Promise<unknown>`, `str(args, name)`, `num(args, name, fallback)`, `sleep(ms)`
  - `OPS: Record<string, Op>` and `runOp(identity, name, args): Promise<RunRecord>`
  - Base ops `ping` and `last`. `last` takes `{ op, identity? }` or `{ key }`.
  - `bash apps/forge-probe/probe.sh <op> [json | @file]`

- [ ] **Step 1: Create the worktree.** Other sessions share the main checkout, and its branch must not change, so the Plan 2 branch lives in a worktree. Call `EnterWorktree` with `name: "plan-2-spikes"`. If the tool named the branch differently, rename it with `git branch -m plan-2-spikes`. The shared checkout stays on `main`. Move this plan file from the shared checkout into the worktree at the same path. It was written there untracked; copy it, then delete the untracked original.

Run: `git branch --show-current && git log --oneline -1`
Expected: `plan-2-spikes` and `a7e2931 Merge PR #1: …` or a later `main` commit.

- [ ] **Step 2: Commit the plan**

```bash
git add docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md
git commit -m "docs(plan): Plan 2 spikes S1-S11

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 3: Add `apps/*` to the workspaces and ignore the URL file**

In `package.json`, change `"workspaces"` to:

```json
  "workspaces": [
    "packages/*",
    "apps/*"
  ],
```

Append to `.gitignore`:

```gitignore

# Forge probe web trigger URL: a bearer capability, never committed
apps/forge-probe/.probe-url
```

- [ ] **Step 4: Create `apps/forge-probe/package.json`**

```json
{
  "name": "@nightround/forge-probe",
  "version": "0.0.0",
  "private": true,
  "description": "Throwaway Forge app that runs the Plan 2 spikes. Plan 3 deletes it.",
  "license": "MIT",
  "dependencies": {
    "@forge/api": "^8.5.0",
    "@forge/bridge": "^7.3.0",
    "@forge/events": "^3.0.10",
    "@forge/kvs": "^2.1.2",
    "@forge/llm": "^1.0.10",
    "@forge/react": "^12.5.0",
    "@forge/resolver": "^2.0.2",
    "@nightround/contract": "*",
    "@nightround/screening": "*",
    "@nightround/udi": "*",
    "react": "^18.3.1"
  },
  "devDependencies": {
    "@forge/cli": "15.1.0"
  }
}
```

- [ ] **Step 5: Create `apps/forge-probe/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["node"]
  },
  "include": ["src"]
}
```

- [ ] **Step 6: Create `apps/forge-probe/manifest.yml`**

All scopes are declared now, so the user consents once at the first install. Later tasks add modules only.

```yaml
app:
  id: ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000
  runtime:
    name: nodejs24.x
permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
    - manage:jira-configuration
    - manage:jira-project
    - storage:app
    - read:servicedesk-request
    - read:cmdb-schema:jira
    - write:cmdb-schema:jira
    - delete:cmdb-schema:jira
    - read:cmdb-type:jira
    - write:cmdb-type:jira
    - read:cmdb-attribute:jira
    - write:cmdb-attribute:jira
    - read:cmdb-object:jira
    - write:cmdb-object:jira
    - read:cmdb-icon:jira
modules:
  webtrigger:
    - key: probe-webtrigger
      function: probe-webtrigger
      response:
        type: dynamic
  jira:adminPage:
    - key: probe-admin
      title: Nightround probe
      resource: probe-ui
      render: native
      resolver:
        function: probe-resolver
  function:
    - key: probe-webtrigger
      handler: index.webtrigger
    - key: probe-resolver
      handler: index.resolver
resources:
  - key: probe-ui
    path: src/frontend/index.jsx
```

- [ ] **Step 7: Create `apps/forge-probe/src/http.ts`**

```ts
import api, { type Route } from '@forge/api';

export type Identity = 'app' | 'user';

export interface Reply {
  status: number;
  body: unknown;
}

export interface Jira {
  identity: Identity;
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

export function jiraAs(identity: Identity): Jira {
  const requester = identity === 'app' ? api.asApp() : api.asUser();
  return {
    identity,
    async request(path, init = {}) {
      const res = await requester.requestJira(path, {
        method: init.method ?? 'GET',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const text = await res.text();
      let body: unknown = text;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        // Not JSON: keep the raw text so the record shows what Jira sent.
      }
      return { status: res.status, body };
    },
  };
}

/** Returns the body of a 2xx reply; throws with the status and the start of the body otherwise. */
export function ok<T = unknown>(reply: Reply, what: string): T {
  if (reply.status < 200 || reply.status > 299) {
    throw new Error(`${what}: HTTP ${reply.status} ${JSON.stringify(reply.body).slice(0, 1500)}`);
  }
  return reply.body as T;
}

/** Reads a nested value from parsed JSON without trusting its shape. */
export function field(value: unknown, ...path: (string | number)[]): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
```

- [ ] **Step 8: Create `apps/forge-probe/src/op.ts`**

```ts
import type { Jira } from './http';

export type Args = Record<string, unknown>;
export type Op = (jira: Jira, args: Args) => Promise<unknown>;

export function str(args: Args, name: string): string {
  const value = args[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing string argument "${name}"`);
  }
  return value.trim();
}

export function num(args: Args, name: string, fallback: number): number {
  const value = args[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
```

- [ ] **Step 9: Create `apps/forge-probe/src/ops.ts`**

Each later task adds one import and one spread to `OPS`.

```ts
import { kvs } from '@forge/kvs';
import { type Identity, jiraAs } from './http';
import type { Args, Op } from './op';

export interface RunRecord {
  op: string;
  identity: Identity;
  ok: boolean;
  ms: number;
  at: string;
  result: unknown;
}

const baseOps: Record<string, Op> = {
  ping: async (jira) => ({ pong: true, identity: jira.identity }),
  // Reads a stored record: { op, identity } for an op run, or { key } for an action record.
  last: async (_jira, args) => {
    const key =
      typeof args.key === 'string'
        ? args.key
        : `last:${String(args.op)}:${args.identity === 'app' ? 'app' : 'user'}`;
    return (await kvs.get(key)) ?? { missing: key };
  },
};

export const OPS: Record<string, Op> = { ...baseOps };

const MAX_STORED_CHARS = 200_000;

export async function runOp(identity: Identity, name: string, args: Args): Promise<RunRecord> {
  const started = Date.now();
  const op = OPS[name];
  let ok = true;
  let result: unknown;
  if (op) {
    try {
      result = await op(jiraAs(identity), args);
    } catch (error) {
      ok = false;
      result = { error: error instanceof Error ? error.message : String(error) };
    }
  } else {
    ok = false;
    result = { error: `Unknown op "${name}". Known ops: ${Object.keys(OPS).sort().join(', ')}` };
  }
  const record: RunRecord = {
    op: name,
    identity,
    ok,
    ms: Date.now() - started,
    at: new Date().toISOString(),
    result,
  };
  const text = JSON.stringify(record);
  if (name !== 'last') {
    const stored =
      text.length > MAX_STORED_CHARS
        ? { ...record, result: { truncated: text.slice(0, MAX_STORED_CHARS) } }
        : record;
    await kvs.set(`last:${name}:${identity}`, stored);
  }
  console.log(text.slice(0, 4000));
  return record;
}
```

- [ ] **Step 10: Create the two entry points and `src/index.ts`**

`apps/forge-probe/src/entry-webtrigger.ts`:

```ts
import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import type { Args } from './op';
import { runOp } from './ops';

const JSON_HEADERS = { 'Content-Type': ['application/json'] };

export async function webtrigger(request: WebTriggerRequest): Promise<WebTriggerResponse> {
  const name = request.queryParameters?.op?.[0] ?? '';
  let args: Args = {};
  try {
    args = request.body ? (JSON.parse(request.body) as Args) : {};
  } catch {
    return { statusCode: 400, headers: JSON_HEADERS, body: '{"error":"The body is not JSON"}' };
  }
  const record = await runOp('app', name, args);
  return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify(record, null, 2) };
}
```

`apps/forge-probe/src/entry-resolver.ts`:

```ts
import Resolver from '@forge/resolver';
import type { Args } from './op';
import { runOp } from './ops';

const app = new Resolver();

app.define('run', async ({ payload }) => {
  const name = typeof payload.op === 'string' ? payload.op.trim() : '';
  let args: Args = {};
  try {
    const text = typeof payload.args === 'string' ? payload.args.trim() : '';
    args = text ? (JSON.parse(text) as Args) : {};
  } catch {
    return { op: name, identity: 'user', ok: false, result: { error: 'Arguments are not JSON' } };
  }
  return runOp('user', name, args);
});

export const resolver = app.getDefinitions();
```

`apps/forge-probe/src/index.ts`:

```ts
export { resolver } from './entry-resolver';
export { webtrigger } from './entry-webtrigger';
```

- [ ] **Step 11: Create the admin page `apps/forge-probe/src/frontend/index.jsx`**

The Forge bundler compiles `.jsx` with the classic `React.createElement` pragma, so `React` must be imported.

```jsx
import { invoke } from '@forge/bridge';
import ForgeReconciler, { Button, CodeBlock, Stack, Text, TextArea, Textfield } from '@forge/react';
import React, { useState } from 'react';

function App() {
  const [op, setOp] = useState('ping');
  const [args, setArgs] = useState('{}');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setOutput('Running...');
    try {
      const record = await invoke('run', { op, args });
      setOutput(JSON.stringify(record, null, 2));
    } catch (error) {
      setOutput(`Invoke failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Stack space="space.200">
      <Text>Runs one probe op as you. The result is also stored for the controller to read.</Text>
      <Textfield name="op" value={op} onChange={(event) => setOp(event.target.value)} />
      <TextArea name="args" value={args} onChange={(event) => setArgs(event.target.value)} />
      <Button appearance="primary" isDisabled={running} onClick={run}>
        Run
      </Button>
      <CodeBlock language="json" text={output} />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 12: Create `apps/forge-probe/probe.sh` and `apps/forge-probe/README.md`**

`apps/forge-probe/probe.sh`:

```bash
#!/usr/bin/env bash
# Runs one probe op as the app through the web trigger.
# Usage: bash apps/forge-probe/probe.sh <op> [json-args | @file]
# Site hostnames, account IDs, cloud IDs and email addresses are masked in the output.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
url="$(cat "$here/.probe-url")"
op="${1:?usage: probe.sh <op> [json-args | @file]}"
data='{}'
if [ $# -ge 2 ]; then data="$2"; fi
uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
curl -sS -X POST -H 'Content-Type: application/json' --data-binary "$data" "${url}?op=${op}" |
  sed -E "s#[a-z0-9-]+\\.atlassian\\.net#<demo-site>#g
    s#[0-9]{6}:${uuid}#<account-id>#g
    s#\\b[0-9a-f]{24}\\b#<account-id>#g
    s#(site/|jira:)${uuid}#\\1<cloud-id>#g
    s#[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}#<email>#g"
echo
```

`apps/forge-probe/README.md`:

```markdown
# forge-probe

A throwaway Forge app for the Plan 2 spikes (`docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md`). Plan 3 deletes it once `apps/forge` exists.

Every probe is an op in `src/ops/`. An op runs as the app through the web trigger, or as the signed-in user from the "Nightround probe" admin page (Jira settings, Apps). Both entry points store each op's last result in Forge storage.

    bash apps/forge-probe/probe.sh ping                        # runs as the app
    bash apps/forge-probe/probe.sh last '{"op":"s5-assets"}'   # the last admin-page run of s5-assets

`.probe-url` holds the web trigger URL. It is gitignored, because anyone with the URL can run every op as the app.

The Atlassian CLI is a devDependency here. Run it as `npx forge …` from this folder; a bare `forge` may be another tool.
```

- [ ] **Step 13: Create the results file `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`**

````markdown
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
| Node | |
| Forge CLI | |
| `@forge/*` | |
| App environment | development |
| Site | Forge demo development site from `forge site provision`, expires |

## Prerequisite findings (18 Nov)

- The `forge` on the development machine's PATH is Foundry's Solidity tool. The Atlassian CLI is `@forge/cli`, a devDependency of `apps/forge-probe`, run as `npx forge`.
- `@forge/cli` 15.x refuses to start on Node 24.12.0: it requires `^22.23.4 || ^24.22.1 || >=26.12.1`.
- `@forge/cli` 15.1.0 offers authenticated (HMAC) web triggers (`forge webtrigger create --readSecretKey`). Spec §13 and §16 say HMAC is not supported yet. This was seen in the CLI's own help text; the docs were not checked.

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
````

- [ ] **Step 14: Install and verify the local CLI**

Run: `node --version`
Expected: `v24.22.1` or newer within v24. If it is older, stop. Ask the user to install the latest Node.js 24 release from nodejs.org and reopen the terminal; that is Checkpoint A, item 1.

Run: `npm install`
Expected: completes and adds `@forge/*` packages to `package-lock.json`.

Run: `(cd apps/forge-probe && npx --no-install forge --version)`
Expected: `15.1.0`. `--no-install` proves that the local devDependency answered, not a download or Foundry.

- [ ] **Step 15: Type check, lint, full check**

```bash
npm run build
npx tsc -p apps/forge-probe --noEmit
npm run format
npm run check
```

Expected: `tsc` prints nothing, and `npm run check` ends with the `eval:dev2` gate passing. `npm run build` comes first because `@nightround/*` resolve to `dist/`.

- [ ] **Step 16: Commit**

```bash
git add package.json package-lock.json .gitignore apps/forge-probe/package.json apps/forge-probe/tsconfig.json apps/forge-probe/manifest.yml apps/forge-probe/README.md apps/forge-probe/probe.sh apps/forge-probe/src/index.ts apps/forge-probe/src/http.ts apps/forge-probe/src/op.ts apps/forge-probe/src/ops.ts apps/forge-probe/src/entry-webtrigger.ts apps/forge-probe/src/entry-resolver.ts apps/forge-probe/src/frontend/index.jsx docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): Forge probe app skeleton and spike results file

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Checkpoint A: the user sets up the account and the site

Ask the user to do the following in their own terminal, from `<worktree>/apps/forge-probe`. The controller gives the full worktree path. Credentials and terms are the user's; never type them for the user.

1. Node.js 24.22.1 or newer, if Step 14 found an older one.
2. `npx forge settings set usage-analytics false`, or `true`, as the user prefers. Without this setting, non-interactive commands stop at a prompt.
3. Create an Atlassian API token for Forge at id.atlassian.com, under Security, API tokens. The Forge CLI asks for a scoped token with Forge selected.
4. `npx forge login`. Enter the email and token at the prompts, never in chat. Then run `npx forge whoami`.
5. `npx forge site provision`. Share only the **Site URL** hostname and the **Expires** date in chat. If the pool is full, retry later, or create a free developer site at go.atlassian.com/cloud-dev with Jira Service Management. S1 records which kind of site was used.
6. `npx forge register nightround-probe`. Accept the developer terms if asked. This writes the real `app.id` into `manifest.yml`.

The controller then checks: `git diff --stat apps/forge-probe/manifest.yml` shows the `app.id` line changed. Commit it:

```bash
git add apps/forge-probe/manifest.yml
git commit -m "chore(probe): register the probe app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: S9, workspace packages in a Forge bundle (first deploy)

**Spec row:** S9. Test: `apps/forge` imports `@nightround/*` from the npm workspace, `forge deploy` bundles it, and the functions run. Success: deploys and runs. Fallback: a build step copies each package's `dist` into `apps/forge/src/vendor/`.

**Files:**
- Create: `apps/forge-probe/src/ops/s9-bundle.ts`
- Modify: `apps/forge-probe/src/ops.ts`, results file section S9 and Environment

**Interfaces:**
- Consumes: `Op` (Task 1); `triage`, `RULES_VERSION` from `@nightround/screening`; `extractDeviceIdentifiers` from `@nightround/udi`; `hashRecord` from `@nightround/contract/hash`.
- Produces: op `s9-bundle`; `apps/forge-probe/.probe-url`; the app installed in `development` on `<demo-site>`.

- [ ] **Step 1: Write `apps/forge-probe/src/ops/s9-bundle.ts`**

```ts
import { hashRecord } from '@nightround/contract/hash';
import { RULES_VERSION, triage } from '@nightround/screening';
import { extractDeviceIdentifiers } from '@nightround/udi';
import type { Op } from '../op';

const SEGMENTS = [
  { source: 'summary', text: 'Occlusion alarm keeps going off' },
  {
    source: 'description',
    text: "My patient's glucose went up to 320. UDI (01)09520000123451(17)271231(10)2406A",
  },
];

export const s9Ops: Record<string, Op> = {
  's9-bundle': async () => {
    const result = await triage(SEGMENTS);
    const devices = extractDeviceIdentifiers(SEGMENTS.map((s) => s.text).join('\n'));
    return {
      node: process.version,
      rulesVersion: RULES_VERSION,
      verdict: result.verdict,
      harmSignal: result.harmSignal,
      fallbackReason: result.fallbackReason,
      udis: devices.udis.map((u) => ({ di: u.di, lot: u.lot, expiry: u.expiry, valid: u.valid })),
      lots: devices.lots,
      hash: hashRecord({ probe: 1 }),
    };
  },
};
```

In `apps/forge-probe/src/ops.ts`, add `import { s9Ops } from './ops/s9-bundle';` after the other imports, and change `OPS` to `{ ...baseOps, ...s9Ops }`.

- [ ] **Step 2: Build, type check, deploy**

```bash
npm run build
npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
```

Expected: lint shows no errors, and deploy ends with a "Deployed" line. If deploy fails to resolve `@nightround/*`, `@forge/api` or `zod`, keep the full error text for the S9 evidence and go to Step 6, the fallback.

- [ ] **Step 3: The user installs the app (first install, scope consent)**

Ask the user to run this in their terminal and review the scopes:

```bash
npx forge install -e development --site <demo-site> --product jira
```

- [ ] **Step 4: Create the web trigger URL and run the probe**

```bash
(cd apps/forge-probe && npx forge webtrigger create -f probe-webtrigger -e development --site <demo-site> --product jira)
```

Copy the printed URL into `apps/forge-probe/.probe-url`. That is the file's whole content, one line, with no trailing text. Never echo it again. Then:

```bash
git check-ignore -q apps/forge-probe/.probe-url && echo ignored
bash apps/forge-probe/probe.sh ping
bash apps/forge-probe/probe.sh s9-bundle
```

Expected:
- `ignored`.
- `ping` returns `"ok": true` and `"result": { "pong": true, "identity": "app" }`.
- `s9-bundle` returns `"ok": true` with:
  - `node` starting with `v24.`
  - `rulesVersion` `"1.0.0"`, `verdict` `"likely"`, `harmSignal` `true`, `fallbackReason` `"no-llm"`
  - `udis` `[{ "di": "09520000123451", "lot": "2406A", "expiry": "2027-12-31", "valid": true }]`, `lots` `["2406A"]`
  - `hash` `"1aa3fcaa140a9ff20462c086d284d4afcadc4d1ddaf901da62ca02b414fd842f"`

These are the same values the packages give under plain Node, so the bundle runs the real core unchanged.

- [ ] **Step 5: Tunnel check (recorded, not a gate)**

Community reports say `forge tunnel` failed on monorepos before the Docker-free tunnel. Start `(cd apps/forge-probe && npx forge tunnel -e development)` in the background. Once it prints that it is listening, run `bash apps/forge-probe/probe.sh s9-bundle`. Look for the invocation in the tunnel output, then stop the tunnel. Record whether the tunnel served the call.

- [ ] **Step 6: Fallback, only if Step 2 or Step 4 failed**

Create `apps/forge-probe/scripts/vendor-core.mjs`. It copies each package's `dist` into `src/vendor/` and rewrites the bare `@nightround/*` imports between them to relative paths:

```js
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(app, '..', '..');
const out = join(app, 'src', 'vendor');
const PACKAGES = ['udi', 'contract', 'screening'];

rmSync(out, { recursive: true, force: true });
for (const name of PACKAGES) {
  cpSync(join(root, 'packages', name, 'dist'), join(out, name), { recursive: true });
}

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

for (const file of walk(out).filter((f) => f.endsWith('.js'))) {
  const text = readFileSync(file, 'utf8').replace(
    /from '@nightround\/(udi|contract|screening)(\/hash)?'/g,
    (_match, name, sub) => {
      const target = join(out, name, sub ? 'hash.js' : 'index.js');
      const rel = relative(dirname(file), target).replaceAll('\\', '/');
      return `from '${rel.startsWith('.') ? rel : `./${rel}`}'`;
    },
  );
  writeFileSync(file, text);
}
console.log(`Vendored ${PACKAGES.join(', ')} into ${relative(root, out)}`);
```

Add `apps/forge-probe/src/vendor/` to `.gitignore`. Point the imports in `src/ops/s9-bundle.ts` at `../vendor/contract/hash.js`, `../vendor/screening/index.js` and `../vendor/udi/index.js`. Then run `npm run build && node apps/forge-probe/scripts/vendor-core.mjs` and repeat Steps 2 and 4. Every later task imports `@nightround/*`. If the fallback is taken, those imports use the same `../vendor/…` paths, and the vendor script runs before each deploy.

- [ ] **Step 7: Record S9**

In the results file:
- **Environment:** fill in the date, Node, the Forge CLI version, the `@forge/*` versions from `npm ls --workspace apps/forge-probe --depth=0` and the site expiry.
- **S9 section:**
  - Probe: `s9-bundle` run as the app through the web trigger, plus the tunnel check.
  - Evidence: the `result` object.
  - Result: PASS if Step 4 matched, FALLBACK if Step 6 was needed.
  - Decision: "Plan 3's `apps/forge` imports `@nightround/*` from the workspace". On FALLBACK: "…through `scripts/vendor-core.mjs`".
  - Spec change: "none". On FALLBACK, the §3.3 amendment below, applied in Task 14.

Spec amendment if FALLBACK. Add this bullet to §3.3 under `apps/forge/`: "`scripts/vendor-core.mjs` copies each package's `dist` into `src/vendor/` before `forge deploy`, because the Forge bundler does not resolve npm workspace links (§17, S9)."

Update the summary table row.

- [ ] **Step 8: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/src/ops/s9-bundle.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S9 workspace bundling probe and result

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

If the fallback was taken, also stage `apps/forge-probe/scripts/vendor-core.mjs` and `.gitignore`.

---

### Task 3: S1, what the demo site has

**Spec row:** S1. Test: `forge site provision`; check Rovo Chat, the Assets workspace, and a JSM template with a Resolve transition. Success: all three present. Fallback: record the differences and adjust the wizard. Task 4 finishes the template part, because it creates the projects.

**Files:**
- Create: `apps/forge-probe/src/ops/s1-site.ts`
- Modify: `apps/forge-probe/src/ops.ts`, results file section S1

**Interfaces:**
- Consumes: `Jira`, `field`, `list` (Task 1).
- Produces: op `s1-site`.

- [ ] **Step 1: Write `apps/forge-probe/src/ops/s1-site.ts`**

```ts
import { route } from '@forge/api';
import { field, list } from '../http';
import type { Op } from '../op';

export const s1Ops: Record<string, Op> = {
  's1-site': async (jira) => {
    const server = await jira.request(route`/rest/api/3/serverInfo`);
    const workspace = await jira.request(route`/rest/servicedeskapi/assets/workspace`);
    const projects = await jira.request(
      route`/rest/api/3/project/search?typeKey=service_desk&maxResults=50`,
    );
    const roles = await jira.request(route`/rest/api/3/applicationrole`);
    return {
      serverInfo: {
        status: server.status,
        deploymentType: field(server.body, 'deploymentType'),
        version: field(server.body, 'version'),
      },
      assets: {
        status: workspace.status,
        workspaceCount: list(field(workspace.body, 'values')).length,
        error: workspace.status >= 300 ? workspace.body : undefined,
      },
      jsmProjects: {
        status: projects.status,
        total: field(projects.body, 'total'),
        keys: list(field(projects.body, 'values')).map((p) => field(p, 'key')),
      },
      applicationRoles: {
        status: roles.status,
        roles: list(roles.body).map((r) => ({ key: field(r, 'key'), name: field(r, 'name') })),
      },
    };
  },
};
```

In `src/ops.ts`, add `import { s1Ops } from './ops/s1-site';` and `...s1Ops` to `OPS`.

- [ ] **Step 2: Deploy and run as the app**

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
bash apps/forge-probe/probe.sh s1-site
```

Expected: `"ok": true`, `serverInfo.deploymentType` `"Cloud"`, and `assets.workspaceCount` ≥ 1 when the site has Assets. If `assets.status` is 401 or 403, the app identity is the problem, not the site. Ask the user to run the same op as themselves: on the admin page "Nightround probe" (Jira settings, Apps), op `s1-site`, args `{}`, Run. Click "Allow access" if the page asks. Then read it back with `bash apps/forge-probe/probe.sh last '{"op":"s1-site"}'`.

If an upgrade asks for permission approval, stop and ask the user to run the same `install --upgrade` command themselves.

- [ ] **Step 3: The user checks Rovo**

Ask the user to open the site and report:
- whether the Rovo / Chat entry point shows in the top bar;
- whether a chat answers a simple question, such as "What can you do?";
- whether Rovo shows a list of agents.

- [ ] **Step 4: Record S1, part 1**

- Probe: `s1-site` as the app, or as the user if the app got 401/403.
- Evidence:
  - `deploymentType`;
  - Assets status and workspace count;
  - the number of seeded JSM projects;
  - application role keys;
  - the user's Rovo answers.
- Leave Result pending until Task 4 adds the template check.

- [ ] **Step 5: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/src/ops/s1-site.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S1 site inventory

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: S8, create JSM projects as the user; issues with properties (also finishes S1)

**Spec row:** S8. Test: create a JSM project `asUser`, and create issues with `properties` in the create call. Success: creation works. Fallback: create the issue, then write the property separately.

**Files:**
- Create: `apps/forge-probe/src/jira-helpers.ts`, `apps/forge-probe/src/workflows.ts`, `apps/forge-probe/src/ops/s8-projects.ts`
- Modify: `apps/forge-probe/src/ops.ts`, results file sections S8 and S1

**Interfaces:**
- Consumes: `Jira`, `ok`, `field`, `list` (Task 1). From `@nightround/contract`: `DeterminationPropertySchema`, `SeedPropertySchema`, `PROPERTY_KEYS`, `SCHEMA_VERSION`, `Outcome`. From `@nightround/contract/hash`: `hashRecord`.
- Produces, in `jira-helpers.ts`:
  - `determinationValue(outcome: Outcome)`, `seedValue(id: string)`
  - `projectInfo(jira, key) → { id, key, style, simplified, projectTypeKey, issueTypes: { id, name }[] }`
  - `createIssue(jira, projectKey, summary, properties?) → { key, id }`
  - `setProperty`, `deleteProperty`, `getProperty`
  - `transitionsOf(jira, key) → Transition[]`, `doTransition(jira, key, id, fields?) → Reply`, `statusOf(jira, key) → string`
  - `errorText(body) → string`
  - `DETERMINATION_KEY`, `TRIAGE_KEY`, `SEED_KEY`
- Produces, in `workflows.ts`: `type Json`, `interface WorkflowBundle { statuses: Json[]; workflows: Json[] }`, `readProjectWorkflows(jira, projectKey)`, `summarize(bundle)`, `isGateRule(rule)`.
- Produces ops: `s8-create-project`, `s8-describe-project`, `s8-create-issues`, `make-issue`.

- [ ] **Step 1: Write `apps/forge-probe/src/jira-helpers.ts`**

```ts
import { route } from '@forge/api';
import {
  DeterminationPropertySchema,
  type Outcome,
  PROPERTY_KEYS,
  SCHEMA_VERSION,
  SeedPropertySchema,
} from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { field, type Jira, list, ok, type Reply } from './http';

export const DETERMINATION_KEY = PROPERTY_KEYS.determination;
export const TRIAGE_KEY = PROPERTY_KEYS.triage;
export const SEED_KEY = PROPERTY_KEYS.seed;

export interface Transition {
  id: string;
  name: string;
  to: { name: string; statusCategory: { key: string } };
}

/** A determination property that passes the contract schema, shaped as Plan 3's writer will write it. */
export function determinationValue(outcome: Outcome) {
  const base = {
    schemaVersion: SCHEMA_VERSION,
    outcome,
    path: 'reviewer',
    decidedBy: 'nightround-probe',
    decidedAt: new Date().toISOString(),
    recordId: `probe-${Date.now()}`,
  };
  return DeterminationPropertySchema.parse({ ...base, hash: hashRecord(base) });
}

export function seedValue(id: string) {
  return SeedPropertySchema.parse({ schemaVersion: SCHEMA_VERSION, id, historical: false });
}

export async function projectInfo(jira: Jira, projectKey: string) {
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/project/${projectKey}`),
    `project ${projectKey}`,
  );
  const issueTypes = list(field(body, 'issueTypes'))
    .filter((t) => field(t, 'subtask') !== true)
    .map((t) => ({ id: String(field(t, 'id')), name: String(field(t, 'name')) }));
  return {
    id: String(field(body, 'id')),
    key: projectKey,
    style: field(body, 'style'),
    simplified: field(body, 'simplified'),
    projectTypeKey: field(body, 'projectTypeKey'),
    issueTypes,
  };
}

export async function createIssue(
  jira: Jira,
  projectKey: string,
  summary: string,
  properties: { key: string; value: unknown }[] = [],
): Promise<{ key: string; id: string }> {
  const project = await projectInfo(jira, projectKey);
  const issueType = project.issueTypes[0];
  if (!issueType) throw new Error(`Project ${projectKey} has no standard issue type`);
  const body = ok<{ key: string; id: string }>(
    await jira.request(route`/rest/api/3/issue`, {
      method: 'POST',
      body: {
        fields: { project: { key: projectKey }, issuetype: { id: issueType.id }, summary },
        properties,
      },
    }),
    `create issue in ${projectKey}`,
  );
  return { key: body.key, id: body.id };
}

export async function setProperty(
  jira: Jira,
  issueKey: string,
  propertyKey: string,
  value: unknown,
): Promise<void> {
  ok(
    await jira.request(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`, {
      method: 'PUT',
      body: value,
    }),
    `set ${propertyKey} on ${issueKey}`,
  );
}

export async function deleteProperty(jira: Jira, issueKey: string, propertyKey: string) {
  const reply = await jira.request(
    route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`,
    { method: 'DELETE' },
  );
  if (reply.status !== 404) ok(reply, `delete ${propertyKey} on ${issueKey}`);
}

export async function getProperty(jira: Jira, issueKey: string, propertyKey: string) {
  const reply = await jira.request(route`/rest/api/3/issue/${issueKey}/properties/${propertyKey}`);
  if (reply.status === 404) return null;
  return field(ok(reply, `get ${propertyKey} on ${issueKey}`), 'value');
}

export async function transitionsOf(jira: Jira, issueKey: string): Promise<Transition[]> {
  const body = ok<{ transitions: Transition[] }>(
    await jira.request(route`/rest/api/3/issue/${issueKey}/transitions`),
    `transitions of ${issueKey}`,
  );
  return body.transitions;
}

export function doTransition(
  jira: Jira,
  issueKey: string,
  transitionId: string,
  fields?: Record<string, unknown>,
): Promise<Reply> {
  return jira.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
  });
}

export async function statusOf(jira: Jira, issueKey: string): Promise<string> {
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/issue/${issueKey}?fields=status`),
    `status of ${issueKey}`,
  );
  return String(field(body, 'fields', 'status', 'name'));
}

/** Jira's error text from an ErrorCollection body. */
export function errorText(body: unknown): string {
  const messages = list(field(body, 'errorMessages')).map(String);
  const errors = field(body, 'errors');
  const fieldErrors = errors && typeof errors === 'object' ? Object.values(errors).map(String) : [];
  return [...messages, ...fieldErrors].join(' | ');
}
```

- [ ] **Step 2: Write `apps/forge-probe/src/workflows.ts`, the read part**

Task 6 adds the write part to this file.

```ts
import { route } from '@forge/api';
import { field, type Jira, list, ok } from './http';
import { projectInfo } from './jira-helpers';

export type Json = Record<string, unknown>;

export interface WorkflowBundle {
  statuses: Json[];
  workflows: Json[];
}

/** Bulk-reads every workflow the project's issue types use, with the statuses they reference. */
export async function readProjectWorkflows(jira: Jira, projectKey: string): Promise<WorkflowBundle> {
  const project = await projectInfo(jira, projectKey);
  const body = ok<unknown>(
    await jira.request(route`/rest/api/3/workflows`, {
      method: 'POST',
      body: {
        projectAndIssueTypes: project.issueTypes.map((t) => ({
          projectId: project.id,
          issueTypeId: t.id,
        })),
      },
    }),
    `read workflows of ${projectKey}`,
  );
  return {
    statuses: list(field(body, 'statuses')) as Json[],
    workflows: list(field(body, 'workflows')) as Json[],
  };
}

export function statusLookup(bundle: WorkflowBundle) {
  const category = new Map<string, string>();
  const name = new Map<string, string>();
  for (const status of bundle.statuses) {
    const reference = String(status.statusReference);
    category.set(reference, String(status.statusCategory));
    name.set(reference, String(status.name));
  }
  return { category, name };
}

/** True for a validator rule that points at this app's `probe-gate` module. */
export const isGateRule = (rule: unknown) =>
  String(field(rule, 'parameters', 'key') ?? '').endsWith('/probe-gate');

export function summarize(bundle: WorkflowBundle) {
  const { category, name } = statusLookup(bundle);
  return bundle.workflows.map((wf) => ({
    id: wf.id,
    name: wf.name,
    scope: field(wf, 'scope', 'type'),
    transitions: list(wf.transitions).map((t) => {
      const to = String(field(t, 'toStatusReference'));
      const validators = list(field(t, 'validators'));
      return {
        id: field(t, 'id'),
        name: field(t, 'name'),
        type: field(t, 'type'),
        to: name.get(to) ?? to,
        toCategory: category.get(to) ?? 'UNKNOWN',
        validators: validators.length,
        gated: validators.some(isGateRule),
      };
    }),
  }));
}
```

- [ ] **Step 3: Write `apps/forge-probe/src/ops/s8-projects.ts`**

```ts
import { route } from '@forge/api';
import { field, list, ok } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  getProperty,
  projectInfo,
  SEED_KEY,
  seedValue,
  setProperty,
} from '../jira-helpers';
import { type Op, str } from '../op';
import { readProjectWorkflows, summarize } from '../workflows';

const describe: Op = async (jira, args) => {
  const key = str(args, 'key');
  return {
    project: await projectInfo(jira, key),
    workflows: summarize(await readProjectWorkflows(jira, key)),
  };
};

export const s8Ops: Record<string, Op> = {
  's8-create-project': async (jira, args) => {
    const key = str(args, 'key');
    const me = ok<{ accountId: string }>(await jira.request(route`/rest/api/3/myself`), 'myself');
    const created = await jira.request(route`/rest/api/3/project`, {
      method: 'POST',
      body: {
        key,
        name: str(args, 'name'),
        projectTypeKey: 'service_desk',
        projectTemplateKey: str(args, 'template'),
        leadAccountId: me.accountId,
        description: 'Nightround Plan 2 spike project. Safe to delete.',
      },
    });
    if (created.status !== 201) return { created: { status: created.status, error: created.body } };
    return { created: { status: 201 }, ...((await describe(jira, args)) as object) };
  },
  's8-describe-project': describe,
  's8-create-issues': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const project = await projectInfo(jira, projectKey);
    const issueType = project.issueTypes[0];
    if (!issueType) throw new Error(`Project ${projectKey} has no standard issue type`);
    const check = async (key: string, id: string) => {
      const value = await getProperty(jira, key, SEED_KEY);
      return { key, propertyPresent: value !== null, matches: field(value, 'id') === id };
    };

    const single = await createIssue(jira, projectKey, 'S8 single create with property', [
      { key: SEED_KEY, value: seedValue('probe-single') },
    ]);
    const ids = ['probe-bulk-1', 'probe-bulk-2'];
    const bulk = await jira.request(route`/rest/api/3/issue/bulk`, {
      method: 'POST',
      body: {
        issueUpdates: ids.map((id) => ({
          fields: {
            project: { key: projectKey },
            issuetype: { id: issueType.id },
            summary: `S8 bulk create ${id}`,
          },
          properties: [{ key: SEED_KEY, value: seedValue(id) }],
        })),
      },
    });
    const bulkKeys = list(field(bulk.body, 'issues')).map((i) => String(field(i, 'key')));
    return {
      single: await check(single.key, 'probe-single'),
      bulk: {
        status: bulk.status,
        errors: field(bulk.body, 'errors'),
        issues: await Promise.all(bulkKeys.map((key, i) => check(key, ids[i] ?? ''))),
      },
    };
  },
  // Creates one test issue, with a determination when `outcome` is given.
  'make-issue': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const { key } = await createIssue(jira, projectKey, str(args, 'summary'));
    const outcome = args.outcome;
    if (outcome === 'COMPLAINT' || outcome === 'NOT_COMPLAINT') {
      await setProperty(jira, key, DETERMINATION_KEY, determinationValue(outcome));
    }
    return { issueKey: key, outcome: outcome ?? null };
  },
};
```

In `src/ops.ts`, add `import { s8Ops } from './ops/s8-projects';` and `...s8Ops` to `OPS`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

- [ ] **Step 4: The user creates three projects from the admin page (asUser)**

Ask the user to run these on the "Nightround probe" admin page, one at a time. Fill in the op field and the args field, then click Run:

| Op | Args |
|---|---|
| `s8-create-project` | `{"key":"NRPA","name":"NR Probe A","template":"com.atlassian.servicedesk:simplified-external-service-desk"}` |
| `s8-create-project` | `{"key":"NRPB","name":"NR Probe B","template":"com.atlassian.servicedesk:simplified-external-service-desk"}` |
| `s8-create-project` | `{"key":"NRPC","name":"NR Probe C","template":"com.atlassian.servicedesk:company-managed-general-service-project"}` |

After each run, the controller reads it back with `bash apps/forge-probe/probe.sh last '{"op":"s8-create-project"}'`.

Expected for each run:
- `created.status` 201;
- `project.style` `"classic"` (company-managed);
- `workflows[].transitions` includes at least one transition with `toCategory` `"DONE"`.

If a template key returns 400, use `com.atlassian.servicedesk:simplified-it-service-management` for NRPA and NRPB instead, and record the 400. NRPA and NRPB must use the same template.

- [ ] **Step 5: The user creates issues with properties (asUser)**

On the admin page: op `s8-create-issues`, args `{"projectKey":"NRPB"}`. Read it back with `bash apps/forge-probe/probe.sh last '{"op":"s8-create-issues"}'`.

Expected: `single.propertyPresent` and `single.matches` are `true`. `bulk.status` is 201. Both `bulk.issues[]` show `propertyPresent: true` and `matches: true`.

Also run `bash apps/forge-probe/probe.sh s8-create-issues '{"projectKey":"NRPB"}'` as the app, and record whether the app identity can create issues too. Spec §3.2 loads demo data `asUser`, but the background scan reads `asApp`.

- [ ] **Step 6: Record S8 and finish S1**

**S8:**
- Probe: `s8-create-project` ×3 and `s8-create-issues` as the user; `s8-create-issues` as the app.
- Evidence:
  - the create statuses;
  - `style` per template;
  - the property checks;
  - the bulk result;
  - the app-identity result.
- Result: PASS when the projects are created and the properties persist from the create call. Single and bulk count separately.
- Fallback when properties do not persist: create, then `PUT` each property.
- Spec amendment if FALLBACK, applied in Task 14. In §7 "Loading", replace "Every demo ticket carries `nightround-seed`." with: "The loader creates each ticket, then writes `nightround-seed` with a separate `PUT /rest/api/3/issue/{key}/properties/nightround-seed`, because properties in the create call did not persist (§17, S8)."

**S1** now gets its template line: per template key, the project style and the names of its transitions into Done-category statuses, with each one marked GLOBAL or DIRECTED.
- Result: PASS when Rovo Chat works, an Assets workspace exists, and a company-managed JSM template has a Done transition named Resolve or similar.
- Decision: the template key the wizard uses for "Corvane Support" is the NRPB one.
- Spec change, applied in Task 14. Whatever the result, §6.3 step 1 names the template: replace "from a built-in JSM template" with "from the JSM template `<template key from NRPB>` (company-managed; S1/S8 in §17)". Any other difference goes into the same section as one sentence per missing item.

Update both summary rows.

- [ ] **Step 7: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/src/jira-helpers.ts apps/forge-probe/src/workflows.ts apps/forge-probe/src/ops/s8-projects.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S8 project and issue creation; S1 template check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: S3, a Jira expression that reads the determination

**Spec row:** S3. Test: the Jira expression syntax for reading an issue property in the validator (`issue.properties[...]`). Success: the expression returns the correct true/false. Fallback: switch to a function-based validator.

**Files:**
- Create: `apps/forge-probe/src/ops/s3-expression.ts`
- Modify: `apps/forge-probe/src/ops.ts`, results file section S3

**Interfaces:**
- Consumes: `determinationValue`, `setProperty`, `deleteProperty`, `errorText`, `DETERMINATION_KEY` (Task 4).
- Produces: op `s3-expression`, and `chosen`, the gate expression id Task 6 puts in the manifest.

- [ ] **Step 1: Write `apps/forge-probe/src/ops/s3-expression.ts`**

```ts
import { type Route, route } from '@forge/api';
import { field, type Jira } from '../http';
import {
  DETERMINATION_KEY,
  deleteProperty,
  determinationValue,
  errorText,
  setProperty,
} from '../jira-helpers';
import { type Op, str } from '../op';

export const EXPRESSIONS: Record<string, string> = {
  E1: "issue.properties['nightround-determination'] != null",
  E2: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')",
  E3: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties.get('nightround-determination')?.outcome ?? '')",
  E4: "typeof issue.properties['nightround-determination'] == 'Map' && ['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination'].outcome)",
};
// E1 only checks presence and is kept for comparison; the gate must also check the outcome.
const GATE_CANDIDATES = ['E2', 'E3', 'E4'];

interface Case {
  name: string;
  value: () => unknown;
  expected: boolean;
  /** A bare string cannot be read as an object; an evaluation error blocks, which is acceptable. */
  errorIsFalse: boolean;
}

const CASES: Case[] = [
  { name: 'absent', value: () => undefined, expected: false, errorIsFalse: false },
  {
    name: 'complaint',
    value: () => determinationValue('COMPLAINT'),
    expected: true,
    errorIsFalse: false,
  },
  {
    name: 'not-complaint',
    value: () => determinationValue('NOT_COMPLAINT'),
    expected: true,
    errorIsFalse: false,
  },
  {
    name: 'unknown-outcome',
    value: () => ({ ...determinationValue('COMPLAINT'), outcome: 'MAYBE' }),
    expected: false,
    errorIsFalse: false,
  },
  { name: 'no-outcome', value: () => ({ schemaVersion: 1 }), expected: false, errorIsFalse: false },
  { name: 'bare-string', value: () => 'COMPLAINT', expected: false, errorIsFalse: true },
];

type Evaluation =
  | { endpoint: string; value: unknown; expensive: unknown }
  | { endpoint: string; error: string };

async function evaluate(jira: Jira, expression: string, issueKey: string): Promise<Evaluation> {
  const endpoints: [string, Route][] = [
    ['evaluate', route`/rest/api/3/expression/evaluate`],
    ['eval', route`/rest/api/3/expression/eval`],
  ];
  for (const [endpoint, path] of endpoints) {
    const reply = await jira.request(path, {
      method: 'POST',
      body: { expression, context: { issue: { key: issueKey } } },
    });
    if (reply.status === 404) continue;
    if (reply.status === 200) {
      return {
        endpoint,
        value: field(reply.body, 'value'),
        expensive: field(reply.body, 'meta', 'complexity', 'expensiveOperations'),
      };
    }
    return { endpoint, error: errorText(reply.body) || `HTTP ${reply.status}` };
  }
  return { endpoint: 'none', error: 'Both expression endpoints returned 404' };
}

export const s3Ops: Record<string, Op> = {
  's3-expression': async (jira, args) => {
    const issueKey = str(args, 'issueKey');
    const rows: { case: Case; results: Record<string, Evaluation> }[] = [];
    for (const c of CASES) {
      const value = c.value();
      if (value === undefined) await deleteProperty(jira, issueKey, DETERMINATION_KEY);
      else await setProperty(jira, issueKey, DETERMINATION_KEY, value);
      const results: Record<string, Evaluation> = {};
      for (const [id, expression] of Object.entries(EXPRESSIONS)) {
        results[id] = await evaluate(jira, expression, issueKey);
      }
      rows.push({ case: c, results });
    }
    await deleteProperty(jira, issueKey, DETERMINATION_KEY);
    const passing = GATE_CANDIDATES.filter((id) =>
      rows.every(({ case: c, results }) => {
        const r = results[id];
        if (!r) return false;
        return 'value' in r ? r.value === c.expected : c.errorIsFalse;
      }),
    );
    return {
      issueKey,
      expressions: EXPRESSIONS,
      rows: rows.map(({ case: c, results }) => ({ case: c.name, expected: c.expected, results })),
      passing,
      chosen: passing[0] ?? null,
    };
  },
};
```

In `src/ops.ts`, add `import { s3Ops } from './ops/s3-expression';` and `...s3Ops` to `OPS`.

- [ ] **Step 2: Deploy, create a test issue, run**

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
bash apps/forge-probe/probe.sh make-issue '{"projectKey":"NRPB","summary":"S3 expression test"}'
bash apps/forge-probe/probe.sh s3-expression '{"issueKey":"<issueKey from make-issue>"}'
```

Expected:
- `"ok": true`.
- `passing` contains at least one of `E2`, `E3`, `E4`; `chosen` is the first of them.
- On `absent`, E1 is `false`. On `unknown-outcome` and `no-outcome`, E1 is `true`, which shows why presence alone is not enough.

If `passing` is empty: read each row's `error` texts. If the only failure is a syntax error in `?.` or `??`, add this variant to `EXPRESSIONS` and `GATE_CANDIDATES`, then redeploy and rerun:

`E5: "issue.properties['nightround-determination'] != null && ['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination'].outcome)"`

- [ ] **Step 3: Record S3**

- Probe: `s3-expression` as the app, using the endpoint each evaluation reports.
- Evidence: a table of cases against E1–E4, with the value or error in each cell; `expensive` for the chosen expression.
- Result: PASS when `chosen` is not null.
- Decision: "The gate expression is `<chosen expression text>`".
- Spec change: "none".

If no expression passes, take the FALLBACK. The function-based validator's handler reads the property with `GET /rest/api/3/issue/{key}/properties/nightround-determination` and returns `{ result, errorMessage }`. Task 6 then needs one change, made before its deploy. Replace the `expression:` line of the `probe-gate` module with `function: probe-gate-fn`. Add a function `probe-gate-fn` with handler `index.gateFunction`, exported from a new `src/gate-function.ts`:

```ts
import api, { route } from '@forge/api';

export async function gateFunction(payload: { issue: { key: string } }) {
  const reply = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${payload.issue.key}/properties/nightround-determination`);
  const body = reply.ok ? ((await reply.json()) as { value?: { outcome?: string } }) : {};
  const outcome = body.value?.outcome;
  const result = outcome === 'COMPLAINT' || outcome === 'NOT_COMPLAINT';
  return {
    result,
    errorMessage:
      'A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2).',
  };
}
```

Add `export { gateFunction } from './gate-function';` to `src/index.ts`.

Spec amendment if FALLBACK, applied in Task 14. In §3.1, change the `jira:workflowValidator` row's role to "Function-based validator: reads `nightround-determination` and blocks Resolve when it is missing (§17, S3)". In §6.1, after the validator message, add: "Function-based validators can be attached only in the new workflow editor."

- [ ] **Step 4: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/src/ops/s3-expression.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S3 Jira expression on the determination property

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: S2, attach the validator by REST and prove the block (gate decision input)

**Spec row:** S2. Test: attach the validator with `POST /rest/api/3/workflows/create`, which creates a new workflow that already has the rule, then assign that workflow to the demo project. Then try `workflows/update` on an existing project. Success: a ticket is blocked when the property is missing. Fallback: manual attachment with a GIF guide, plus the safety net.

Known risks: community post 100057 (Apr 2026) and ECO-911 (Jun 2025) report "Invalid Request Payload", "Other workflow updates are in progress", and a 200 response carrying `ruleUpdateErrors`. Assigning a workflow scheme with `PUT /workflowscheme/project` works only while the project has no issues. That is why NRPA stays empty.

**Files:**
- Create: `apps/forge-probe/src/ops/s2-workflow.ts`
- Modify: `apps/forge-probe/src/workflows.ts` (write part), `apps/forge-probe/manifest.yml`, `apps/forge-probe/src/ops.ts`, results file section S2

**Interfaces:**
- Consumes: `readProjectWorkflows`, `summarize`, `isGateRule`, `statusLookup`, `Json`, `WorkflowBundle` (Task 4); all of `jira-helpers.ts`; the chosen expression from Task 5.
- Produces: ops `s2-capabilities`, `s2-update` (with `remove: true` it detaches), `s2-create`, `s2-block-test`; and `GATE_MARKER = 'ISO 13485'`, the text that identifies a block by this gate.

- [ ] **Step 1: Add the validator module to `manifest.yml`**

Add under `modules:`, using the expression `chosen` in Task 5. E2 is shown:

```yaml
  jira:workflowValidator:
    - key: probe-gate
      name: Nightround probe gate
      description: Spike S2 probe. Blocks the transition until the issue has a Nightround determination.
      expression: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')"
      errorMessage: "A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)."
      projectTypes:
        - company-managed
        - team-managed
```

- [ ] **Step 2: Add the write part to `apps/forge-probe/src/workflows.ts`**

Add these imports at the top: `import { randomUUID } from 'node:crypto';`. Add `getAppContext` to the `@forge/api` import, and `sleep` from `./op`. Append:

```ts
const WORKFLOW_UPDATE_FIELDS = [
  'id',
  'version',
  'statuses',
  'transitions',
  'description',
  'startPointLayout',
  'loopedTransitionContainerLayout',
];
const WORKFLOW_CREATE_FIELDS = [
  'statuses',
  'transitions',
  'description',
  'startPointLayout',
  'loopedTransitionContainerLayout',
];
const STATUS_FIELDS = ['id', 'name', 'statusCategory', 'statusReference', 'description'];

export function pick(source: Json, keys: string[]): Json {
  const out: Json = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/**
 * The validator rule for this app's `probe-gate` module. Variant a is the shape that
 * GET /workflows/capabilities documents; b adds a fresh rule id; c sends only the key.
 * `override` sends a rule exactly as given, to try other shapes without a redeploy.
 */
export function gateRule(variant: string, override?: unknown): Json {
  if (override && typeof override === 'object') return override as Json;
  const context = getAppContext();
  const key = `ari:cloud:ecosystem::extension/${context.appAri.appId}/${context.environmentAri.environmentId}/static/probe-gate`;
  if (variant === 'c') return { ruleKey: 'forge:expression-validator', parameters: { key } };
  const parameters: Json = { key, config: '{}', disabled: 'false', tag: '' };
  if (variant === 'b') parameters.id = randomUUID();
  return { ruleKey: 'forge:expression-validator', parameters };
}

/** Transitions with the gate on every transition into a Done-category status (none when rule is null). */
export function regate(
  bundle: WorkflowBundle,
  workflow: Json,
  rule: Json | null,
  strip: string[],
): Json[] {
  const { category } = statusLookup(bundle);
  return list(workflow.transitions).map((raw) => {
    const transition: Json = { ...(raw as Json) };
    for (const name of strip) delete transition[name];
    const kept = list(transition.validators).filter((v) => !isGateRule(v));
    const intoDone = category.get(String(transition.toStatusReference)) === 'DONE';
    transition.validators = rule && intoDone ? [...kept, rule] : kept;
    return transition;
  });
}

export function statusesFor(bundle: WorkflowBundle, workflows: Json[]): Json[] {
  const used = new Set(
    workflows.flatMap((wf) => list(wf.statuses).map((s) => String(field(s, 'statusReference')))),
  );
  return bundle.statuses
    .filter((s) => used.has(String(s.statusReference)))
    .map((s) => pick(s, STATUS_FIELDS));
}

export function updatePayload(bundle: WorkflowBundle, rule: Json | null, strip: string[]): Json {
  const workflows = bundle.workflows.map((wf) => ({
    ...pick(wf, WORKFLOW_UPDATE_FIELDS),
    transitions: regate(bundle, wf, rule, strip),
  }));
  return { statuses: statusesFor(bundle, workflows), workflows };
}

export function createPayload(
  bundle: WorkflowBundle,
  source: Json,
  name: string,
  rule: Json,
  strip: string[],
): Json {
  const workflow = {
    ...pick(source, WORKFLOW_CREATE_FIELDS),
    name,
    transitions: regate(bundle, source, rule, strip),
  };
  return {
    scope: { type: 'GLOBAL' },
    statuses: statusesFor(bundle, [workflow]),
    workflows: [workflow],
  };
}

export async function waitForTask(jira: Jira, taskId: string) {
  for (let i = 0; i < 15; i++) {
    const reply = await jira.request(route`/rest/api/3/task/${taskId}`);
    const status = field(reply.body, 'status');
    if (status !== 'ENQUEUED' && status !== 'RUNNING') {
      return { status, result: field(reply.body, 'result') };
    }
    await sleep(2000);
  }
  return { status: 'STILL_RUNNING' };
}

/** Validates the payload, then applies it unless validation reports an ERROR or dryRun is set. */
export async function validateThenApply(
  jira: Jira,
  kind: 'create' | 'update',
  payload: Json,
  dryRun: boolean,
) {
  const body = { payload, validationOptions: { levels: ['ERROR', 'WARNING'] } };
  const validation =
    kind === 'update'
      ? await jira.request(route`/rest/api/3/workflows/update/validation`, { method: 'POST', body })
      : await jira.request(route`/rest/api/3/workflows/create/validation`, { method: 'POST', body });
  const errors = list(field(validation.body, 'errors'));
  const blocking = errors.filter((e) => field(e, 'level') === 'ERROR');
  const validationRecord = {
    status: validation.status,
    errors: validation.status === 200 ? errors : validation.body,
  };
  if (validation.status !== 200 || blocking.length > 0 || dryRun) {
    return { validation: validationRecord, applied: null };
  }
  const applied =
    kind === 'update'
      ? await jira.request(route`/rest/api/3/workflows/update`, { method: 'POST', body: payload })
      : await jira.request(route`/rest/api/3/workflows/create`, { method: 'POST', body: payload });
  const taskId = field(applied.body, 'taskId');
  return {
    validation: validationRecord,
    applied: {
      status: applied.status,
      ruleUpdateErrors: field(applied.body, 'workflows', 0, 'ruleUpdateErrors') ?? null,
      error: applied.status >= 300 ? applied.body : undefined,
      task: typeof taskId === 'string' ? await waitForTask(jira, taskId) : null,
    },
  };
}
```

- [ ] **Step 3: Write `apps/forge-probe/src/ops/s2-workflow.ts`**

```ts
import { route } from '@forge/api';
import { field, type Jira, list, ok, type Reply } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  doTransition,
  errorText,
  projectInfo,
  setProperty,
  statusOf,
  transitionsOf,
} from '../jira-helpers';
import { type Op, str } from '../op';
import {
  createPayload,
  gateRule,
  readProjectWorkflows,
  summarize,
  updatePayload,
  validateThenApply,
} from '../workflows';

export const GATE_MARKER = 'ISO 13485';

const strip = (value: unknown) => list(value).map(String);

/** Transitions; when Jira rejects for a reason other than the gate (a required resolution), retries with one. */
async function transitionOnce(jira: Jira, issueKey: string, id: string): Promise<Reply> {
  const first = await doTransition(jira, issueKey, id);
  if (first.status !== 400 || errorText(first.body).includes(GATE_MARKER)) return first;
  const resolutions = list(ok(await jira.request(route`/rest/api/3/resolution`), 'resolutions'));
  const resolutionId = field(resolutions[0], 'id');
  return doTransition(jira, issueKey, id, { resolution: { id: resolutionId } });
}

export const s2Ops: Record<string, Op> = {
  's2-capabilities': async (jira, args) => {
    const project = await projectInfo(jira, str(args, 'projectKey'));
    const issueTypeId = project.issueTypes[0]?.id ?? '';
    const body = ok<unknown>(
      await jira.request(
        route`/rest/api/3/workflows/capabilities?projectId=${project.id}&issueTypeId=${issueTypeId}`,
      ),
      'workflow capabilities',
    );
    const forgeRules = list(field(body, 'forgeRules'));
    return {
      editorScope: field(body, 'editorScope'),
      projectTypes: field(body, 'projectTypes'),
      forgeRuleCount: forgeRules.length,
      probeRules: forgeRules.filter((r) => JSON.stringify(r).includes('probe-gate')),
      ruleWeWouldSend: gateRule('a'),
    };
  },

  's2-update': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const bundle = await readProjectWorkflows(jira, projectKey);
    const rule = args.remove === true ? null : gateRule(String(args.variant ?? 'a'), args.ruleOverride);
    const payload = updatePayload(bundle, rule, strip(args.strip));
    const outcome = await validateThenApply(jira, 'update', payload, args.dryRun === true);
    return { rule, ...outcome, after: summarize(await readProjectWorkflows(jira, projectKey)) };
  },

  's2-create': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const project = await projectInfo(jira, projectKey);
    const bundle = await readProjectWorkflows(jira, projectKey);
    const source = bundle.workflows[0];
    if (!source) throw new Error(`No workflow found for ${projectKey}`);
    const name = `NR Probe gate ${projectKey} ${Date.now()}`;
    const rule = gateRule(String(args.variant ?? 'a'), args.ruleOverride);
    const payload = createPayload(bundle, source, name, rule, strip(args.strip));
    const created = await validateThenApply(jira, 'create', payload, args.dryRun === true);
    if (!created.applied || created.applied.status >= 300) return { rule, created };

    const scheme = await jira.request(route`/rest/api/3/workflowscheme`, {
      method: 'POST',
      body: { name: `NR Probe scheme ${projectKey} ${Date.now()}`, defaultWorkflow: name },
    });
    if (scheme.status >= 300) return { rule, created, scheme: { status: scheme.status, error: scheme.body } };
    const schemeId = String(field(scheme.body, 'id'));
    // 'assign' needs a project without issues; 'switch' migrates a project that has issues.
    const assign =
      args.assignMode === 'switch'
        ? await jira.request(route`/rest/api/3/workflowscheme/project/switch`, {
            method: 'POST',
            body: { projectId: project.id, targetSchemeId: schemeId, mappingsByIssueTypeOverride: [] },
          })
        : await jira.request(route`/rest/api/3/workflowscheme/project`, {
            method: 'PUT',
            body: { projectId: project.id, workflowSchemeId: schemeId },
          });
    return {
      rule,
      created,
      scheme: { status: scheme.status, id: schemeId },
      assign: { status: assign.status, error: assign.status >= 300 ? assign.body : undefined },
      after: summarize(await readProjectWorkflows(jira, projectKey)),
    };
  },

  's2-block-test': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const { key } = await createIssue(jira, projectKey, 'S2 block test');
    const attempts: Record<string, unknown>[] = [];
    const visited = new Set<string>();
    let leaked = false;
    for (let step = 0; step < 8 && !leaked; step++) {
      const status = await statusOf(jira, key);
      visited.add(status);
      const available = await transitionsOf(jira, key);
      for (const t of available.filter((t) => t.to.statusCategory.key === 'done')) {
        const reply = await transitionOnce(jira, key, t.id);
        const message = errorText(reply.body);
        attempts.push({
          from: status,
          transition: t.name,
          to: t.to.name,
          status: reply.status,
          gate: message.includes(GATE_MARKER),
          message,
        });
        if (reply.status === 204) {
          leaked = true;
          break;
        }
      }
      const next = available.find(
        (t) => t.to.statusCategory.key !== 'done' && !visited.has(t.to.name),
      );
      if (!next || leaked) break;
      ok(await doTransition(jira, key, next.id), `move ${key} to ${next.to.name}`);
    }
    if (leaked) return { issueKey: key, leaked, attempts };

    const done = (await transitionsOf(jira, key)).find((t) => t.to.statusCategory.key === 'done');
    if (!done) return { issueKey: key, leaked, attempts, error: 'No Done transition from the last status' };
    await setProperty(jira, key, DETERMINATION_KEY, {
      ...determinationValue('COMPLAINT'),
      outcome: 'MAYBE',
    });
    const invalid = await transitionOnce(jira, key, done.id);
    await setProperty(jira, key, DETERMINATION_KEY, determinationValue('NOT_COMPLAINT'));
    const valid = await transitionOnce(jira, key, done.id); // straight after the write: read-after-write
    return {
      issueKey: key,
      leaked,
      attempts,
      invalidValue: { status: invalid.status, gate: errorText(invalid.body).includes(GATE_MARKER) },
      validValue: { transition: done.name, status: valid.status, message: errorText(valid.body) },
    };
  },
};
```

In `src/ops.ts`, add `import { s2Ops } from './ops/s2-workflow';` and `...s2Ops` to `OPS`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

- [ ] **Step 4: Learn the rule shape**

Run: `bash apps/forge-probe/probe.sh s2-capabilities '{"projectKey":"NRPB"}'`

Expected: `forgeRuleCount` ≥ 1, and `probeRules` lists an entry for `probe-gate`. Compare its `ruleKey` and parameters with `ruleWeWouldSend`. If they differ, send the documented shape as `ruleOverride` in the next steps. If the call returns 401 or 403 as the app, run every S2 op from the admin page instead, as the user, and read it back with `last`.

- [ ] **Step 5: Update path on an existing project (NRPB)**

Run: `bash apps/forge-probe/probe.sh s2-update '{"projectKey":"NRPB","dryRun":true}'`

Expected: `validation.status` 200 with no `ERROR` entries. If an error names a transition field, add that field to `strip`. Examples: `"strip":["properties"]`, or `"strip":["triggers"]`. Retry the dry run. If validation rejects the rule itself, retry with `"variant":"b"`, then `"variant":"c"`, then `"ruleOverride":<the probeRules entry>`. Record every attempt.

Once validation is clean, run the same args without `dryRun`.

Expected:
- `applied.status` 200;
- `applied.ruleUpdateErrors` null or empty;
- `applied.task` null or `COMPLETE`;
- in `after`, every transition with `toCategory` `"DONE"` has `gated: true`.

If you get "Other workflow updates are in progress", wait two minutes and retry once.

- [ ] **Step 6: Create path on an empty project (NRPA)**

Run: `bash apps/forge-probe/probe.sh s2-create '{"projectKey":"NRPA","dryRun":true}'`, then the same without `dryRun`. Use the same `strip`/`variant` the update path needed.

Expected: `created.applied.status` 200, `scheme.status` 201, `assign.status` 204, and every DONE transition in `after` gated.

If the update path failed and the create path worked, also try the switch on NRPB, which has issues: `bash apps/forge-probe/probe.sh s2-create '{"projectKey":"NRPB","assignMode":"switch"}'`. This matters because spec §7 loads demo data first and attaches the gate after.

- [ ] **Step 7: Block test on each project the gate reached**

Run: `bash apps/forge-probe/probe.sh s2-block-test '{"projectKey":"NRPB"}'`, and the same for `NRPA` if the create path worked.

Expected:
- `leaked: false`;
- every entry in `attempts` has `status` 400 and `gate: true`; the attempts cover every Done-category transition reachable from the statuses walked;
- `invalidValue` has `status` 400 and `gate: true`;
- `validValue.status` is 204.

- [ ] **Step 8: The user checks the UI message**

Run: `bash apps/forge-probe/probe.sh make-issue '{"projectKey":"NRPB","summary":"S2 UI check"}'`. Ask the user to open that issue in the JSM agent view and try Resolve, and Cancel if offered. They report:
- whether the transition was blocked;
- the exact message shown;
- whether it was shown inline or as a flag.

- [ ] **Step 9: Manual attachment, only if both REST paths failed**

This is the spec's fallback, and Plan 3 needs proof that it works. Ask the user to open NRPB's workflow in the workflow editor. On every transition into a Done-category status, they add the validator "Nightround probe gate" (Rules, Validate details, Forge validators), then publish. Then run Step 7 again on NRPB. Record how long the manual steps took. That time sizes the GIF guide.

- [ ] **Step 10: Record S2**

- Probe: which ops ran, with which identity, which `strip`/`variant` worked, and what each attempt returned (status codes and error texts).
- Evidence:
  - the `after` summaries;
  - the block-test `attempts` table (from status, transition, status code, gate);
  - `invalidValue` and `validValue`;
  - the UI message.
- Result:
  - **PASS** when the update or create path attached the gate and the block test passed.
  - **PARTIAL** when only the create path worked, or only on an empty project.
  - **FALLBACK** when neither path worked.
- Decision input for Task 8, one line: "update path works (asApp|asUser)", "create path only", or "manual only".

Update the summary row.

- [ ] **Step 11: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/manifest.yml apps/forge-probe/src/workflows.ts apps/forge-probe/src/ops/s2-workflow.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S2 attach the gate by REST and block test

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

If Task 5 took the fallback, also stage `apps/forge-probe/src/gate-function.ts` and `apps/forge-probe/src/index.ts`.

---

### Task 7: S5, Assets create and read as the user (Assets decision input)

**Spec row:** S5. Test: load Assets `asUser` from the admin page, and read with `POST /object/aql`. Success: create and read both work. Fallback: `SqlRegistry` is the default.

**Files:**
- Create: `apps/forge-probe/src/ops/s5-assets.ts`
- Modify: `apps/forge-probe/src/ops.ts`, results file section S5

**Interfaces:**
- Consumes: `Jira`, `Reply`, `ok`, `field`, `list` (Task 1).
- Produces: ops `s5-assets`, `s5-read`, `s5-cleanup`.

- [ ] **Step 1: Write `apps/forge-probe/src/ops/s5-assets.ts`**

```ts
import { route } from '@forge/api';
import { field, type Jira, list, ok, type Reply } from '../http';
import type { Op } from '../op';

const SCHEMA_KEY = 'NRPROBE';
const GTIN = '09520000123451';

async function workspaceId(jira: Jira): Promise<string> {
  const body = ok<unknown>(
    await jira.request(route`/rest/servicedeskapi/assets/workspace`),
    'Assets workspace',
  );
  const id = field(body, 'values', 0, 'workspaceId');
  if (typeof id !== 'string') throw new Error('No Assets workspace on this site');
  return id;
}

async function findSchema(jira: Jira, wid: string): Promise<string | null> {
  const reply = await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/list`);
  const match = list(field(reply.body, 'values')).find(
    (s) => field(s, 'objectSchemaKey') === SCHEMA_KEY,
  );
  return match ? String(field(match, 'id')) : null;
}

async function labelAttributeId(jira: Jira, wid: string, typeId: string): Promise<string> {
  const attributes = list(
    ok(
      await jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttype/${typeId}/attributes`),
      'object type attributes',
    ),
  );
  const label = attributes.find((a) => field(a, 'label') === true || field(a, 'name') === 'Name');
  return String(field(label, 'id'));
}

async function aql(jira: Jira, wid: string, qlQuery: string) {
  const reply = await jira.request(
    route`/jsm/assets/workspace/${wid}/v1/object/aql?startAt=0&maxResults=25&includeAttributes=true`,
    { method: 'POST', body: { qlQuery } },
  );
  return {
    status: reply.status,
    count: list(field(reply.body, 'values')).length,
    error: reply.status >= 300 ? reply.body : undefined,
  };
}

export const s5Ops: Record<string, Op> = {
  's5-assets': async (jira, args) => {
    const steps: { step: string; status: number; detail?: unknown }[] = [];
    const record = (step: string, reply: Reply, detail?: unknown) => {
      const good = reply.status >= 200 && reply.status < 300;
      steps.push({ step, status: reply.status, detail: good ? detail : reply.body });
      return good;
    };
    const wid = await workspaceId(jira);

    let schemaId = await findSchema(jira, wid);
    if (schemaId) {
      steps.push({ step: 'reuse schema', status: 200, detail: { id: schemaId } });
    } else {
      const schema = await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/create`, {
        method: 'POST',
        body: {
          name: 'Nightround Probe Devices',
          objectSchemaKey: SCHEMA_KEY,
          description: 'Spike S5 probe. Safe to delete.',
        },
      });
      if (!record('create schema', schema, { id: field(schema.body, 'id') })) return { steps };
      schemaId = String(field(schema.body, 'id'));
    }

    const icons = await jira.request(route`/jsm/assets/workspace/${wid}/v1/icon/global`);
    if (!record('list icons', icons)) return { steps };
    const iconId = String(field(icons.body, 0, 'id'));

    const createType = (name: string) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttype/create`, {
        method: 'POST',
        body: { name, iconId, objectSchemaId: schemaId },
      });
    const createAttribute = (typeId: string, body: unknown) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttypeattribute/${typeId}`, {
        method: 'POST',
        body,
      });
    const createObject = (typeId: string, values: [string, string][]) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/object/create`, {
        method: 'POST',
        body: {
          objectTypeId: typeId,
          attributes: values.map(([attributeId, value]) => ({
            objectTypeAttributeId: attributeId,
            objectAttributeValues: [{ value }],
          })),
        },
      });

    const productType = await createType('Product');
    if (!record('create Product type', productType, { id: field(productType.body, 'id') })) {
      return { steps };
    }
    const productTypeId = String(field(productType.body, 'id'));
    const udi = await createAttribute(productTypeId, { name: 'UDI-DI', type: 0, defaultTypeId: 0 });
    if (!record('create UDI-DI text attribute', udi, { id: field(udi.body, 'id') })) return { steps };
    const productNameId = await labelAttributeId(jira, wid, productTypeId);
    const product = await createObject(productTypeId, [
      [productNameId, 'Corvane Tidal'],
      [String(field(udi.body, 'id')), GTIN],
    ]);
    if (!record('create Product object', product, { key: field(product.body, 'objectKey') })) {
      return { steps };
    }

    const lotType = await createType('Lot');
    if (!record('create Lot type', lotType, { id: field(lotType.body, 'id') })) return { steps };
    const lotTypeId = String(field(lotType.body, 'id'));
    // Spec §4.3: Lot references Product. `referenceBody` lets a rerun try another attribute shape.
    const referenceBody = args.referenceBody ?? { name: 'Product', type: 1, typeValue: productTypeId };
    const reference = await createAttribute(lotTypeId, referenceBody);
    const referenceWorks = record('create Product reference attribute', reference, {
      id: field(reference.body, 'id'),
    });
    const productAttribute = referenceWorks
      ? reference
      : await createAttribute(lotTypeId, { name: 'Product UDI-DI', type: 0, defaultTypeId: 0 });
    if (!referenceWorks && !record('create Product UDI-DI text attribute (fallback)', productAttribute)) {
      return { steps };
    }
    const lotNameId = await labelAttributeId(jira, wid, lotTypeId);
    const lot = await createObject(lotTypeId, [
      [lotNameId, '2406A'],
      [
        String(field(productAttribute.body, 'id')),
        referenceWorks ? String(field(product.body, 'objectKey')) : GTIN,
      ],
    ]);
    if (!record('create Lot object', lot, { key: field(lot.body, 'objectKey') })) return { steps };

    return {
      schemaId,
      referenceWorks,
      steps,
      productByGtin: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Product" AND "UDI-DI" = "${GTIN}"`,
      ),
      lotByNumber: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Lot" AND Name = "2406A"`,
      ),
    };
  },

  's5-read': async (jira) => {
    const wid = await workspaceId(jira);
    const schemaId = await findSchema(jira, wid);
    return {
      schemaFound: schemaId !== null,
      productByGtin: schemaId
        ? await aql(jira, wid, `objectSchemaId = ${schemaId} AND "UDI-DI" = "${GTIN}"`)
        : null,
    };
  },

  's5-cleanup': async (jira) => {
    const wid = await workspaceId(jira);
    const schemaId = await findSchema(jira, wid);
    if (!schemaId) return { deleted: false, reason: 'no probe schema' };
    const reply = await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/${schemaId}`, {
      method: 'DELETE',
    });
    return { deleted: reply.status < 300, status: reply.status };
  },
};
```

In `src/ops.ts`, add `import { s5Ops } from './ops/s5-assets';` and `...s5Ops` to `OPS`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

- [ ] **Step 2: The user runs the create and read as themselves**

On the admin page: op `s5-assets`, args `{}`, Run. The controller reads it back with `bash apps/forge-probe/probe.sh last '{"op":"s5-assets"}'`.

Expected:
- every entry in `steps` has a 2xx status;
- `productByGtin.count` 1 and `lotByNumber.count` 1.

If the reference attribute failed, and its error names a missing field such as `additionalValue`, run again with `{"referenceBody":{…}}` and that field added. The schema is reused. Record each attempt.

- [ ] **Step 3: The same reads as the app**

Run: `bash apps/forge-probe/probe.sh s5-read`
Record the statuses. A 401 confirms ECO-1808 for reads. Spec §3.2 already runs Assets `asUser` only from a UI click, so a 401 here changes nothing.

- [ ] **Step 4: Record S5**

- Probe: `s5-assets` as the user, `s5-read` as the app.
- Evidence: the steps table, `referenceWorks`, both AQL counts, and the app-identity statuses.
- Result:
  - **PASS** when the user identity created the schema, both types and both objects, and both AQL reads returned 1.
  - **FALLBACK** otherwise. The section names the first failing step.
- Decision input for Task 8, one line: "Assets works asUser (reference attribute: yes|no)" or "Assets fails at <step>".

Update the summary row.

- [ ] **Step 5: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/src/ops/s5-assets.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S5 Assets create and AQL read as the user

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: 24 Nov decisions, the gate and Assets, in the spec

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-nightround-design.md` (§6.3 steps 3–4, §4.3, §9, §13), results file sections S2 and S5

**Interfaces:**
- Consumes: the decision lines recorded in Task 6 Step 10 and Task 7 Step 4.

- [ ] **Step 1: Write the gate decision into the spec**

Pick the branch that matches S2's decision line. Replace §6.3 step 4 in full. Currently it reads: "4. **Gate:** try to attach the validator automatically to **every transition into a status in the Done category**, …; meanwhile, turn on the safety-net trigger."

The S2 **update path works** branch:

```markdown
4. **Gate:** attach the validator with `POST /rest/api/3/workflows/update`, as <the identity that worked: the admin running the wizard (`asUser`) | the app (`asApp`)>, to **every transition into a status in the Done category** of each workflow the project uses, including "Cancel request", because a canceled request can still contain a complaint. The rule is `forge:expression-validator` with the validator's extension ARI (§17, S2). The wizard then runs the S2 block check on a test issue and shows the result. If attaching fails on a customer's workflow, show the 60-second GIF guide and a **Verify** button; meanwhile, turn on the safety-net trigger.
```

The **create path only** branch. Use it only if the switch to a scheme on a project with issues also worked; otherwise use the manual branch:

```markdown
4. **Gate:** after the demo data is loaded, create a copy of the project's workflow with the validator on **every transition into a status in the Done category**, including "Cancel request" (`POST /rest/api/3/workflows/create`), and switch the project to a workflow scheme that uses it (`POST /rest/api/3/workflowscheme/project/switch`). Updating a workflow in place did not work (§17, S2). An existing customer project gets the 60-second GIF guide and a **Verify** button; meanwhile, turn on the safety-net trigger.
```

The **manual only** branch:

```markdown
4. **Gate:** Jira's REST API could not attach a Forge validator (§17, S2). The wizard shows a 60-second GIF guide for adding the "Nightround determination gate" validator to **every transition into a status in the Done category**, including "Cancel request", and a **Verify** button that runs the S2 block check on a test issue. The safety-net trigger is on from the start and stays on.
```

- [ ] **Step 2: Write the Assets decision into the spec**

For S5 **PASS**, append to §4.3: "Spike S5 created this schema and read it with AQL `asUser` (§17). <If `referenceWorks` is false: 'Lot stores the product's UDI-DI as a text attribute, because the reference attribute could not be created by REST.'>" §6.3 step 3 is unchanged.

For S5 **FALLBACK**, replace the §4.3 sentence "The wizard picks the adapter based on the result of the Assets check." with: "`SqlRegistry` is the default (§17, S5). `AssetsRegistry` stays behind the interface, but the wizard does not create the schema." Replace §6.3 step 3 with: "3. **Devices:** load 2 products and 6 lots into the SQL device registry (`device_product`, `device_lot`)."

- [ ] **Step 3: Record both decisions in §13 and note §10**

Append two rows to the §13 table:

```markdown
| 24 Nov | Resolve gate: <one sentence matching the Step 1 branch> | S2 (§17): <the block-test evidence in a few words> |
| 24 Nov | Devices: <"Assets, created and read `asUser`; SqlRegistry only where the site has no Assets workspace" or "SqlRegistry is the default"> | S5 (§17): <the evidence in a few words> |
```

Below the §10 table, add: "Results and the decisions they led to are in §17 and in `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`."

Add a new section at the end of the spec. Task 14 fills the remaining rows:

```markdown
## 17. Spike results (Plan 2)

Details and evidence: `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`.

| # | Result | Decision |
|---|---|---|
| S2 | <PASS / PARTIAL / FALLBACK> | <the gate decision> |
| S5 | <PASS / FALLBACK> | <the devices decision> |
```

- [ ] **Step 4: Fill the S2 and S5 "Decision" and "Spec change" lines in the results file, and commit**

```bash
git add docs/superpowers/specs/2026-11-18-nightround-design.md docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "docs(spec): 24 Nov decisions on the Resolve gate and Assets from spikes S2 and S5

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: S4, JQL on indexed issue properties

**Spec row:** S4. Test: `jira:entityProperty` and JQL on properties. Filter by `nightround-triage.verdict` and `nightround-determination.outcome`, and also try `IS EMPTY`. Success: filtering by value works. Fallback: use the `nightround-unevaluated` label; excluding tickets that have a determination always relies on the SQL table.

**Files:**
- Create: `apps/forge-probe/src/ops/s4-jql.ts`
- Modify: `apps/forge-probe/manifest.yml`, `apps/forge-probe/src/ops.ts`, results file section S4

**Interfaces:**
- Consumes: `createIssue`, `setProperty`, `determinationValue`, `errorText`, `TRIAGE_KEY`, `DETERMINATION_KEY` (Task 4); `TriagePropertySchema`, `SCHEMA_VERSION`, `Verdict` from `@nightround/contract`; `RULES_VERSION` from `@nightround/screening`.
- Produces: op `s4-jql`. The probe search aliases `nrProbeVerdict` and `nrProbeOutcome` keep the product names `nightround*` free for Plan 3.

- [ ] **Step 1: Add the index modules to `manifest.yml`**

Add under `modules:`:

```yaml
  jira:entityProperty:
    - key: probe-triage-index
      entityType: issue
      propertyKey: nightround-triage
      values:
        - path: verdict
          type: string
          searchAlias: nrProbeVerdict
    - key: probe-determination-index
      entityType: issue
      propertyKey: nightround-determination
      values:
        - path: outcome
          type: string
          searchAlias: nrProbeOutcome
```

- [ ] **Step 2: Write `apps/forge-probe/src/ops/s4-jql.ts`**

```ts
import { route } from '@forge/api';
import { SCHEMA_VERSION, TriagePropertySchema, type Verdict } from '@nightround/contract';
import { RULES_VERSION } from '@nightround/screening';
import { field, type Jira, list } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  errorText,
  setProperty,
  TRIAGE_KEY,
} from '../jira-helpers';
import { num, type Op, sleep, str } from '../op';

/** A triage property that passes the contract schema. */
function triageValue(verdict: Verdict) {
  return TriagePropertySchema.parse({
    schemaVersion: SCHEMA_VERSION,
    verdict,
    score: verdict === 'likely' ? 80 : 5,
    harmSignal: false,
    howTo: false,
    categories: [],
    evidence: [],
    ae: null,
    udis: [],
    lots: [],
    rulesVersion: RULES_VERSION,
    model: null,
    mode: 'rules-only',
    at: new Date().toISOString(),
  });
}

async function search(jira: Jira, jql: string, reconcileIssues?: number[]) {
  const reply = await jira.request(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: { jql, fields: ['summary'], maxResults: 50, ...(reconcileIssues ? { reconcileIssues } : {}) },
  });
  if (reply.status !== 200) return { status: reply.status, keys: [] as string[], error: errorText(reply.body) };
  const keys = list(field(reply.body, 'issues')).map((i) => String(field(i, 'key')));
  return { status: 200, keys: keys.sort() };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

export const s4Ops: Record<string, Op> = {
  's4-jql': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const waitMs = num(args, 'waitSeconds', 35) * 1000;
    const a = await createIssue(jira, projectKey, 'S4 likely, complaint');
    const b = await createIssue(jira, projectKey, 'S4 unlikely');
    const c = await createIssue(jira, projectKey, 'S4 no properties');
    await setProperty(jira, a.key, TRIAGE_KEY, triageValue('likely'));
    await setProperty(jira, a.key, DETERMINATION_KEY, determinationValue('COMPLAINT'));
    await setProperty(jira, b.key, TRIAGE_KEY, triageValue('unlikely'));
    const written = Date.now();

    const scope = `project = ${projectKey} AND key in (${a.key}, ${b.key}, ${c.key})`;
    const queries = [
      { id: 'Q1', jql: `${scope} AND nrProbeVerdict = likely`, expected: [a.key] },
      {
        id: 'Q2',
        jql: `${scope} AND issue.property["nightround-triage"].verdict = likely`,
        expected: [a.key],
      },
      { id: 'Q3', jql: `${scope} AND nrProbeOutcome = COMPLAINT`, expected: [a.key] },
      { id: 'Q4', jql: `${scope} AND nrProbeOutcome IS EMPTY`, expected: [b.key, c.key].sort() },
      { id: 'Q5', jql: `${scope} AND nrProbeOutcome IS NOT EMPTY`, expected: [a.key] },
      { id: 'Q6', jql: `${scope} AND nrProbeVerdict != likely`, expected: [b.key] },
    ];
    const results = new Map<string, { matchedAfterMs: number | null; last: unknown }>();
    while (Date.now() - written < waitMs) {
      for (const q of queries) {
        if (results.get(q.id)?.matchedAfterMs != null) continue;
        const r = await search(jira, q.jql);
        results.set(q.id, {
          matchedAfterMs: same(r.keys, q.expected) ? Date.now() - written : null,
          last: r,
        });
      }
      if (queries.every((q) => results.get(q.id)?.matchedAfterMs != null)) break;
      await sleep(2000);
    }

    // Read-after-write: a fresh write, searched at once with and without reconcileIssues.
    const d = await createIssue(jira, projectKey, 'S4 reconcile');
    await setProperty(jira, d.key, TRIAGE_KEY, triageValue('likely'));
    const fresh = `key = ${d.key} AND nrProbeVerdict = likely`;
    const plain = await search(jira, fresh);
    const reconciled = await search(jira, fresh, [Number(d.id)]);

    return {
      issues: { likelyComplaint: a.key, unlikely: b.key, none: c.key },
      queries: queries.map((q) => ({ ...q, ...results.get(q.id) })),
      readAfterWrite: {
        plain: plain.keys.includes(d.key),
        reconciled: reconciled.keys.includes(d.key),
        reconciledError: reconciled.error,
      },
    };
  },
};
```

In `src/ops.ts`, add `import { s4Ops } from './ops/s4-jql';` and `...s4Ops` to `OPS`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

- [ ] **Step 3: Run**

Run: `bash apps/forge-probe/probe.sh s4-jql '{"projectKey":"NRPB"}'`

Expected:
- Q1, or Q2 or both, and Q3 have a non-null `matchedAfterMs`;
- Q4 to Q6 are informational;
- `readAfterWrite` shows whether `reconcileIssues` gives read-after-write.

If Q1–Q3 are all null after 35 s, run the op again with `{"projectKey":"NRPB","waitSeconds":50}` once. Indexing may lag on a fresh module.

- [ ] **Step 4: Record S4**

- Probe: `s4-jql` as the app.
- Evidence: a per-query table of JQL, expected, last keys, `matchedAfterMs`, and error; plus `readAfterWrite`.
- Result:
  - **PASS** when Q3, and Q1 or Q2, matched.
  - **FALLBACK** when filtering by value never matched.
- Decision: the JQL form Plan 4 uses (alias or `issue.property[...]`), and the index delay seen. Spec §6.2 already avoids `IS EMPTY`; record what Q4 and Q5 did.

Spec amendment if FALLBACK, applied in Task 14. Append to the §4.1 sentence about `nightround-index`: "JQL filtering by these values did not work (§17, S4). Night round and the actions add the label `nightround-unevaluated` instead, and excluding tickets with a determination relies on the `determination` table."

Update the summary row.

- [ ] **Step 5: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/manifest.yml apps/forge-probe/src/ops/s4-jql.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S4 JQL on indexed issue properties

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: S7, Forge LLM latency in an async consumer

**Spec row:** S7. Test: Forge LLM latency with Haiku in an async consumer, and which models `list()` returns. Success: p95 under 10 seconds per ticket. Fallback: shrink the prompt and raise the filter threshold.

**Files:**
- Create: `apps/forge-probe/src/forge-llm.ts`, `apps/forge-probe/src/llm-consumer.ts`, `apps/forge-probe/src/ops/s7-llm.ts`
- Modify: `apps/forge-probe/manifest.yml`, `apps/forge-probe/src/index.ts`, `apps/forge-probe/src/ops.ts`, results file section S7

**Interfaces:**
- Consumes: `triage`, `LlmClient`, `LlmRequest`, `TextSegment` from `@nightround/screening`; `chat`, `list` from `@forge/llm`; `Queue`, `AsyncEvent` from `@forge/events`.
- Produces:
  - `class ForgeLlmClient implements LlmClient { calls: LlmCall[] }` and `pickModel()`. Plan 3 reuses both.
  - Ops `s7-models`, `s7-start` (`{ runId, cases, maxLlmChars? }`), `s7-report` (`{ runId }`).

- [ ] **Step 1: Add the LLM and queue modules to `manifest.yml`**

Add under `modules:`:

```yaml
  llm:
    - key: probe-llm
      model:
        - claude
  consumer:
    - key: probe-llm-consumer
      queue: probe-llm
      function: probe-llm-consume
```

Add to the `function:` list:

```yaml
    - key: probe-llm-consume
      handler: index.llmConsumer
      timeoutSeconds: 300
```

- [ ] **Step 2: Write `apps/forge-probe/src/forge-llm.ts`**

```ts
import { chat, list } from '@forge/llm';
import type { LlmClient, LlmRequest } from '@nightround/screening';

export interface LlmCall {
  ms: number;
  inputTokens: number | null;
  outputTokens: number | null;
  finishReason: string | null;
  error?: string;
}

/** Spec §5.3: the newest ACTIVE Haiku, else claude-sonnet-4-6. No temperature is sent. */
export async function pickModel() {
  const { models } = await list();
  const haiku = models
    .filter((m) => m.status.toLowerCase() === 'active' && m.model.includes('haiku'))
    .map((m) => m.model)
    .sort()
    .reverse();
  return { model: haiku[0] ?? 'claude-sonnet-4-6', models };
}

export class ForgeLlmClient implements LlmClient {
  readonly calls: LlmCall[] = [];

  constructor(readonly model: string) {}

  async complete(request: LlmRequest): Promise<string> {
    const started = Date.now();
    try {
      const response = await chat({
        model: this.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        max_completion_tokens: request.maxOutputTokens,
      });
      const choice = response.choices[0];
      this.calls.push({
        ms: Date.now() - started,
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
        finishReason: choice?.finish_reason ?? null,
      });
      const content = choice?.message.content ?? '';
      return typeof content === 'string' ? content : content.map((part) => part.text).join('');
    } catch (error) {
      this.calls.push({
        ms: Date.now() - started,
        inputTokens: null,
        outputTokens: null,
        finishReason: null,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
```

- [ ] **Step 3: Write `apps/forge-probe/src/llm-consumer.ts`**

```ts
import type { AsyncEvent } from '@forge/events';
import { kvs } from '@forge/kvs';
import { type TextSegment, triage } from '@nightround/screening';
import { ForgeLlmClient } from './forge-llm';

interface Job {
  runId: string;
  model: string;
  caseId: string;
  label: string;
  harm: boolean;
  maxLlmChars: number | null;
  segments: TextSegment[];
}

export async function llmConsumer(event: AsyncEvent): Promise<void> {
  const job = event.body as unknown as Job;
  const llm = new ForgeLlmClient(job.model);
  const started = Date.now();
  const result = await triage(job.segments, {
    llm,
    llmPolicy: 'always',
    ...(job.maxLlmChars ? { maxLlmChars: job.maxLlmChars } : {}),
  });
  await kvs.set(`s7:${job.runId}:${job.caseId}`, {
    caseId: job.caseId,
    label: job.label,
    harm: job.harm,
    chars: job.segments.reduce((n, s) => n + s.text.length, 0),
    ms: Date.now() - started,
    calls: llm.calls,
    verdict: result.verdict,
    mode: result.mode,
    fallbackReason: result.fallbackReason,
  });
}
```

Add `export { llmConsumer } from './llm-consumer';` to `src/index.ts`.

- [ ] **Step 4: Write `apps/forge-probe/src/ops/s7-llm.ts`**

```ts
import { Queue } from '@forge/events';
import { kvs, WhereConditions } from '@forge/kvs';
import { type LlmCall, pickModel } from '../forge-llm';
import { field, list } from '../http';
import { type Op, str } from '../op';

const queue = new Queue({ key: 'probe-llm' });

interface Row {
  caseId: string;
  label: string;
  harm: boolean;
  chars: number;
  ms: number;
  calls: LlmCall[];
  verdict: string;
  mode: string;
  fallbackReason: string | null;
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

const spread = (values: number[]) => ({
  p50: percentile(values, 50),
  p95: percentile(values, 95),
  max: values.length ? Math.max(...values) : null,
});

export const s7Ops: Record<string, Op> = {
  's7-models': async () => pickModel(),

  's7-start': async (_jira, args) => {
    const runId = str(args, 'runId');
    const maxLlmChars = typeof args.maxLlmChars === 'number' ? args.maxLlmChars : null;
    const { model } = await pickModel();
    const events = list(args.cases).map((c) => ({
      body: {
        runId,
        model,
        maxLlmChars,
        caseId: String(field(c, 'id')),
        label: String(field(c, 'label')),
        harm: field(c, 'harm') === true,
        segments: list(field(c, 'segments')),
      },
    }));
    for (let i = 0; i < events.length; i += 50) await queue.push(events.slice(i, i + 50));
    await kvs.set(`s7run:${runId}`, { model, maxLlmChars, count: events.length, at: new Date().toISOString() });
    return { runId, model, maxLlmChars, pushed: events.length };
  },

  's7-report': async (_jira, args) => {
    const runId = str(args, 'runId');
    const rows: Row[] = [];
    let cursor: string | undefined;
    do {
      let query = kvs.query().where('key', WhereConditions.beginsWith(`s7:${runId}:`)).limit(100);
      if (cursor) query = query.cursor(cursor);
      const page = await query.getMany<Row>();
      rows.push(...page.results.map((r) => r.value));
      cursor = page.nextCursor;
    } while (cursor);

    const calls = rows.flatMap((r) => r.calls);
    const good = calls.filter((c) => !c.error);
    const flagged = (r: Row) => r.verdict !== 'unlikely';
    const complaints = rows.filter((r) => r.label === 'complaint');
    const negatives = rows.filter((r) => r.label === 'not_complaint');
    const fallbacks: Record<string, number> = {};
    for (const r of rows) {
      const reason = r.fallbackReason ?? 'none (hybrid)';
      fallbacks[reason] = (fallbacks[reason] ?? 0) + 1;
    }
    const inputTokens = good.reduce((n, c) => n + (c.inputTokens ?? 0), 0);
    const outputTokens = good.reduce((n, c) => n + (c.outputTokens ?? 0), 0);
    return {
      runId,
      meta: await kvs.get(`s7run:${runId}`),
      received: rows.length,
      ticketMs: spread(rows.map((r) => r.ms)),
      callMs: spread(good.map((c) => c.ms)),
      calls: {
        total: calls.length,
        errors: calls.length - good.length,
        errorSamples: calls.filter((c) => c.error).slice(0, 3).map((c) => c.error),
        ticketsWithRetry: rows.filter((r) => r.calls.length > 1).length,
      },
      tokens: {
        input: inputTokens,
        output: outputTokens,
        perTicketInput: rows.length ? Math.round(inputTokens / rows.length) : null,
        perTicketOutput: rows.length ? Math.round(outputTokens / rows.length) : null,
      },
      fallbacks,
      withLlm: {
        recall: `${complaints.filter(flagged).length}/${complaints.length}`,
        falseAlarm: `${negatives.filter(flagged).length}/${negatives.length}`,
      },
      slowest: [...rows]
        .sort((x, y) => y.ms - x.ms)
        .slice(0, 3)
        .map((r) => ({ caseId: r.caseId, chars: r.chars, ms: r.ms, calls: r.calls.length })),
    };
  },
};
```

In `src/ops.ts`, add `import { s7Ops } from './ops/s7-llm';` and `...s7Ops` to `OPS`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
```

Adding the `llm` module is a major version change that the admin must approve. Ask the user to run: `npx forge install -e development --site <demo-site> --product jira --upgrade`.

- [ ] **Step 5: Models, then build the cases file**

Run: `bash apps/forge-probe/probe.sh s7-models`
Expected: a `models` list and the chosen `model`. Record whether any Haiku is `active`. Haiku 4.5's tentative retirement date, 15 Oct 2026, has passed.

Build the args file from the two dev sets, plus one synthetic ticket over the 6,000-character limit:

```bash
node -e '
const fs = require("node:fs");
const dev = JSON.parse(fs.readFileSync("eval/dev/cases.json", "utf8"));
const dev2 = JSON.parse(fs.readFileSync("eval/dev2/cases.json", "utf8"));
const filler = "Thanks for the quick help with my order and the training session last week. ".repeat(80);
const long = { id: "L01", label: "complaint", harm: false, segments: [
  { source: "summary", text: "Question about my account" },
  { source: "description", text: filler },
  { source: "comment:1", text: "Also, the cartridge cracked and leaked insulin overnight." },
] };
const cases = [...dev, ...dev2, long].map(({ id, label, harm, segments }) => ({ id, label, harm, segments }));
fs.writeFileSync(process.argv[1], JSON.stringify({ runId: process.argv[2], cases }));
console.log(cases.length, "cases");
' "$SCRATCH/s7-run1.json" run1
```

Expected: `59 cases`.

- [ ] **Step 6: Run and report**

```bash
bash apps/forge-probe/probe.sh s7-start @"$SCRATCH/s7-run1.json"
```

Expected: `pushed` 59. Wait about two minutes, then run:

```bash
bash apps/forge-probe/probe.sh s7-report '{"runId":"run1"}'
```

Repeat the report until `received` is 59, or until 15 minutes have passed. If rows are missing, read `npx forge logs -e development -n 50` from `apps/forge-probe` for consumer errors.

Expected:
- `ticketMs.p95` is below 10000;
- `calls.errors` is 0;
- `fallbacks` is mostly `none (hybrid)`;
- `slowest` includes `L01`.

L01 must not be `unlikely`: its complaint sits beyond the LLM cut, so the merge's safety floor applies.

- [ ] **Step 7: Fallback, only if p95 ≥ 10 s**

Rebuild the args file with run id `run2`. Run `s7-start` with `maxLlmChars` 3000 added to the args file's JSON: edit the node script's `JSON.stringify({ runId: …, maxLlmChars: 3000, cases })`. Then report again. Night round's filter threshold only changes how many bulk tickets reach the LLM, not the latency of one. If run2 still has p95 ≥ 10 s, record that live triage misses the target and the latency per character. Do not raise the threshold in the spec without the user.

- [ ] **Step 8: Record S7**

- Probe: `s7-models`, `s7-start`/`s7-report` for run1 (and run2), all as the app; the job runs in a consumer.
- Evidence:
  - the model list and the chosen model;
  - `ticketMs`, `callMs`, `calls`, `tokens`, `fallbacks`, `withLlm` (dev and dev2 with the LLM; tuning sets, reported for context) and `slowest`.
- Cost line: input tokens/ticket × input price + output tokens/ticket × output price, for the chosen model. Then × 300 calls/day for the daily ceiling. Haiku 4.5 costs $1 in / $5 out per 1M tokens; Sonnet 4.5 costs $3 / $15. Prices are from the Forge LLM pricing page, which lists no newer models.
- Result: **PASS** if run1 p95 < 10 s. **FALLBACK** if run2 was needed.
- Decision: the model Plan 3 uses, and `maxLlmChars` (6,000, or 3,000 on FALLBACK).

Spec amendments, applied in Task 14:
- If the chosen model is not a Haiku, update §5.3's first bullet with the observed model, and check §1 measure 4 ($50–80) against the cost line.
- On FALLBACK, change "truncated at 6,000 characters" in §5.1 step 1 to "truncated at 3,000 characters (§17, S7)".

Update the summary row.

- [ ] **Step 9: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/manifest.yml apps/forge-probe/src/forge-llm.ts apps/forge-probe/src/llm-consumer.ts apps/forge-probe/src/ops/s7-llm.ts apps/forge-probe/src/index.ts apps/forge-probe/src/ops.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S7 Forge LLM latency in an async consumer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: S6, a Rovo agent with one action, and `rovo:mcp` from Claude Code

**Spec row:** S6. Test: `rovo:agent` + 1 action + `rovo:mcp`, called from Claude Code. Success: the agent and MCP return data. Fallback: keep the agent; MCP becomes optional in the video.

**Files:**
- Create: `apps/forge-probe/src/actions.ts`
- Modify: `apps/forge-probe/manifest.yml`, `apps/forge-probe/src/index.ts`, results file section S6

**Interfaces:**
- Consumes: `field` (Task 1).
- Produces:
  - action `probe-get-issue`, input `issueKey`, returning `{ issueKey, summary, status, determinationOutcome }`; each call is stored under `last:action:probe-get-issue`;
  - `readIssueAsUser(issueKey)`, which Task 13 reuses.

- [ ] **Step 1: Add the agent, action and MCP modules to `manifest.yml`**

Add under `modules:`:

```yaml
  rovo:agent:
    - key: probe-auditor
      name: Nightround Probe Auditor
      description: Spike S6 probe agent. Answers questions about one Jira work item.
      prompt: |
        You answer questions about Jira work items for a spike test.
        When the user names an issue key, call the "Get probe issue" action with that key.
        Report the summary, the status and the determination outcome it returns, and quote the issue key.
      conversationStarters:
        - What is the determination outcome of NRPB-1?
      actions:
        - probe-get-issue
  action:
    - key: probe-get-issue
      name: Get probe issue
      function: probe-get-issue
      actionVerb: GET
      description: Returns the summary, status and Nightround determination outcome of one Jira work item, read with the caller's permissions.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: true
          description: The Jira issue key, for example NRPB-1.
  rovo:mcp:
    - key: probe-mcp
      name: Nightround Probe MCP
      tools:
        - probe-get-issue
```

Add to the `function:` list:

```yaml
    - key: probe-get-issue
      handler: index.getIssueAction
```

- [ ] **Step 2: Write `apps/forge-probe/src/actions.ts`**

```ts
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { field } from './http';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

function issueKeyOf(payload: { issueKey?: unknown }): string {
  const key = typeof payload.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
  if (!ISSUE_KEY.test(key)) throw new Error('issueKey must look like NRPB-1');
  return key;
}

/** Reads one issue and its determination with the caller's permissions. */
export async function readIssueAsUser(issueKey: string) {
  const user = api.asUser();
  const headers = { Accept: 'application/json' };
  const issue = await user.requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,status`, {
    headers,
  });
  if (!issue.ok) return { issueKey, error: `Jira returned ${issue.status}` };
  const body: unknown = await issue.json();
  const property = await user.requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/nightround-determination`,
    { headers },
  );
  const outcome = property.ok ? field(await property.json(), 'value', 'outcome') : null;
  return {
    issueKey,
    summary: field(body, 'fields', 'summary'),
    status: field(body, 'fields', 'status', 'name'),
    determinationOutcome: typeof outcome === 'string' ? outcome : 'NONE',
  };
}

export async function getIssueAction(payload: { issueKey?: unknown }) {
  const issueKey = issueKeyOf(payload);
  const result = await readIssueAsUser(issueKey);
  await kvs.set('last:action:probe-get-issue', { at: new Date().toISOString(), result });
  return result;
}
```

Add `export { getIssueAction } from './actions';` to `src/index.ts`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

If the upgrade asks for approval, the user runs it.

- [ ] **Step 3: The agent in Rovo Chat**

Run: `bash apps/forge-probe/probe.sh make-issue '{"projectKey":"NRPB","summary":"S6 agent check","outcome":"COMPLAINT"}'`. Ask the user to:
- open Rovo Chat on the site;
- pick the agent "Nightround Probe Auditor";
- ask "What is the determination outcome of <issueKey>?";
- paste the answer into chat.

Then the controller runs `bash apps/forge-probe/probe.sh last '{"key":"last:action:probe-get-issue"}'`.

Expected: the answer says COMPLAINT, and the stored record has that `issueKey` with `determinationOutcome` `"COMPLAINT"`.

- [ ] **Step 4: The MCP endpoint from Claude Code**

Ask the user to:
1. Turn on the probe's tools for external MCP: Atlassian Administration, Apps, Sites, `<demo-site>`, Connected apps, Nightround probe. Report the exact label of the setting.
2. Add the server. Its URL is `https://mcp.atlassian.com/forge/<appId>`, where `<appId>` is the UUID after `app/` in `manifest.yml`; the controller gives the exact command.

   ```bash
   claude mcp add --transport http nightround-probe https://mcp.atlassian.com/forge/<appId>
   ```

3. In a Claude Code terminal session, run `/mcp` and complete the OAuth sign-in for `nightround-probe`.
4. Ask that session: "Use the nightround-probe MCP tools to get <issueKey>, and show the raw tool result." Paste the result.

The controller runs `claude mcp list` and the `last` read from Step 3.

Expected: `nightround-probe` is connected, the tool result carries the summary and `COMPLAINT`, and the stored record has a newer `at`. Record the tool name the client showed, for example `probe-get-issue`; Task 12's `allowed-tools` needs it.

If MCP fails for the development environment, retry once in production. Deploy with `npx forge deploy -e production --non-interactive`, and have the user install with `npx forge install -e production --site <demo-site> --product jira`.

- [ ] **Step 5: Record S6**

- Probe: the agent in Rovo Chat; MCP from Claude Code; which environment.
- Evidence:
  - the agent answer, quoted, with no account details;
  - the MCP tool result;
  - the `last:action` timestamps;
  - the exact admin setting label;
  - the MCP tool name.
- Result:
  - **PASS** when both returned data.
  - **FALLBACK** when only the agent did.

Spec amendment if FALLBACK, applied in Task 14:
- In §6.3, step 5 becomes "**MCP (optional, §17 S6):** …".
- In the §14.2 MCP row's Form column, add "optional in the video (§17, S6)".

Either way, Task 14 updates §6.3 step 5 with the admin setting label that was seen.

Update the summary row.

- [ ] **Step 6: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/manifest.yml apps/forge-probe/src/actions.ts apps/forge-probe/src/index.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S6 Rovo agent, action and MCP endpoint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: S10, a Rovo skill used by the agent, and the same folder in Claude Code

**Spec row:** S10. Test: a `rovo:skill` points to a folder holding SKILL.md in the agentskills.io format, and is attached to the agent. The same folder is installed in Claude Code and calls the app's MCP endpoint. Success: the Rovo agent uses the skill; Claude Code can call the tools. Fallback: the Rovo agent keeps the instructions in its prompt, and the skill is for external agents only.

The skill ends every answer with a marker line that appears nowhere else. That marker proves the skill was used.

**Files:**
- Create: `skills/probe-triage/SKILL.md`
- Modify: `apps/forge-probe/manifest.yml`, results file section S10

**Interfaces:**
- Consumes: action `probe-get-issue` and the MCP server `nightround-probe` (Task 11).

- [ ] **Step 1: Write `skills/probe-triage/SKILL.md`**

```markdown
---
name: probe-triage
description: Spike S10 probe skill for Nightround. Use it when someone asks for a Nightround probe check of a Jira issue key. It reads the issue with the probe-get-issue tool and reports the determination outcome.
allowed-tools: probe-get-issue
---

# Probe triage

1. Call the `probe-get-issue` tool with the issue key the user gave.
2. Report the summary, the status and the determination outcome.
3. End the answer with this exact line: `Checked by probe-triage skill.`
```

Check the frontmatter against spec §14.4:
- `name` matches the folder and uses only lowercase letters, digits and `-`;
- `description` is 50–1,024 characters;
- the body is at most 500 lines;
- there are no scripts;
- `allowed-tools` contains `probe-get-issue`.

- [ ] **Step 2: Attach the skill, first from the repo-root folder**

Add under `modules:` in `manifest.yml`:

```yaml
  rovo:skill:
    - key: probe-triage
      source:
        dir: ../../skills/probe-triage
      dependencies:
        tools:
          - probe-get-issue
```

Add `skills: [probe-triage]` to the `probe-auditor` agent:

```yaml
      skills:
        - probe-triage
```

Deploy:

```bash
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

If lint or deploy rejects a `source.dir` outside the app folder, record the error. Then copy the folder to `apps/forge-probe/skills/probe-triage/`, set `dir: skills/probe-triage`, and deploy again. The skill's location becomes part of the S10 result.

- [ ] **Step 3: The Rovo agent with the skill**

Ask the user to start a new chat with "Nightround Probe Auditor" and ask: "Run a Nightround probe check on <the S6 issueKey>." They paste the answer.

Expected: the answer ends with `Checked by probe-triage skill.`

- [ ] **Step 4: The same folder in Claude Code**

Copy `skills/probe-triage/` to `.claude/skills/probe-triage/` in the worktree root. This copy is untracked; never stage it. Ask the user to:
- start `claude` in the worktree root;
- ask "Run a Nightround probe check on <issueKey>.";
- paste the answer.

Expected: the session loads the `probe-triage` skill, calls the `nightround-probe` MCP tool, and ends with the marker line. If `allowed-tools: probe-get-issue` does not match the MCP tool name Claude Code shows (Task 11 Step 4), record whether Claude Code asked for permission instead. Do not change the file yet: a skill that is valid for both Rovo and Claude Code is part of the S10 result.

- [ ] **Step 5: Record S10**

- Probe: the deploy (which `source.dir` was accepted), the Rovo answer and the Claude Code answer.
- Evidence: the marker present or absent in each answer, any lint or deploy error text, and the tool name.
- Result:
  - **PASS** when both answers carry the marker and Claude Code called the tool.
  - **PARTIAL** when only Claude Code used it.
  - **FALLBACK** when Rovo did not use the skill.

Spec amendments, applied in Task 14:
- If the repo-root folder was rejected: in §3.3, §14.4 and §14.6, the skills folder is `apps/forge/skills/`, "because `rovo:skill` reads `source.dir` only inside the app folder (§17, S10)".
- On FALLBACK or PARTIAL: §14.4's last paragraph becomes "The Rovo agent keeps these instructions in its prompt (§17, S10); the `skills/` folder serves external agents only, which call the tools through the app's MCP endpoint."
- If `allowed-tools` needed both names: §14.4's rules list adds the form that worked.

Update the summary row. Delete `.claude/skills/probe-triage/` from the worktree once recorded.

- [ ] **Step 6: Commit**

```bash
npm run format && npm run check
git add skills/probe-triage/SKILL.md apps/forge-probe/manifest.yml docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S10 Rovo skill and the same folder in Claude Code

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

If the folder moved into the app, stage `apps/forge-probe/skills/probe-triage/SKILL.md` instead of `skills/probe-triage/SKILL.md`, and `git rm` the root copy if it was committed.

---

### Task 13: S11, an Automation action in a JSM rule, and the issue-property smart value

**Spec row:** S11. Test: `automation:actionProvider` runs in an Automation rule of a JSM project, and the smart value `{{issue.properties."nightround-determination".outcome}}` can be read. Success: both work. Fallback: drop the action; the sample Automation rules use only JQL conditions and smart values.

**Files:**
- Modify: `apps/forge-probe/manifest.yml`, `apps/forge-probe/src/actions.ts`, `apps/forge-probe/src/index.ts`, results file section S11

**Interfaces:**
- Consumes: `readIssueAsUser` (Task 11).
- Produces: the automation action `probe-echo-determination`, output `{ outcome: string }`; each run is stored under `last:action:probe-echo-determination`.

- [ ] **Step 1: Add the provider and action to `manifest.yml`**

Add under `modules:`:

```yaml
  automation:actionProvider:
    - key: probe-automation
      actions:
        - probe-echo-determination
```

Add to the existing `action:` list:

```yaml
    - key: probe-echo-determination
      name: Probe echo determination
      function: probe-echo-determination
      actionVerb: GET
      description: Returns the Nightround determination outcome of one work item, read as the rule actor.
      inputs:
        issueKey:
          title: Issue key
          type: string
          required: true
          description: The work item key, usually {{issue.key}}.
      outputs:
        outcome:
          type: string
          nullable: false
      outputContext:
        entityName: probeoutcome
        outputType: OBJECT
        outputDomain: nightround
```

Add to the `function:` list:

```yaml
    - key: probe-echo-determination
      handler: index.echoDeterminationAction
```

- [ ] **Step 2: Add the handler to `apps/forge-probe/src/actions.ts`**

```ts
export async function echoDeterminationAction(payload: { issueKey?: unknown }) {
  const issueKey = issueKeyOf(payload);
  const result = await readIssueAsUser(issueKey);
  await kvs.set('last:action:probe-echo-determination', { at: new Date().toISOString(), result });
  if ('error' in result) return { errors: [{ message: String(result.error) }] };
  return { outcome: result.determinationOutcome };
}
```

Add `echoDeterminationAction` to the `./actions` export in `src/index.ts`. Deploy:

```bash
npm run build && npx tsc -p apps/forge-probe --noEmit
(cd apps/forge-probe && npx forge lint)
(cd apps/forge-probe && npx forge deploy -e development --non-interactive)
(cd apps/forge-probe && npx forge install -e development --site <demo-site> --product jira --upgrade --non-interactive)
```

Automation can take up to 20 minutes to show a new action.

- [ ] **Step 3: The user builds and runs the rule**

Run: `bash apps/forge-probe/probe.sh make-issue '{"projectKey":"NRPB","summary":"S11 automation check","outcome":"COMPLAINT"}'`. Ask the user to do the following in NRPB:
1. Project settings, Automation, Create rule.
2. Trigger: Manual trigger.
3. Action: "Probe echo determination" (under Forge/apps actions). Issue key: `{{issue.key}}`. Note the smart value name the editor offers for the action's `outcome` output.
4. Action: Log action, with the message `forge={{<that smart value>}} quoted={{issue.properties."nightround-determination".outcome}} dotted={{issue.properties.nightround-determination.outcome}}`.
5. Name it "NR probe S11", turn it on, open the S11 issue and run the rule from its Automation menu.
6. Paste the Log action line from the rule's audit log into chat.

The controller runs `bash apps/forge-probe/probe.sh last '{"key":"last:action:probe-echo-determination"}'`.

Expected:
- the action appeared in the JSM rule editor;
- the log shows `forge=COMPLAINT` and `quoted=COMPLAINT`; `dotted` is informational;
- the stored record shows the issue key.

- [ ] **Step 4: Record S11**

- Probe: the rule steps and the identity it ran as (the rule actor).
- Evidence:
  - whether the action was listed;
  - the audit log line;
  - the output smart value name;
  - the `last:action` record.
- Result:
  - **PASS** when the action ran and `quoted` read the property.
  - **PARTIAL** when only one of them worked.
  - **FALLBACK** when the action did not run in a JSM rule.

Spec amendments, applied in Task 14:
- If the action failed: in the §3.1 `automation:actionProvider` row, the role becomes "Dropped (§17, S11)". The §14.2 Integrations row's Form becomes "sample Automation rules that use only JQL conditions and smart values".
- If `quoted` failed but `dotted` worked: the spec text's smart value becomes the dotted form.
- If neither smart value worked: the §14.2 Integrations row says the rules use JQL conditions on the indexed properties only.

Update the summary row.

- [ ] **Step 5: Commit**

```bash
npm run format && npm run check
git add apps/forge-probe/manifest.yml apps/forge-probe/src/actions.ts apps/forge-probe/src/index.ts docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "chore(probe): S11 Automation action and issue-property smart value

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Remaining spec amendments, cleanup, fail-closed check, PR

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-nightround-design.md` (§17, §16, and each section a recorded amendment names), results file (summary, fail-closed section)

- [ ] **Step 1: Apply every recorded amendment**

Apply, in spec order, each "Spec amendment … applied in Task 14" that its task recorded as taken. They are listed in Tasks 2, 4, 5, 7, 9, 10, 11, 12 and 13. Apply always:
- the S1 template line in §6.3 step 1;
- the S6 admin setting label in §6.3 step 5.

Then fill §17 with one row per spike, in order S1–S11.

- [ ] **Step 2: Update §16 with facts the spikes established**

Add or correct rows. Each row cites §17:
- **Demo site:** `forge site provision` gives one Enterprise demo site with Jira, JSM, Confluence and Rovo per developer, for 90 days.
- **Forge CLI:** 15.x needs Node `^22.23.4 || ^24.22.1 || >=26.12.1`. 15.1.0 offers authenticated (HMAC) web triggers. The §13 decision against a web-trigger REST API stands, because dynamic triggers still lose Runs on Atlassian and the contract, MCP and Automation cover the need.
- **Forge LLM:** Preview; `list()` returns lowercase `active` and `deprecated`; the model S7 chose; the latency S7 measured.
- **Validator by REST:** the rule shape that worked or failed (S2).
- **Expression:** the gate expression and its expensive-operation count (S3).
- **`jira:entityProperty`:** the index delay and the `IS EMPTY` behaviour (S4).
- **`rovo:skill`:** whether `source.dir` may point outside the app (S10).
- **Automation:** the output smart value name (S11).

- [ ] **Step 3: Check the spec**

Run: `grep -n "§17" docs/superpowers/specs/2026-11-18-nightround-design.md`
Expected: §10's pointer, §13's two rows, §17, and every amendment line that cites it.

Read §6.3 and §14.4 end to end, to confirm each amended sentence still reads correctly in context.

- [ ] **Step 4: Fail-closed check, then clean the site (with the user)**

1. Run `make-issue` with `{"projectKey":"NRPB","summary":"Fail-closed check","outcome":"NOT_COMPLAINT"}`. That issue has a valid determination.
2. The user runs `s5-cleanup` from the admin page to delete the probe Assets schema.
3. List the web trigger URLs with `(cd apps/forge-probe && npx forge webtrigger list -e development --site <demo-site> --product jira)`. Delete the probe URL with `npx forge webtrigger delete -i <id> -e development`, then delete `apps/forge-probe/.probe-url`.
4. Ask the user to run `npx forge uninstall -e development --site <demo-site> --product jira` (and `-e production` if Task 11 used it).
5. The user tries Resolve on the fail-closed issue in the JSM agent view, and reports whether it was blocked and what message showed.
6. The user removes the MCP server with `claude mcp remove nightround-probe`. If they like, they move NRPA, NRPB and NRPC to the trash; the trash can be restored.

Record the result in the results file's fail-closed section.
- Evidence: blocked or allowed, and the message.
- Consequence for the product: if blocked, Plan 3's admin guide and the wizard's "Remove" path must take the validator off before uninstalling. Add one sentence to spec §9: "Uninstalling the app leaves the validator failing closed: Resolve is blocked until an admin removes it (§17)."

If the gate was attached only to projects that are now deleted, record "not observed".

- [ ] **Step 5: Final check and commit**

```bash
npm run format && npm run check
git add docs/superpowers/specs/2026-11-18-nightround-design.md docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md
git commit -m "docs(spec): record spikes S1-S11 and the fallbacks they took

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git status --short
```

Expected: `npm run check` passes. `git status --short` lists nothing tracked as modified, and no private folder. An untracked `.claude/` may show up from the worktree itself; leave it.

- [ ] **Step 6: Hand-over note and PR (only on the user's word)**

Write a short hand-over note in the shared notes folder. It covers the branch, the results file path, the two 24 Nov decisions, and the open follow-ups:
- the Corvane name check;
- Plan 3 deleting `apps/forge-probe` and `skills/probe-triage`;
- every PARTIAL or FALLBACK.

Ask the user whether to push and open the PR. On yes:

```bash
git push -u origin plan-2-spikes
gh pr create --repo duongnq2798/nightround --base main --head plan-2-spikes --title "Plan 2: Week-1 spikes S1-S11 and the decisions they led to" --body-file "$SCRATCH/pr-body.md"
```

`$SCRATCH/pr-body.md` holds:
- a summary paragraph;
- the §17 table;
- the two 24 Nov decisions;
- a "Test plan" list: `npm run check`, plus each spike's evidence location in the results file;
- the follow-ups;
- the last line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

Never merge.
