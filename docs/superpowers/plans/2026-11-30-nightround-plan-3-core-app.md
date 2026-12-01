# Nightround Plan 3: the core Forge app

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `apps/forge`, the Nightround Forge app, so that on the dev site it triages every new or changed ticket with the LLM, shows the "Complaint determination" panel, records determinations on a fast path and a reviewer path, blocks Resolve without a determination, reopens a ticket the gate could not stop, and measures the live LLM path on the eval sets.

**Architecture:** Plain TypeScript in `apps/forge/src/domain` (pure, unit-tested) and `apps/forge/src/services` (the app's behaviour, tested against in-memory fakes of the ports in `src/ports.ts`). Thin Forge adapters in `src/infra` implement those ports with `@forge/api`, `@forge/sql`, `@forge/kvs`, `@forge/llm` and `@forge/events`; `src/handlers` wires them to triggers, a queue consumer and two Custom UI resolvers. The panel and the admin page are two small Vite builds of React + Atlaskit under `static/app`. Live steps run through `apps/forge/scripts/proof.sh`, which masks site identifiers and appends to this plan's evidence folder.

**Tech Stack:** Forge CLI `@forge/cli` 15.1.0 on Node 24.22.2, runtime `nodejs24.x`; `@forge/api` 8.5.0, `@forge/events` 3.0.10, `@forge/kvs` 2.1.2, `@forge/llm` 1.0.10, `@forge/resolver` 2.0.2, `@forge/sql` 4.0.10, `@forge/bridge` 7.3.0; React 19.3 with Atlaskit; Vite 8.3.8 with `@vitejs/plugin-react` 6.3.0; zod 4; Vitest 5, Biome 2, TypeScript 7; the Plan 1 packages `@nightround/udi`, `@nightround/contract`, `@nightround/screening`. New dependencies are pinned to exact versions published at least two weeks before 30 Nov 2026 (checked against the npm registry on 30 Nov).

**Spec:** `docs/superpowers/specs/2026-11-18-nightround-design.md`: §3 (architecture, identities), §4 (data model), §5.1 (pipeline and cache), §5.3 (model and cost), §6.1 (panel), §6.3 step 4 (gate), §9 (errors), §14.5 (contract), §15–§17. Read with `docs/superpowers/plans/2026-11-18-nightround-plan-1-handoff.md` ("Moved to Plan 3", both sections) and `docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md`.

## Global Constraints

- Scope (spec §14.7): triage triggers and consumer, issue panel, determination flow, Resolve gate, safety net. Night round, Realtime, Lots, `complaint_index`, CSV, the setup wizard, demo data, Assets and `DeviceRegistry`, Rovo, MCP, skills and Automation are Plans 4 and 5. Do not build them.
- Everything committed is English only. Talk with the user in Vietnamese.
- Never read or stage `reports/`, `research_notes/`, `external_research/` or `prompts/`. Stage files by explicit path only (`git add <path>`); never `git add -A`, `git add .` or `git commit -a`.
- Never open `eval/blind/cases.json`, `eval/blind/scenarios.md`, or the build-time copy `apps/forge/src/eval/data/blind.json`. Never tune rules or prompts on the blind set. The blind measurement reports aggregates only; the code that builds the report drops per-case rows for `blind` and a test pins it.
- `RULES_VERSION` is pinned by a source-hash test (`packages/screening/test/rules-version.test.ts`). Any change to `lexicon.ts`, `match.ts`, `rules.ts` or `llm.ts` bumps it.
- LLM (spec §5.3): Forge LLM only; the newest ACTIVE Haiku from `list()`, else `claude-sonnet-4-6`; no `temperature`; output budget 1,500 tokens; `maxLlmChars` 6,000. The LLM is called only in async consumers, never in a UI resolver. Kill switch: the Forge variable `NIGHTROUND_LLM_ENABLED` (`false`, `0`, `off` or `no` turns it off).
- Cost (spec §5.3): default cap 300 LLM calls a day per installation, shared by live triage and (in Plan 4) Night round. At the cap, triage is rules only and the panel shows "Rules only".
- Identities (spec §3.2): a determination (SQL row and issue property) is written `asUser`; triage, the safety net and workflow changes run `asApp`. The panel resolver may read the issue `asApp` to compute the content hash (ruling R7) but returns no comment text.
- Patient data (spec §4.5): store only keys, dates and quotes of at most 300 characters. No names: evidence carries no comment author (ruling R8). Logs carry issue keys, counts and reasons, never ticket text.
- No egress and no web trigger (spec §13). Every call goes to Atlassian product APIs or Forge services.
- Proof (user rule): every live step leaves masked output under `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/`, through `apps/forge/scripts/proof.sh` for commands or `apps/forge/scripts/save-proof.sh` for text read from a browser or a REST reply. Never commit a site hostname, cloud ID, account ID, email address or web trigger URL; the results and handoff files write the site as `<demo-site>`.
- The controller never types credentials or tokens. The user runs `forge login` (if `forge whoami` fails) and `forge register`, and gives a yes in chat before the first `forge install`, before creating the test project, and before any step that creates an account or accepts a consent.
- The `forge` on this machine's PATH is Foundry's Solidity tool. Run Atlassian's CLI through `proof.sh` (`bash apps/forge/scripts/proof.sh <name> forge <args>`) with `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node`, because `@forge/cli` 15 needs Node `^24.22.1`. The workspace build and tests run on the default Node 24.12.0.
- After any dependency change, check the lockfile the way CI installs it: `/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node /c/Users/eric/AppData/Roaming/nvm/v24.22.2/node_modules/npm/bin/npm-cli.js ci --dry-run` must succeed (npm 11.19.1; Windows npm once dropped `@emnapi/*` entries and broke CI).
- `npm run check` stays green on every commit. Run `npm run format` before it.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- The repo stays private. Pushing to `plan-3-core-app` and opening the PR are part of this plan; merging waits for the user's word.
- Test project key `NRT` ("Nightround Plan 3 test"). Never use `CORV`; the Corvane name check is still open. Leave `NRPA`, `NRPB` and `NRPC` alone: they still carry the uninstalled probe's validator.
- Commands are written for Git Bash from the worktree root `E:\1Hackathon2026\atlassian-hackathon\.claude\worktrees\plan-3-core-app`. `<demo-site>` in a command means the site hostname, which is in the Plan 2 ledger notes outside the repo; it never goes into a committed file.
- UI design (the user's rules, 30 Nov): read the project first (README, spec §1, §3, §6.1, §6.3). Invoke each design skill with the Skill tool right before the step it covers, not up front: `premium-product-ui` (main standard for both surfaces; its Vietnamese typesetting part does not apply), `design:ux-copy`, `design:accessibility-review` (WCAG 2.1 AA before a surface is called done), `design-motion-principles` (only the triage card update), `dataviz` (only the admin page's usage meter and figures), and `design:design-critique` (once, on live screenshots, in Task 14). The design should be bold and distinctive, and inside Jira that comes from the night-round metaphor, honest states, copy and real data, not from a custom palette, custom fonts or a theme: use Atlaskit components and ADS tokens, and keep both Jira themes (light and dark) correct. Every number shown or reported is real; performance is measured on the live site; a budget or threshold is never loosened to pass.
- Never install an extra skill or an unfamiliar package without reading it first and asking the user. Task 9's UI packages are listed to the user for a yes before the install.
- The decision-support sentence stays word for word as the README has it: "Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator." A test pins it (Task 9).

## Review Focus

1. **The content hash must be computed from the same view of the ticket everywhere.** If the panel hashed the comments the agent can see while the consumer hashed what the app sees, a comment with restricted visibility would leave the triage "stale" forever and hide the fast path. Task 7 pins that the panel reads the issue as the app.
2. **Triage jobs can finish out of order.** A job for older content can overwrite a newer triage. The stored `contentHash` then differs from the current content, so the panel must hide the fast path and queue exactly one re-triage, not one per refresh. Task 7 pins both.
3. **A determination property that Nightround did not write.** Anyone with Edit Issue can PUT a well-formed `nightround-determination`, which passes the Jira-expression gate. The safety net must reopen a resolved ticket whose property has no matching SQL record, or a record that belongs to another issue. Tasks 5 and 6 pin both cases.
4. **The safety-net comment must never reach the customer.** If Jira creates the comment as public (`jsdPublic: true`), the app deletes it at once and records that it did. Task 6 pins it.
5. **Oversized content must not break the property write.** More than five UDIs, a lot or serial over 40 characters, more than three evidence items or more than 100 comments must still give a property that passes the strict schema. Tasks 4 and 8 pin the caps and the comment pagination.

## Decisions made while writing this plan (rulings)

- R1: The UI is Custom UI with Atlaskit, as spec §3 says. Each surface is its own Vite build and its own resource (`panel`, `admin`), so the manifest needs no multi-entry resource syntax — cost if wrong: one extra build command.
- R2: Plan 3 ships a small admin page: protected projects, reviewers, daily LLM cap, attach / remove / check the gate, and a development-only measurement card. Triage needs protected projects, the reviewer path needs the reviewer list, and Resolve cannot be blocked until the gate is attached. Plan 4's wizard reuses these services — cost if wrong: Plan 4 restyles one page.
- R3: The panel polls every 5 seconds while a triage job is pending, for at most 3 minutes. Realtime is Plan 4; polling is spec §9's own fallback — cost if wrong: a few extra resolver calls.
- R4: `nightround-determination.hash` covers the full SQL record (`DeterminationRecordSchema`), not the property. The panel and the safety net compare the property with the record; a property with no matching record counts as missing — cost if wrong: external tools need the record (Plan 5 actions return it) to recompute the hash.
- R5: `nightround-triage` gains two optional fields, `contentHash` and `rationale`. Spec §14.5: an optional field keeps `schemaVersion: 1`. `contentHash` makes "stale" exact; `rationale` shows the LLM's reason to the reviewer — cost if wrong: two more fields in the public schema.
- R6: The SQL table spec §4.2 calls `usage` is `llm_usage`, because `USAGE` is a reserved word in MySQL. Plan 3 creates `determination`, `triage_cache` and `llm_usage`; `complaint_index`, `scan`, `finding` and the device tables are Plan 4 — cost if wrong: a rename in the spec.
- R7: The panel resolver reads the issue as the app to compute the content hash, the same view the consumer hashes (Review Focus 1). It returns properties and the hash result, never comment text — cost if wrong: none for data exposure; the user can already read both properties.
- R8: Evidence stores no comment author (spec §4.5 forbids names); it keeps the source and the time — cost if wrong: the panel shows "Comment 10023, 30 Nov" instead of a name.
- R9: The live LLM path is measured by a development-only queue consumer that bundles a build-time copy of the eval sets (`scripts/copy-eval.mjs`, gitignored output) and is started from the admin page. No web trigger. The blind report has aggregates only — cost if wrong: about 90 LLM calls per full run.
- R10: `RULES_VERSION` becomes `1.1.0`. The parser in `llm.ts` changes, and the app is the first thing that persists triage results under a rules version — cost if wrong: none.
- R11: The test project `NRT` is a company-managed JSM project from the same template the wizard will use (`com.atlassian.servicedesk:simplified-external-service-desk`), created in the Jira UI on the user's yes — cost if wrong: one more project on the dev site.
- R12: The fast path is refused when any determination already exists; revising needs a reviewer. A fast-path record has outcome `NOT_COMPLAINT`, no categories and all three adverse-event facts `NO` — cost if wrong: an agent cannot revise their own fast-path decision.
- R13: The safety net reopens through a transition into an `indeterminate` status, else a `new` one, and always adds an internal comment. A comment that comes back public is deleted at once — cost if wrong: a leaked comment lives for one API round trip.
- R14: The Automation fast-typing check (Plan 2 S11) and the `read:cmdb-config:jira` scope stay with the plans that own those modules (Plan 5 and Plan 4) — cost if wrong: none for Plan 3.

---

## File Structure

```
packages/screening/src/triage.ts        LLM_MAX_OUTPUT_TOKENS = 1500 (Task 1)
packages/screening/src/llm.ts           repairJsonTail: a stray `,"` before the closing brace (Task 1)
packages/screening/src/eval.ts          EvalRow.fallbackReason, countFallbacks (Task 1)
packages/screening/src/version.ts       RULES_VERSION 1.1.0 (Task 1)
packages/contract/src/schemas.ts        triage contentHash/rationale; DeterminationRecordSchema (Task 2)
packages/contract/src/hash.ts           determinationHash (Task 2)
packages/contract/README.md             what `hash` covers (Task 2)
apps/forge-probe/                       deleted (Task 3)
apps/forge/
  package.json, tsconfig.json, README.md, manifest.yml
  scripts/proof.sh, save-proof.sh, mask.sh, mask.sed     proof workflow (Task 3)
  scripts/copy-eval.mjs                 copies the eval sets for the measurement consumer (Task 8)
  scripts/bundle-size.mjs               raw and gzip size of a UI build, for the budget (Task 9)
  src/api-types.ts                      types shared by services and the UI (Task 4)
  src/domain/model.ts                   newest active Haiku, by version (Task 3)
  src/domain/adf.ts, content.ts         ADF to text, issue segments, content hash (Task 4)
  src/domain/identifiers.ts             ParsedUdi[] to the contract's udis/lots (Task 4)
  src/domain/triage-property.ts         strict property writer (Task 4)
  src/domain/cache.ts, budget.ts        cache rule per fallbackReason; daily cap and kill switch (Task 4)
  src/domain/settings.ts                settings and setup schemas (Task 4)
  src/domain/pages.ts                   pagination helper (Task 4)
  src/domain/determination.ts           record, property, mirror check, fast path, authorization (Task 5)
  src/domain/determination-row.ts       SQL row mapping (Task 5)
  src/domain/day-zero.ts                earlier day-0 suggestion (Task 5)
  src/domain/safety-net.ts              changelog reading, reopen transition, comment text (Task 5)
  src/domain/gate.ts                    workflow payloads and gate status (Task 5)
  src/domain/eval-summary.ts            measurement report, blind aggregates only (Task 5)
  src/ports.ts                          interfaces the services depend on (Task 6)
  src/services/errors.ts                UserError, respond() (Task 6)
  src/services/triage-job.ts            the triage consumer's logic (Task 6)
  src/services/events.ts                created/commented/updated triggers and the safety net (Task 6)
  src/services/panel.ts                 panel state, re-run, submit determination (Task 7)
  src/services/admin.ts                 settings, gate attach/remove/status/check (Task 7)
  src/services/eval-run.ts              live LLM measurement (Task 7)
  src/infra/*.ts                        Forge adapters for the ports (Task 8)
  src/handlers/*.ts, src/index.ts       Forge entry points (Task 8)
  src/eval-entry.ts, src/eval/cases.ts  measurement consumer entry (Task 8)
  static/app/vite.config.ts, tsconfig.json, public/icon.svg (Task 9)
  static/app/panel/index.html, src/panel/*, src/shared/* (Task 9)
  static/app/admin/index.html, src/admin/* including UsageMeter.tsx (Task 10)
  test/fakes.ts, test/domain/*.test.ts, test/services/*.test.ts, test/ui/*.test.ts
docs/superpowers/plans/2026-11-30-nightround-plan-3-core-app.md   this plan
docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/      masked proof (Tasks 3, 8–14)
docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md     results, rulings, moved to Plan 4 (Task 13)
README.md, docs/superpowers/specs/2026-11-18-nightround-design.md  updated in Task 13
package.json, package-lock.json, vitest.config.ts, .gitignore      workspace wiring (Tasks 3, 8, 9)
```

---

### Task 1: Screening: output budget, stray-comma replies, fallback counts

**Files:**
- Modify: `packages/screening/src/triage.ts`, `packages/screening/src/llm.ts`, `packages/screening/src/eval.ts`, `packages/screening/src/index.ts`, `packages/screening/src/version.ts`
- Test: `packages/screening/test/triage.test.ts`, `packages/screening/test/eval.test.ts`, `packages/screening/test/rules-version.test.ts`

**Interfaces:**
- Produces: `LLM_MAX_OUTPUT_TOKENS = 1500`; `repairJsonTail(json: string): string`; `EvalRow.fallbackReason: FallbackReason | null`; `countFallbacks(rows: EvalRow[]): Record<string, number>` (a hybrid row counts under `none`); `RULES_VERSION = '1.1.0'`.

- [ ] **Step 1: Write the failing tests.** In `packages/screening/test/triage.test.ts`, add `LLM_MAX_OUTPUT_TOKENS` to the import list from `@nightround/screening`, then append:

```ts
describe('LLM request budget', () => {
  it('asks for 1,500 output tokens, because Haiku 5.5 counts reasoning as output (S7)', async () => {
    const llm = new FakeLlm([
      reply({ evidence: [{ quote: 'The cartridge leaked twice', source: 'description' }] }),
    ]);
    await triage(leak, { llm });
    expect(LLM_MAX_OUTPUT_TOKENS).toBe(1500);
    expect(llm.requests[0]?.maxOutputTokens).toBe(1500);
  });
});

describe('parseLlmAssessment and a damaged JSON tail', () => {
  const head =
    '{"assessment":"unlikely","categories":[],"evidence":[],"ae":{"death":"no","serious_injury":"no","malfunction":"no"},"rationale":"No device deficiency is alleged.';
  it('accepts a stray `,"` before the closing brace (S7 run2: D16, D17, E25)', () => {
    expect(parseLlmAssessment(`${head}","}`)).toMatchObject({
      assessment: 'unlikely',
      rationale: 'No device deficiency is alleged.',
    });
  });
  it('accepts a trailing comma before the closing brace', () => {
    expect(parseLlmAssessment(`${head}",}`)?.assessment).toBe('unlikely');
  });
  it('still rejects a reply that was cut off', () => {
    expect(parseLlmAssessment('{"assessment":"likely","categories":["perf')).toBeNull();
  });
  it('leaves valid JSON that ends in a comma inside a string alone', () => {
    const raw = reply({ rationale: 'Leak, then alarm,' });
    expect(parseLlmAssessment(raw)?.rationale).toBe('Leak, then alarm,');
  });
});
```

In `packages/screening/test/eval.test.ts`, change the import to `import { computeMetrics, countFallbacks, type EvalRow, runEval } from '@nightround/screening';`, add `fallbackReason: null,` to the object the `row` helper returns (after `mode: 'rules-only',`), and append:

```ts
describe('countFallbacks', () => {
  it('counts rows per fallback reason and hybrid rows as none', () => {
    expect(
      countFallbacks([
        row('a', 'complaint', true),
        { ...row('b', 'complaint', true), fallbackReason: 'llm-error' },
        { ...row('c', 'not_complaint', false), fallbackReason: 'llm-error' },
      ]),
    ).toEqual({ none: 1, 'llm-error': 2 });
  });
});

describe('runEval rows', () => {
  it('carry the fallback reason of each triage', async () => {
    const { rows } = await runEval([
      {
        id: 'x',
        label: 'complaint',
        harm: false,
        scenario: 's',
        segments: [{ source: 'description', text: 'It leaked.' }],
      },
    ]);
    expect(rows[0]?.fallbackReason).toBe('no-llm');
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run packages/screening/test/triage.test.ts packages/screening/test/eval.test.ts`
Expected: FAIL. `LLM_MAX_OUTPUT_TOKENS` and `countFallbacks` are not exported, and the stray-comma test returns `null`.

- [ ] **Step 3: Implement.** In `packages/screening/src/triage.ts`, after `const DEFAULT_MAX_LLM_CHARS = 6000;` add:

```ts
/**
 * Output budget per LLM call. Haiku 5.5 counts reasoning tokens as output: a budget of 600 cut off
 * 42 of 93 replies before the JSON ended, 1,500 cut off none (Plan 2, S7).
 */
export const LLM_MAX_OUTPUT_TOKENS = 1500;
```

and replace `maxOutputTokens: 600,` with `maxOutputTokens: LLM_MAX_OUTPUT_TOKENS,`.

In `packages/screening/src/llm.ts`, add above `parseLlmAssessment`:

```ts
/**
 * Repairs the one damaged tail seen in S7: a stray `,"` (or a bare `,`) before the closing brace,
 * as in `"rationale":"...alleged.","}`. Called only after JSON.parse has failed.
 */
export function repairJsonTail(json: string): string {
  return json.replace(/,\s*"?\s*}\s*$/, '}');
}
```

and replace the parse block in `parseLlmAssessment`:

```ts
  const slice = raw.slice(start, end + 1);
  let json: unknown;
  try {
    json = JSON.parse(slice);
  } catch {
    try {
      json = JSON.parse(repairJsonTail(slice));
    } catch {
      return null;
    }
  }
```

In `packages/screening/src/eval.ts`, add `import type { FallbackReason } from './merge.js';`, add the field to `EvalRow` after `mode`:

```ts
  /** Why the result is rules only; null for a hybrid result. */
  fallbackReason: FallbackReason | null;
```

set it in `runEval` (`fallbackReason: result.fallbackReason,` after `mode: result.mode,`), and append:

```ts
/** Rows per fallback reason. A hybrid row (fallbackReason null) counts under 'none'. */
export function countFallbacks(rows: EvalRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const reason = row.fallbackReason ?? 'none';
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return counts;
}
```

In `packages/screening/src/index.ts`, export the new names: `countFallbacks` next to `computeMetrics`, `repairJsonTail` next to `parseLlmAssessment`, and `LLM_MAX_OUTPUT_TOKENS` next to `triage`.

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run packages/screening`
Expected: the new tests PASS. `rules-version.test.ts` FAILS, because `llm.ts` changed.

- [ ] **Step 5: Bump the rules version.** In `packages/screening/src/version.ts` set `export const RULES_VERSION = '1.1.0';`. In `packages/screening/test/rules-version.test.ts` set `version: '1.1.0'` and replace the `sources` digest with the one the failing run printed under "Received". Search the package for the old budget: `grep -rn "600" packages/screening/README.md packages/screening/src` and change any statement of a 600-token budget to 1,500.

Run: `npx vitest run packages/screening`
Expected: PASS.

- [ ] **Step 6: Full check and commit**

Run: `npm run format && npm run check`
Expected: lint clean, every test passes, `eval:dev` and `eval:dev2` gates pass (rules only, unchanged numbers).

```bash
git add packages/screening/src/triage.ts packages/screening/src/llm.ts packages/screening/src/eval.ts packages/screening/src/index.ts packages/screening/src/version.ts packages/screening/test/triage.test.ts packages/screening/test/eval.test.ts packages/screening/test/rules-version.test.ts
git commit -m "fix(screening): 1,500-token LLM budget, tolerate a stray comma, count fallbacks

Haiku 5.5 counts reasoning tokens as output, so 600 cut replies off (S7).
Some replies end with a stray ',\"' before the closing brace. RULES_VERSION
becomes 1.1.0 because llm.ts changed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Add `packages/screening/README.md` to `git add` only if Step 5 changed it.)

---

### Task 2: Contract: triage fields, the determination record and what `hash` covers

**Files:**
- Modify: `packages/contract/src/schemas.ts`, `packages/contract/src/hash.ts`, `packages/contract/README.md`, `packages/contract/schema/nightround-triage.schema.json` (regenerated)
- Test: `packages/contract/test/record.test.ts` (new)

**Interfaces:**
- Produces:
  - `TriagePropertySchema` with optional `rationale: string (≤400) | null` and optional `contentHash: string` (64 lowercase hex).
  - `DeterminationRecordSchema` (strict) and `type DeterminationRecord = { id; issueKey; outcome; allegationQuote: string | null; categories; ae; dayZero; dayZeroSource; rationale: string | null; reportabilityFlag: boolean; path: 'fast' | 'reviewer'; triageMode: 'hybrid' | 'rules-only'; decidedBy; decidedAt; supersedesId: string | null }`.
  - `determinationHash(record: DeterminationRecord): string` from `@nightround/contract/hash`.
  - `type UdiRef = z.infer<typeof UdiRefSchema>` (the app maps parsed UDIs to it).

- [ ] **Step 1: Write the failing test** `packages/contract/test/record.test.ts`:

```ts
import { DeterminationRecordSchema, TriagePropertySchema } from '@nightround/contract';
import { determinationHash, hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';

const record = {
  id: 'rec-1',
  issueKey: 'NRT-12',
  outcome: 'COMPLAINT',
  allegationQuote: 'the cartridge leaked',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  dayZero: '2026-11-14',
  dayZeroSource: 'Ticket created',
  rationale: null,
  reportabilityFlag: true,
  path: 'reviewer',
  triageMode: 'hybrid',
  decidedBy: '712020:reviewer',
  decidedAt: '2026-11-30T10:00:00.000Z',
  supersedesId: null,
} as const;

describe('DeterminationRecordSchema', () => {
  it('accepts a full record', () => {
    expect(DeterminationRecordSchema.safeParse(record).success).toBe(true);
  });
  it('rejects an unknown key', () => {
    expect(DeterminationRecordSchema.safeParse({ ...record, note: 'x' }).success).toBe(false);
  });
  it('rejects a record without supersedesId', () => {
    const { supersedesId: _unused, ...rest } = record;
    expect(DeterminationRecordSchema.safeParse(rest).success).toBe(false);
  });
});

describe('determinationHash', () => {
  it('is the hash of the canonical record, whatever the key order', () => {
    const reordered = Object.fromEntries(Object.entries(record).reverse());
    expect(determinationHash(record)).toBe(hashRecord(record));
    expect(determinationHash(reordered as typeof record)).toBe(determinationHash(record));
  });
  it('changes when any field changes', () => {
    expect(determinationHash({ ...record, outcome: 'NOT_COMPLAINT' })).not.toBe(
      determinationHash(record),
    );
    expect(determinationHash({ ...record, dayZero: '2026-11-13' })).not.toBe(
      determinationHash(record),
    );
  });
  it('throws on a record that is not valid', () => {
    expect(() => determinationHash({ ...record, outcome: 'MAYBE' } as never)).toThrow();
  });
});

describe('TriagePropertySchema optional fields', () => {
  const triage = {
    schemaVersion: 1,
    verdict: 'unlikely',
    score: 0,
    harmSignal: false,
    howTo: true,
    categories: [],
    evidence: [],
    ae: null,
    udis: [],
    lots: [],
    rulesVersion: '1.1.0',
    model: 'claude-haiku-5-5',
    mode: 'hybrid',
    at: '2026-11-30T10:00:00.000Z',
  };
  it('still accepts a property without them', () => {
    expect(TriagePropertySchema.safeParse(triage).success).toBe(true);
  });
  it('accepts a content hash and a rationale', () => {
    const value = { ...triage, contentHash: 'a'.repeat(64), rationale: 'A how-to question.' };
    expect(TriagePropertySchema.safeParse(value).success).toBe(true);
  });
  it('rejects a content hash that is not 64 lowercase hex characters', () => {
    expect(TriagePropertySchema.safeParse({ ...triage, contentHash: 'ABC' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run packages/contract/test/record.test.ts`
Expected: FAIL: `DeterminationRecordSchema` and `determinationHash` do not exist, and `contentHash` is stripped rather than checked.

- [ ] **Step 3: Implement.** In `packages/contract/src/schemas.ts`, inside `TriagePropertySchema`'s object, after `mode: z.enum(['hybrid', 'rules-only']),` add:

```ts
    rationale: z.string().max(400).nullable().optional(),
    contentHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
```

After `DeterminationInputSchema` add:

```ts
/**
 * The determination record Nightround stores in Forge SQL, append-only (spec §4.2). It is the source
 * of truth: `nightround-determination` mirrors it, and the property's `hash` is
 * `determinationHash(record)`.
 */
export const DeterminationRecordSchema = z.strictObject({
  id: z.string().min(1).max(64),
  issueKey: z.string().regex(/^[A-Z][A-Z0-9_]+-\d+$/),
  outcome: z.enum(OUTCOMES),
  allegationQuote: z.string().max(300).nullable(),
  categories: z.array(CategorySchema).max(7),
  ae: AeFactsSchema,
  dayZero: z.iso.date(),
  dayZeroSource: z.string().max(300),
  rationale: z.string().max(2000).nullable(),
  reportabilityFlag: z.boolean(),
  path: z.enum(['fast', 'reviewer']),
  triageMode: z.enum(['hybrid', 'rules-only']),
  decidedBy: z.string().min(1).max(128),
  decidedAt: z.iso.datetime(),
  supersedesId: z.string().min(1).max(64).nullable(),
});
```

and next to the other type exports:

```ts
export type DeterminationRecord = z.infer<typeof DeterminationRecordSchema>;
export type UdiRef = z.infer<typeof UdiRefSchema>;
```

In `packages/contract/src/hash.ts`, add at the top `import { type DeterminationRecord, DeterminationRecordSchema } from './schemas.js';` and at the end:

```ts
/**
 * The value of `nightround-determination.hash`: sha256 of the canonical JSON of the full record
 * (spec §14.5). Throws when the record does not pass DeterminationRecordSchema.
 */
export function determinationHash(record: DeterminationRecord): string {
  return hashRecord(DeterminationRecordSchema.parse(record));
}
```

- [ ] **Step 4: Regenerate the published schema and run the tests**

Run: `UPDATE_SCHEMAS=1 npx vitest run packages/contract/test/json-schema.test.ts && npx vitest run packages/contract`
Expected: PASS. `git diff --stat packages/contract/schema` shows only `nightround-triage.schema.json` changed, gaining `rationale` and `contentHash` outside `required`.

- [ ] **Step 5: Document what `hash` covers.** In `packages/contract/README.md`, after the property table, add:

```markdown
## What `hash` covers

`nightround-determination.hash` is `determinationHash(record)` from `@nightround/contract/hash`: the sha256 of the canonical JSON (sorted keys, `undefined` dropped) of the full determination record Nightround stores in Forge SQL. The record is every field of `DeterminationRecordSchema`; the hash itself is not part of it.

The record, not the property, is the source of truth. Nightround compares the property's `recordId`, `outcome`, `path`, `decidedBy`, `decidedAt` and `hash` with the stored record. A property that was edited by hand, copied from another issue, or written by something other than Nightround has no matching record: the panel shows "Determination record mismatch", and the safety net reopens the request if it was resolved. An external tool that wants to check a property gets the record from Nightround's actions and recomputes the hash with `determinationHash`.

`nightround-triage` may also carry `contentHash` (the sha256 of the ticket text the triage read, so a reader can tell whether the triage is current) and `rationale` (the LLM's reason, at most 400 characters). Both are optional, so `schemaVersion` stays 1.
```

- [ ] **Step 6: Full check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add packages/contract/src/schemas.ts packages/contract/src/hash.ts packages/contract/README.md packages/contract/schema/nightround-triage.schema.json packages/contract/test/record.test.ts
git commit -m "feat(contract): determination record schema and what hash covers

The hash covers the full SQL record; the issue property mirrors it. The triage
property gains optional contentHash and rationale (schemaVersion stays 1).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The `apps/forge` workspace, the proof scripts and the model choice

**Files:**
- Create: `apps/forge/package.json`, `apps/forge/tsconfig.json`, `apps/forge/README.md`, `apps/forge/manifest.yml`, `apps/forge/scripts/proof.sh`, `apps/forge/scripts/save-proof.sh`, `apps/forge/src/domain/model.ts`, `apps/forge/test/domain/model.test.ts`
- Move: `apps/forge-probe/mask.sh` → `apps/forge/scripts/mask.sh`, `apps/forge-probe/mask.sed` → `apps/forge/scripts/mask.sed`
- Delete: `apps/forge-probe/` (everything else)
- Modify: `package.json` (build script), `package-lock.json`, `vitest.config.ts`, `.gitignore`
- Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t3-register.txt`

**Interfaces:**
- Produces: `chooseModel(models: { model: string; status: string }[]): string`, `haikuVersion(name): [number, number, number] | null`, `FALLBACK_MODEL = 'claude-sonnet-4-6'`; `bash apps/forge/scripts/proof.sh <name> <command…>`; `bash apps/forge/scripts/save-proof.sh <name> "<what>" < file`.

- [ ] **Step 1: Commit this plan** (if it is not committed yet) and confirm the branch.

Run: `git branch --show-current && git log --oneline -1`
Expected: `plan-3-core-app`, and the plan commit on top of `07faf26`.

- [ ] **Step 2: Move the masking scripts, then delete the probe**

```bash
mkdir -p apps/forge/scripts
git mv apps/forge-probe/mask.sh apps/forge/scripts/mask.sh
git mv apps/forge-probe/mask.sed apps/forge/scripts/mask.sed
git rm -r -q apps/forge-probe
rm -rf apps/forge-probe
```

In `apps/forge/scripts/mask.sh` change the usage comment to `# Usage: bash apps/forge/scripts/mask.sh < raw.log >> proof.txt`. In `.gitignore`, delete the two lines about `apps/forge-probe/.probe-url`.

- [ ] **Step 3: Write `apps/forge/scripts/proof.sh`**

```bash
#!/usr/bin/env bash
# Runs one command, prints its output, and appends it, masked, to a proof file.
# Usage: bash apps/forge/scripts/proof.sh <name> <command> [args...]
# The word "forge" as the command runs the workspace's Atlassian CLI on $FORGE_NODE (default: node),
# from apps/forge. Proof lands in $PROOF_DIR (default: the Plan 3 evidence folder)/<name>.txt.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$(cd "$here/.." && pwd)"
root="$(cd "$app/../.." && pwd)"
dir="${PROOF_DIR:-$root/docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence}"
name="${1:?usage: proof.sh <name> <command> [args...]}"
shift
shown="$*"
if [ "${1:-}" = forge ]; then
  shift
  set -- "${FORGE_NODE:-node}" "$root/node_modules/@forge/cli/out/bin/cli.js" "$@"
fi
mkdir -p "$dir"
out="$(mktemp)"
(cd "$app" && "$@") >"$out" 2>&1 </dev/null
code=$?
{
  printf '=== %s | exit %s\n$ %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$code" "$shown"
  cat "$out"
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
rm -f "$out"
exit "$code"
```

and `apps/forge/scripts/save-proof.sh`:

```bash
#!/usr/bin/env bash
# Appends stdin, masked, to a proof file: for text read from a browser page or a REST reply.
# Usage: bash apps/forge/scripts/save-proof.sh <name> "<what this is>" < captured.txt
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
dir="${PROOF_DIR:-$root/docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence}"
name="${1:?usage: save-proof.sh <name> \"<what>\" < file}"
what="${2:-}"
mkdir -p "$dir"
{
  printf '=== %s\n# %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$what"
  cat
  echo
} | bash "$here/mask.sh" | tee -a "$dir/$name.txt"
```

Run: `chmod +x apps/forge/scripts/*.sh && printf 'site x.atlassian.net user a@b.co id 5b10ac8d82e05b22cc7d4ef5\n' | bash apps/forge/scripts/mask.sh`
Expected: `site <demo-site> user <email> id <account-id>`.

- [ ] **Step 4: Write the workspace files.** `apps/forge/package.json`:

```json
{
  "name": "@nightround/forge",
  "version": "0.1.0",
  "private": true,
  "description": "Nightround, the Forge app for Jira Service Management.",
  "license": "MIT",
  "scripts": {
    "build": "tsc -p tsconfig.json"
  },
  "dependencies": {
    "@forge/api": "8.5.0",
    "@forge/events": "3.0.10",
    "@forge/kvs": "2.1.2",
    "@forge/llm": "1.0.10",
    "@forge/resolver": "2.0.2",
    "@forge/sql": "4.0.10",
    "@nightround/contract": "*",
    "@nightround/screening": "*",
    "@nightround/udi": "*",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@forge/cli": "15.1.0"
  }
}
```

`apps/forge/tsconfig.json` (the Forge bundler reads it too; tests are type-checked here):

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

`apps/forge/manifest.yml` (the minimum `forge register` needs; Task 8 writes the modules):

```yaml
app:
  runtime:
    name: nodejs24.x
modules: {}
```

`apps/forge/README.md`:

```markdown
# @nightround/forge

The Nightround Forge app: live triage of Jira Service Management requests, the "Complaint determination" issue panel, the Resolve gate and the safety net. The design is in `docs/superpowers/specs/2026-11-18-nightround-design.md`; this app was built by Plan 3.

- `src/domain/`: pure logic, unit-tested.
- `src/services/`: what the app does, tested against in-memory fakes of the ports in `src/ports.ts`.
- `src/infra/`: Forge adapters for those ports (Jira REST, Forge SQL, KVS, LLM, queue).
- `src/handlers/`: triggers, the queue consumers and the two Custom UI resolvers.
- `static/app/`: the panel and the admin page (React + Atlaskit, one Vite build each).

The `forge` on a developer's PATH may be another tool. Run Atlassian's CLI through the proof script, which also saves masked output:

    FORGE_NODE=<node 24.22+> bash apps/forge/scripts/proof.sh deploy forge deploy -e development
```

In the root `package.json`, change `"build": "tsc -b"` to `"build": "tsc -b && npm run build -w @nightround/forge"`. In `vitest.config.ts`, change `include` to `['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts']`.

- [ ] **Step 5: Write the failing test** `apps/forge/test/domain/model.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { chooseModel, FALLBACK_MODEL, haikuVersion } from '../../src/domain/model';

const active = (model: string) => ({ model, status: 'active' });

describe('haikuVersion', () => {
  it('reads major, minor and date', () => {
    expect(haikuVersion('claude-haiku-5-5')).toEqual([5, 5, 0]);
    expect(haikuVersion('claude-haiku-4-5-20251001')).toEqual([4, 5, 20251001]);
    expect(haikuVersion('claude-haiku-10')).toEqual([10, 0, 0]);
  });
  it('ignores names that are not Haiku', () => {
    expect(haikuVersion('claude-sonnet-5-5')).toBeNull();
  });
});

describe('chooseModel', () => {
  it('picks the newest active Haiku from the S7 list', () => {
    const models = ['claude-haiku-5-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-5-5'];
    expect(chooseModel(models.map(active))).toBe('claude-haiku-5-5');
  });
  it('compares versions as numbers, not text', () => {
    expect(chooseModel([active('claude-haiku-5-5'), active('claude-haiku-10')])).toBe(
      'claude-haiku-10',
    );
  });
  it('skips models that are not active, in any case', () => {
    const models = [
      { model: 'claude-haiku-9-0', status: 'deprecated' },
      { model: 'claude-haiku-5-5', status: 'ACTIVE' },
    ];
    expect(chooseModel(models)).toBe('claude-haiku-5-5');
  });
  it('falls back to claude-sonnet-4-6 when no Haiku is active', () => {
    expect(chooseModel([active('claude-opus-5-5')])).toBe(FALLBACK_MODEL);
    expect(FALLBACK_MODEL).toBe('claude-sonnet-4-6');
  });
});
```

Run: `npm install && npx vitest run apps/forge/test/domain/model.test.ts`
Expected: FAIL, the module `../../src/domain/model` does not exist.

- [ ] **Step 6: Implement** `apps/forge/src/domain/model.ts`:

```ts
/** Spec §5.3: the newest ACTIVE Haiku from list(); this model when there is none. */
export const FALLBACK_MODEL = 'claude-sonnet-4-6';

export interface ModelInfo {
  model: string;
  status: string;
}

type Version = [number, number, number];

/** [major, minor, date] from a name such as claude-haiku-5-5 or claude-haiku-4-5-20251001. */
export function haikuVersion(name: string): Version | null {
  const match = /^claude-haiku-(\d+)(?:-(\d{1,2}))?(?:-(\d{8}))?$/.exec(name);
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

const compare = (a: Version, b: Version) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Compares versions as numbers, so claude-haiku-10 ranks above claude-haiku-5-5. */
export function chooseModel(models: ModelInfo[]): string {
  let best: { name: string; version: Version } | null = null;
  for (const m of models) {
    if (m.status.toLowerCase() !== 'active') continue;
    const version = haikuVersion(m.model);
    if (!version) continue;
    if (!best || compare(version, best.version) > 0) best = { name: m.model, version };
  }
  return best?.name ?? FALLBACK_MODEL;
}
```

Run: `npx vitest run apps/forge/test/domain/model.test.ts`
Expected: PASS.

- [ ] **Step 7: Check the lockfile the CI way and the whole suite**

Run: `/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node /c/Users/eric/AppData/Roaming/nvm/v24.22.2/node_modules/npm/bin/npm-cli.js ci --dry-run && npm run format && npm run check`
Expected: the dry run finishes without an `EUSAGE` or missing-package error; `check` passes and its build step type-checks `apps/forge`.

- [ ] **Step 8: Commit**

```bash
git add apps/forge/package.json apps/forge/tsconfig.json apps/forge/README.md apps/forge/manifest.yml apps/forge/scripts/proof.sh apps/forge/scripts/save-proof.sh apps/forge/scripts/mask.sh apps/forge/scripts/mask.sed apps/forge/src/domain/model.ts apps/forge/test/domain/model.test.ts package.json package-lock.json vitest.config.ts .gitignore
git add -u apps/forge-probe
git commit -m "feat(forge): app workspace, proof scripts and numeric model choice

Deletes the Plan 2 probe; its masking rules move to apps/forge/scripts.
chooseModel compares Haiku versions as numbers (claude-haiku-10 > 5-5).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 9: Register the app (the user).** `forge register` asks for the Developer Space in a prompt, so the user runs it in their own PowerShell terminal:

```powershell
cd E:\1Hackathon2026\atlassian-hackathon\.claude\worktrees\plan-3-core-app\apps\forge; & "C:\Users\eric\AppData\Roaming\nvm\v24.22.2\node.exe" ..\..\node_modules\@forge\cli\out\bin\cli.js register nightround
```

If it refuses a manifest with no `app.id`, add `  id: ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000` under `app:` and run it again; `register` replaces the ID. Then record the proof and commit:

Run: `git diff apps/forge/manifest.yml | bash apps/forge/scripts/save-proof.sh t3-register "manifest after forge register" && grep -c "ari:cloud:ecosystem::app/" apps/forge/manifest.yml`
Expected: `1`, with a new app ID that is not the probe's `38f5886b-…`.

```bash
git add apps/forge/manifest.yml docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t3-register.txt
git commit -m "chore(forge): register the Nightround app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Domain, triage side: ticket text, identifiers, the property writer, cache and cap

**Files:**
- Create: `apps/forge/src/api-types.ts`, `apps/forge/src/domain/adf.ts`, `apps/forge/src/domain/content.ts`, `apps/forge/src/domain/identifiers.ts`, `apps/forge/src/domain/triage-property.ts`, `apps/forge/src/domain/cache.ts`, `apps/forge/src/domain/budget.ts`, `apps/forge/src/domain/settings.ts`, `apps/forge/src/domain/pages.ts`
- Test: `apps/forge/test/factories.ts`, `apps/forge/test/domain/content.test.ts`, `apps/forge/test/domain/identifiers.test.ts`, `apps/forge/test/domain/triage-property.test.ts`, `apps/forge/test/domain/policy.test.ts`

**Interfaces:**
- Consumes: `TriagePropertySchema`, `UdiRefSchema`, `SeedPropertySchema`, `SCHEMA_VERSION` and the types `TriageProperty`, `UdiRef`, `Evidence`, `AeFacts`, `Category`, `Outcome` from `@nightround/contract`; `hashRecord` from `@nightround/contract/hash`; `TriageResult`, `TextSegment`, `LlmPolicy`, `EvalMetrics`, `EvalRow` from `@nightround/screening`; `extractDeviceIdentifiers`, `ParsedUdi` from `@nightround/udi`.
- Produces:
  - `api-types.ts`: `MirrorState`, `GateState`, `WorkflowGateState`, `DeterminationView`, `DeterminationForm`, `PanelState`, `SubmitPayload`, `WorkflowGate`, `ProjectGate`, `GateChange`, `BlockAttempt`, `BlockCheck`, `AdminState`, `UserOption`, `EvalReport`, `Result<T>`.
  - `adf.ts`: `adfToText(node: unknown): string`, `documentText(value: unknown): string`, `adfParagraph(text: string)`.
  - `content.ts`: `IssueComment {id, text, created, nightround}`, `IssueSnapshot {key, projectKey, issueTypeId, created, status: {name, category}, summary, description, comments, properties: {triage, determination, seed}}`, `issueSegments(issue): TextSegment[]`, `contentHash(segments): string`, `fullText(segments): string`, `yearOf(created, fallback): number`.
  - `identifiers.ts`: `MAX_UDIS = 5`, `MAX_LOTS = 5`, `MAX_ID_CHARS = 40`, `toUdiRef(udi): UdiRef | null`, `capLots(lots): string[]`, `contractIdentifiers(text, referenceYear): {udis: UdiRef[]; lots: string[]}`.
  - `triage-property.ts`: `TriagePropertyWriteSchema`, `buildTriageProperty(result, ids, contentHash, at): TriageProperty`, `parseTriageProperty(value): TriageProperty | null`.
  - `cache.ts`: `isCacheable(result): boolean`, `cachePoliciesFor(policy): LlmPolicy[]`.
  - `budget.ts`: `DEFAULT_DAILY_LLM_CAP = 300`, `utcDay(date): string`, `llmEnabled(flag): boolean`, `llmAllowed({flag, usedToday, cap}): {allowed: boolean; reason: 'kill-switch' | 'cap' | null}`.
  - `settings.ts`: `PROJECT_KEY_RE`, `ISSUE_KEY_RE`, `SettingsSchema`, `type Settings`, `parseSettings(value)`, `isProtected(settings, projectKey)`, `isReviewer(settings, accountId)`, `SetupSchema`, `type Setup`, `parseSetup(value)`, `GateRecordSchema`, `type GateRecord`, `parseGateRecords(value)`, `gateActiveFor(records, projectKey, issueTypeId): boolean | null`, `isHistoricalSeed(value): boolean`, `projectKeyOf(issueKey): string`.
  - `pages.ts`: `Page<T> {values, total}`, `collectPages(read, max = 1000): Promise<T[]>`.
  - `test/factories.ts`: `snapshot(overrides?)`, `triageResult(overrides?)`, `triageProperty(overrides?)`.

- [ ] **Step 1: Write the shared API types** `apps/forge/src/api-types.ts`. Only types, so the Custom UI can import this file:

```ts
import type { AeFacts, Category, Outcome, TriageProperty } from '@nightround/contract';
import type { EvalMetrics, EvalRow } from '@nightround/screening';

/** How the issue property compares with the SQL record (spec §4 principle, ruling R4). */
export type MirrorState = 'none' | 'ok' | 'no-record' | 'no-property' | 'mismatch' | 'invalid';
export type GateState = 'gated' | 'partly-gated' | 'not-gated';
export type WorkflowGateState = 'gated' | 'partly-gated' | 'not-gated' | 'not-editable' | 'shared';

export interface DeterminationView {
  recordId: string;
  outcome: Outcome;
  path: 'fast' | 'reviewer';
  decidedBy: string;
  decidedByName: string | null;
  decidedAt: string;
  allegationQuote: string | null;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string | null;
  reportabilityFlag: boolean;
  triageMode: 'hybrid' | 'rules-only';
}

/** Prefilled values for the full form (spec §6.1). */
export interface DeterminationForm {
  allegationQuote: string;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string;
  suggestedDayZero: { date: string; source: string } | null;
}

export interface PanelState {
  issueKey: string;
  protectedProject: boolean;
  status: { name: string; category: string };
  triage: TriageProperty | null;
  /** The stored triage was made on the current ticket text and rules version. */
  triageCurrent: boolean;
  /** A triage job was queued in the last two minutes and has not written yet. */
  pending: boolean;
  determination: DeterminationView | null;
  mirror: MirrorState;
  fastPath: { eligible: boolean; reason: string };
  canReview: boolean;
  form: DeterminationForm;
  /** null when the gate status of this project was never read. */
  gateActive: boolean | null;
  llm: { enabled: boolean; usedToday: number; cap: number };
  /** The server's UTC date, for day counts. */
  today: string;
}

export type SubmitPayload =
  | { path: 'fast'; rationale?: string }
  | {
      path: 'reviewer';
      outcome: Outcome;
      allegationQuote?: string;
      categories: Category[];
      ae: AeFacts;
      dayZero: string;
      dayZeroSource: string;
      rationale?: string;
    };

export interface WorkflowGate {
  id: string;
  name: string;
  state: WorkflowGateState;
  doneTransitions: number;
  gatedTransitions: number;
  issueTypeIds: string[];
}

export interface ProjectGate {
  projectKey: string;
  state: GateState;
  workflows: WorkflowGate[];
  issueTypes: { id: string; name: string }[];
  checkedAt: string;
}

export interface GateChange {
  projectKey: string;
  changed: string[];
  skipped: string[];
  errors: string[];
  status: ProjectGate;
}

export interface BlockAttempt {
  from: string;
  transition: string;
  to: string;
  httpStatus: number;
  blockedByGate: boolean;
  message: string;
}

export interface BlockCheck {
  projectKey: string;
  workflowId: string;
  workflowName: string;
  issueTypeId: string;
  issueKey: string | null;
  attempts: BlockAttempt[];
  leaked: boolean;
  passedWithDetermination: boolean | null;
  deleted: boolean;
  error: string | null;
}

export interface UserOption {
  accountId: string;
  displayName: string;
}

export interface AdminState {
  settings: {
    protectedProjects: string[];
    reviewers: { accountId: string; displayName: string | null }[];
    dailyLlmCap: number;
  };
  llm: { enabled: boolean; usedToday: number; cap: number; model: string | null };
  development: boolean;
  gates: Record<string, { state: GateState; notGatedIssueTypeIds: string[]; checkedAt: string }>;
}

export interface EvalReport {
  runId: string;
  set: 'dev' | 'dev2' | 'blind';
  model: string;
  startedAt: string;
  finishedAt: string;
  metrics: EvalMetrics;
  fallbacks: Record<string, number>;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  p95CallMs: number | null;
  /** Per-case rows; never present for the blind set. */
  rows?: EvalRow[];
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
```

- [ ] **Step 2: Write the test factories** `apps/forge/test/factories.ts`:

```ts
import { SCHEMA_VERSION, type TriageProperty } from '@nightround/contract';
import { RULES_VERSION, type TriageResult } from '@nightround/screening';
import type { IssueSnapshot } from '../src/domain/content';

export function snapshot(overrides: Partial<IssueSnapshot> = {}): IssueSnapshot {
  return {
    key: 'NRT-1',
    projectKey: 'NRT',
    issueTypeId: '10001',
    created: '2026-11-30T09:15:00.000+0700',
    status: { name: 'Waiting for support', category: 'new' },
    summary: 'Pump alarm keeps going off',
    description: 'The pump alarm went off three times last night.',
    comments: [],
    properties: { triage: null, determination: null, seed: null },
    ...overrides,
  };
}

export function triageResult(overrides: Partial<TriageResult> = {}): TriageResult {
  return {
    verdict: 'possible',
    score: 40,
    harmSignal: false,
    howTo: false,
    categories: ['performance'],
    evidence: [{ quote: 'alarm went off three times', source: 'description' }],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
    rationale: 'Repeated alarms suggest a malfunction.',
    mode: 'hybrid',
    model: 'claude-haiku-5-5',
    rulesVersion: RULES_VERSION,
    fallbackReason: null,
    ...overrides,
  };
}

export function triageProperty(overrides: Partial<TriageProperty> = {}): TriageProperty {
  return {
    schemaVersion: SCHEMA_VERSION,
    verdict: 'unlikely',
    score: 0,
    harmSignal: false,
    howTo: true,
    categories: [],
    evidence: [],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
    udis: [],
    lots: [],
    rulesVersion: RULES_VERSION,
    model: 'claude-haiku-5-5',
    mode: 'hybrid',
    at: '2026-11-30T03:00:00.000Z',
    rationale: 'A how-to question.',
    contentHash: 'a'.repeat(64),
    ...overrides,
  };
}
```

- [ ] **Step 3: Write the failing tests for ticket text and pagination** `apps/forge/test/domain/content.test.ts`:

```ts
import { hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { adfParagraph, adfToText, documentText } from '../../src/domain/adf';
import { contentHash, fullText, issueSegments, yearOf } from '../../src/domain/content';
import { collectPages } from '../../src/domain/pages';
import { snapshot } from '../factories';

describe('adfToText', () => {
  it('reads paragraphs, line breaks and lists, and hides mentioned names', () => {
    const doc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'mention', attrs: { id: 'x', text: '@Dana Smith' } },
            { type: 'hardBreak' },
            { type: 'text', text: 'the cartridge leaked' },
          ],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] },
          ],
        },
      ],
    };
    expect(documentText(doc)).toBe('Hi @mention\nthe cartridge leaked\none');
  });
  it('returns an empty string for null and a plain string as is', () => {
    expect(adfToText(null)).toBe('');
    expect(documentText('plain text')).toBe('plain text');
  });
  it('builds a one-paragraph document', () => {
    expect(documentText(adfParagraph('Reopened.'))).toBe('Reopened.');
  });
});

describe('issueSegments', () => {
  it('lists summary, description and comments in order, with no author', () => {
    const issue = snapshot({
      comments: [{ id: '10023', text: 'It leaked again.', created: '2026-11-30T10:00:00.000+0700', nightround: false }],
    });
    const segments = issueSegments(issue);
    expect(segments.map((s) => s.source)).toEqual(['summary', 'description', 'comment:10023']);
    expect(segments.every((s) => s.author === undefined)).toBe(true);
    expect(segments[2]?.at).toBe('2026-11-30T10:00:00.000+0700');
  });
  it("leaves out empty text and Nightround's own comments", () => {
    const issue = snapshot({
      description: '  ',
      comments: [{ id: '1', text: 'Nightround reopened this request.', created: 'x', nightround: true }],
    });
    expect(issueSegments(issue).map((s) => s.source)).toEqual(['summary']);
  });
});

describe('contentHash', () => {
  it('is the hash of the sources and texts in order', () => {
    const segments = issueSegments(snapshot());
    expect(contentHash(segments)).toBe(
      hashRecord([
        ['summary', 'Pump alarm keeps going off'],
        ['description', 'The pump alarm went off three times last night.'],
      ]),
    );
  });
  it('changes when a comment is added and ignores comment times', () => {
    const before = contentHash(issueSegments(snapshot()));
    const comment = { id: '7', text: 'Still broken.', created: 'a', nightround: false };
    const after = contentHash(issueSegments(snapshot({ comments: [comment] })));
    const later = contentHash(
      issueSegments(snapshot({ comments: [{ ...comment, created: 'b' }] })),
    );
    expect(after).not.toBe(before);
    expect(later).toBe(after);
  });
});

describe('fullText and yearOf', () => {
  it('joins segment texts with line breaks', () => {
    expect(fullText([{ source: 'a', text: 'x' }, { source: 'b', text: 'y' }])).toBe('x\ny');
  });
  it('reads the year of a Jira date and falls back on nonsense', () => {
    expect(yearOf('2026-11-30T09:15:00.000+0700', 2000)).toBe(2026);
    expect(yearOf('soon', 2025)).toBe(2025);
  });
});

describe('collectPages', () => {
  it('reads 250 comments in three pages of 100', async () => {
    const all = Array.from({ length: 250 }, (_, i) => i);
    const starts: number[] = [];
    const got = await collectPages(async (startAt) => {
      starts.push(startAt);
      return { values: all.slice(startAt, startAt + 100), total: all.length };
    });
    expect(got).toHaveLength(250);
    expect(starts).toEqual([0, 100, 200]);
  });
  it('stops on an empty page and at the maximum', async () => {
    expect(await collectPages(async () => ({ values: [], total: 50 }))).toEqual([]);
    const capped = await collectPages(async (s) => ({ values: [s, s + 1], total: 99 }), 3);
    expect(capped).toEqual([0, 1, 2]);
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `npx vitest run apps/forge/test/domain/content.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 5: Implement** `apps/forge/src/domain/adf.ts`:

```ts
/** Atlassian Document Format to plain text. Block nodes end with a line break. */
const BLOCKS = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'tableRow',
  'panel',
  'rule',
  'mediaSingle',
]);

export function adfToText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: unknown; text?: unknown; content?: unknown; attrs?: unknown };
  if (n.type === 'text') return typeof n.text === 'string' ? n.text : '';
  if (n.type === 'hardBreak') return '\n';
  // Spec §4.5: no names. A mention's text is a person's name.
  if (n.type === 'mention') return '@mention';
  if (n.type === 'emoji') {
    const text = (n.attrs as { text?: unknown } | undefined)?.text;
    return typeof text === 'string' ? text : '';
  }
  const children = Array.isArray(n.content) ? n.content.map(adfToText).join('') : '';
  return BLOCKS.has(String(n.type)) ? `${children}\n` : children;
}

/** Plain text of a description or comment body, with runs of blank lines collapsed. */
export function documentText(value: unknown): string {
  return adfToText(value)
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function adfParagraph(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}
```

`apps/forge/src/domain/content.ts`:

```ts
import { hashRecord } from '@nightround/contract/hash';
import type { TextSegment } from '@nightround/screening';

export interface IssueComment {
  id: string;
  text: string;
  created: string;
  /** Written by Nightround (it carries the `nightround-note` comment property). */
  nightround: boolean;
}

export interface IssueSnapshot {
  key: string;
  projectKey: string;
  issueTypeId: string;
  /** Jira's created timestamp, with its offset, e.g. 2026-11-30T09:15:00.000+0700. */
  created: string;
  status: { name: string; category: string };
  summary: string;
  description: string;
  comments: IssueComment[];
  properties: { triage: unknown; determination: unknown; seed: unknown };
}

/**
 * Spec §5.1 step 1: summary, description, then comments in order. No author (spec §4.5).
 * Nightround's own comments are left out, so they never feed the classifier.
 */
export function issueSegments(issue: IssueSnapshot): TextSegment[] {
  const segments: TextSegment[] = [{ source: 'summary', text: issue.summary, at: issue.created }];
  if (issue.description.trim()) {
    segments.push({ source: 'description', text: issue.description, at: issue.created });
  }
  for (const comment of issue.comments) {
    if (comment.nightround || !comment.text.trim()) continue;
    segments.push({ source: `comment:${comment.id}`, text: comment.text, at: comment.created });
  }
  return segments;
}

/** sha256 of what triage reads: each segment's source and text, in order (times left out). */
export function contentHash(segments: TextSegment[]): string {
  return hashRecord(segments.map((s) => [s.source, s.text]));
}

export function fullText(segments: TextSegment[]): string {
  return segments.map((s) => s.text).join('\n');
}

/** The ticket's year, the reference for two-digit UDI years (Plan 1 handoff). */
export function yearOf(created: string, fallback: number): number {
  const year = Number(created.slice(0, 4));
  return Number.isInteger(year) && year >= 1970 && year <= 2999 ? year : fallback;
}
```

`apps/forge/src/domain/pages.ts`:

```ts
export interface Page<T> {
  values: T[];
  total: number;
}

/** Reads pages from startAt 0 until an empty page, the reported total, or `max` items. */
export async function collectPages<T>(
  read: (startAt: number) => Promise<Page<T>>,
  max = 1000,
): Promise<T[]> {
  const all: T[] = [];
  while (all.length < max) {
    const page = await read(all.length);
    all.push(...page.values);
    if (page.values.length === 0 || all.length >= page.total) break;
  }
  return all.slice(0, max);
}
```

Run: `npx vitest run apps/forge/test/domain/content.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing identifier and property tests.** `apps/forge/test/domain/identifiers.test.ts`:

```ts
import type { ParsedUdi } from '@nightround/udi';
import { describe, expect, it } from 'vitest';
import { capLots, contractIdentifiers, toUdiRef } from '../../src/domain/identifiers';

const parsed = (overrides: Partial<ParsedUdi> = {}): ParsedUdi => ({
  issuer: 'GS1',
  raw: '(01)09520000123451',
  di: '09520000123451',
  valid: true,
  errors: [],
  ...overrides,
});

describe('contractIdentifiers', () => {
  it('maps the demo UDI with its lot and expiry', () => {
    const ids = contractIdentifiers('Label: (01)09520000123451(17)271231(10)2406A', 2026);
    expect(ids.udis).toEqual([
      { issuer: 'GS1', di: '09520000123451', lot: '2406A', expiry: '2027-12-31', valid: true },
    ]);
    expect(ids.lots).toEqual(['2406A']);
  });
  it('uses the ticket year for two-digit expiry years', () => {
    expect(contractIdentifiers('(01)09520000123451(17)701231', 2026).udis[0]?.expiry).toBe(
      '2070-12-31',
    );
    expect(contractIdentifiers('(01)09520000123451(17)701231', 2010).udis[0]?.expiry).toBe(
      '1970-12-31',
    );
  });
  it('keeps at most five UDIs, valid ones first', () => {
    const invalid = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`);
    const ids = contractIdentifiers([...invalid, '(01)09520000123451'].join(' '), 2026);
    expect(ids.udis).toHaveLength(5);
    expect(ids.udis[0]).toMatchObject({ di: '09520000123451', valid: true });
    expect(ids.udis.slice(1).every((u) => !u.valid)).toBe(true);
  });
});

describe('toUdiRef', () => {
  it('drops a lot or serial longer than 40 characters but keeps the UDI', () => {
    const ref = toUdiRef(parsed({ lot: 'L'.repeat(41), serial: 'S1' }));
    expect(ref).toEqual({ issuer: 'GS1', di: '09520000123451', serial: 'S1', valid: true });
  });
  it('keeps an invalid reading, marked invalid, so the panel can show low confidence', () => {
    expect(toUdiRef(parsed({ issuer: 'HIBCC', di: 'H123ABC1', valid: false }))?.valid).toBe(false);
  });
  it('retries without an expiry the contract rejects', () => {
    expect(toUdiRef(parsed({ expiry: '2027-13-45' }))).toEqual({
      issuer: 'GS1',
      di: '09520000123451',
      valid: true,
    });
  });
  it('returns null for a device identifier over 40 characters', () => {
    expect(toUdiRef(parsed({ di: '9'.repeat(41) }))).toBeNull();
  });
});

describe('capLots', () => {
  it('keeps five lots of at most 40 characters', () => {
    expect(capLots(['A1', 'X'.repeat(41), 'B2', 'C3', 'D4', 'E5', 'F6'])).toEqual([
      'A1',
      'B2',
      'C3',
      'D4',
      'E5',
    ]);
  });
});
```

`apps/forge/test/domain/triage-property.test.ts`:

```ts
import { TriagePropertySchema } from '@nightround/contract';
import { triage } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { contentHash, fullText, issueSegments } from '../../src/domain/content';
import { contractIdentifiers } from '../../src/domain/identifiers';
import {
  buildTriageProperty,
  parseTriageProperty,
  TriagePropertyWriteSchema,
} from '../../src/domain/triage-property';
import { snapshot, triageProperty, triageResult } from '../factories';

const at = '2026-11-30T03:00:00.000Z';
const hash = 'b'.repeat(64);
const noIds = { udis: [], lots: [] };

describe('buildTriageProperty', () => {
  it('writes a property that passes the contract in strict mode', () => {
    const property = buildTriageProperty(triageResult(), noIds, hash, at);
    expect(TriagePropertyWriteSchema.parse(property)).toEqual(property);
    expect(property).toMatchObject({ contentHash: hash, mode: 'hybrid', at });
  });
  it('keeps three evidence items, drops the author and clips the rationale', () => {
    const evidence = [1, 2, 3, 4].map((n) => ({
      quote: `quote ${n}`,
      source: 'description',
      author: 'Dana Smith',
    }));
    const property = buildTriageProperty(
      triageResult({ evidence, rationale: 'r'.repeat(500) }),
      noIds,
      hash,
      at,
    );
    expect(property.evidence).toHaveLength(3);
    expect(property.evidence.some((e) => 'author' in e)).toBe(false);
    expect(property.rationale).toHaveLength(400);
  });
  it('clips a quote over 300 characters', () => {
    const long = [{ quote: 'q'.repeat(320), source: 'description' }];
    const property = buildTriageProperty(triageResult({ evidence: long }), noIds, hash, at);
    expect(property.evidence[0]?.quote).toHaveLength(300);
  });
});

describe('the property writer and the real pipeline (seam test)', () => {
  it('turns oversized ticket text into a valid property', async () => {
    const udis = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`).join(' ');
    const issue = snapshot({
      summary: 'Pump failed, glucose went up to 320, she went to the ER',
      description: `Device label ${udis} (01)09520000123451(17)271231(10)2406A. Lot 2406A.`,
      comments: Array.from({ length: 30 }, (_, i) => ({
        id: String(10000 + i),
        text: `Comment ${i}: the alarm failed again and the pump stopped.`,
        created: '2026-11-30T10:00:00.000+0700',
        nightround: false,
      })),
    });
    const segments = issueSegments(issue);
    const result = await triage(segments);
    const ids = contractIdentifiers(fullText(segments), 2026);
    const property = buildTriageProperty(result, ids, contentHash(segments), at);
    expect(TriagePropertyWriteSchema.safeParse(property).success).toBe(true);
    expect(property.udis.length).toBeLessThanOrEqual(5);
    expect(property.evidence.length).toBeLessThanOrEqual(3);
    expect(property.mode).toBe('rules-only');
    expect(JSON.parse(JSON.stringify(property))).toEqual(property);
  });
});

describe('TriagePropertyWriteSchema and parseTriageProperty', () => {
  it('rejects an unknown key at the top level', () => {
    expect(TriagePropertyWriteSchema.safeParse({ ...triageProperty(), extra: 1 }).success).toBe(
      false,
    );
  });
  it('parses a stored property and returns null for anything else', () => {
    expect(parseTriageProperty(triageProperty())).toEqual(
      TriagePropertySchema.parse(triageProperty()),
    );
    expect(parseTriageProperty({ verdict: 'unlikely' })).toBeNull();
    expect(parseTriageProperty(null)).toBeNull();
  });
});
```

- [ ] **Step 7: Run them to see them fail**

Run: `npx vitest run apps/forge/test/domain/identifiers.test.ts apps/forge/test/domain/triage-property.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 8: Implement** `apps/forge/src/domain/identifiers.ts`:

```ts
import { type UdiRef, UdiRefSchema } from '@nightround/contract';
import { extractDeviceIdentifiers, type ParsedUdi } from '@nightround/udi';

/** Contract limits on nightround-triage (packages/contract/src/schemas.ts). */
export const MAX_UDIS = 5;
export const MAX_LOTS = 5;
export const MAX_ID_CHARS = 40;

/**
 * One parsed UDI as the contract stores it. A lot or serial over 40 characters is dropped; an
 * expiry the contract rejects is dropped; a device identifier over 40 characters drops the UDI.
 * An invalid reading keeps `valid: false` so the panel shows it as low confidence.
 */
export function toUdiRef(udi: ParsedUdi): UdiRef | null {
  const ref: Record<string, unknown> = { issuer: udi.issuer, di: udi.di, valid: udi.valid };
  if (udi.lot && udi.lot.length <= MAX_ID_CHARS) ref.lot = udi.lot;
  if (udi.serial && udi.serial.length <= MAX_ID_CHARS) ref.serial = udi.serial;
  if (udi.expiry) ref.expiry = udi.expiry;
  const first = UdiRefSchema.safeParse(ref);
  if (first.success) return first.data;
  delete ref.expiry;
  const second = UdiRefSchema.safeParse(ref);
  return second.success ? second.data : null;
}

export function capLots(lots: string[]): string[] {
  return lots.filter((lot) => lot.length > 0 && lot.length <= MAX_ID_CHARS).slice(0, MAX_LOTS);
}

/** The ParsedUdi to contract mapper (Plan 1 handoff): valid readings first, then the caps. */
export function contractIdentifiers(
  text: string,
  referenceYear: number,
): { udis: UdiRef[]; lots: string[] } {
  const found = extractDeviceIdentifiers(text, { referenceYear });
  const refs = found.udis.map(toUdiRef).filter((ref): ref is UdiRef => ref !== null);
  const ordered = [...refs.filter((r) => r.valid), ...refs.filter((r) => !r.valid)];
  return { udis: ordered.slice(0, MAX_UDIS), lots: capLots(found.lots) };
}
```

`apps/forge/src/domain/triage-property.ts`:

```ts
import {
  type Evidence,
  SCHEMA_VERSION,
  type TriageProperty,
  TriagePropertySchema,
  type UdiRef,
} from '@nightround/contract';
import type { TriageResult } from '@nightround/screening';
import { z } from 'zod';

/** The writer is strict at the top level (Plan 1 handoff): a stray key fails the write. */
export const TriagePropertyWriteSchema = z.strictObject(TriagePropertySchema.shape);

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** Spec §4.5: no names, so the comment author is never stored. */
function storedEvidence(evidence: Evidence) {
  return {
    quote: clip(evidence.quote, 300),
    source: evidence.source.slice(0, 64),
    ...(evidence.at ? { at: evidence.at.slice(0, 40) } : {}),
  };
}

export function buildTriageProperty(
  result: TriageResult,
  ids: { udis: UdiRef[]; lots: string[] },
  contentHash: string,
  at: string,
): TriageProperty {
  return TriagePropertyWriteSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    verdict: result.verdict,
    score: Math.max(0, Math.min(100, Math.round(result.score))),
    harmSignal: result.harmSignal,
    howTo: result.howTo,
    categories: result.categories,
    evidence: result.evidence.slice(0, 3).map(storedEvidence),
    ae: result.ae,
    udis: ids.udis,
    lots: ids.lots,
    rulesVersion: result.rulesVersion,
    model: result.model,
    mode: result.mode,
    rationale: result.rationale ? clip(result.rationale, 400) : null,
    contentHash,
    at,
  });
}

export function parseTriageProperty(value: unknown): TriageProperty | null {
  const parsed = TriagePropertySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
```

Run: `npx vitest run apps/forge/test/domain/identifiers.test.ts apps/forge/test/domain/triage-property.test.ts`
Expected: PASS. If the `(17)701231` case fails, read `packages/udi/src/dates.ts` `resolveCentury` before changing the test: the rule is "a difference of 51 or more goes to the previous century".

- [ ] **Step 9: Write the failing policy tests** `apps/forge/test/domain/policy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_DAILY_LLM_CAP, llmAllowed, llmEnabled, utcDay } from '../../src/domain/budget';
import { cachePoliciesFor, isCacheable } from '../../src/domain/cache';
import {
  gateActiveFor,
  isHistoricalSeed,
  isProtected,
  isReviewer,
  parseGateRecords,
  parseSettings,
  parseSetup,
  projectKeyOf,
} from '../../src/domain/settings';
import { triageResult } from '../factories';

describe('cache rule (spec §5.1 step 2)', () => {
  it('caches hybrid and not-needed results only', () => {
    expect(isCacheable(triageResult())).toBe(true);
    expect(isCacheable(triageResult({ fallbackReason: 'not-needed', mode: 'rules-only' }))).toBe(
      true,
    );
    for (const reason of ['no-llm', 'llm-error', 'llm-unparseable', 'llm-unverified'] as const) {
      expect(isCacheable(triageResult({ fallbackReason: reason, mode: 'rules-only' }))).toBe(false);
    }
  });
  it("lets a 'when-flagged' lookup reuse an 'always' row, not the other way round", () => {
    expect(cachePoliciesFor('always')).toEqual(['always']);
    expect(cachePoliciesFor('when-flagged')).toEqual(['when-flagged', 'always']);
  });
});

describe('daily cap and kill switch (spec §5.3)', () => {
  it('defaults to 300 calls a day', () => {
    expect(DEFAULT_DAILY_LLM_CAP).toBe(300);
  });
  it('reads the kill switch', () => {
    expect(llmEnabled(undefined)).toBe(true);
    expect(llmEnabled('true')).toBe(true);
    for (const off of ['false', '0', 'off', 'no', ' OFF ']) expect(llmEnabled(off)).toBe(false);
  });
  it('allows a call under the cap only', () => {
    expect(llmAllowed({ flag: undefined, usedToday: 299, cap: 300 })).toEqual({
      allowed: true,
      reason: null,
    });
    expect(llmAllowed({ flag: undefined, usedToday: 300, cap: 300 })).toEqual({
      allowed: false,
      reason: 'cap',
    });
    expect(llmAllowed({ flag: 'false', usedToday: 0, cap: 300 })).toEqual({
      allowed: false,
      reason: 'kill-switch',
    });
  });
  it('counts days in UTC', () => {
    expect(utcDay(new Date('2026-11-30T23:30:00-05:00'))).toBe('2026-12-01');
  });
});

describe('settings', () => {
  it('fills defaults and survives garbage', () => {
    expect(parseSettings(undefined)).toEqual({
      protectedProjects: [],
      reviewers: [],
      dailyLlmCap: 300,
    });
    expect(parseSettings({ protectedProjects: 'NRT' })).toEqual(parseSettings(undefined));
  });
  it('answers protected-project and reviewer questions', () => {
    const settings = parseSettings({ protectedProjects: ['NRT'], reviewers: ['acc-1'] });
    expect(isProtected(settings, 'NRT')).toBe(true);
    expect(isProtected(settings, 'CORV')).toBe(false);
    expect(isReviewer(settings, 'acc-1')).toBe(true);
    expect(isReviewer(settings, 'acc-2')).toBe(false);
  });
  it('reads the seeding flag', () => {
    expect(parseSetup(undefined).seedingInProgress).toBe(false);
    expect(parseSetup({ seedingInProgress: true }).seedingInProgress).toBe(true);
  });
  it('recognizes a historical seed and the project key of an issue', () => {
    expect(isHistoricalSeed({ schemaVersion: 1, id: 's1', historical: true })).toBe(true);
    expect(isHistoricalSeed({ schemaVersion: 1, id: 's1', historical: false })).toBe(false);
    expect(isHistoricalSeed(null)).toBe(false);
    expect(projectKeyOf('NRT_2-104')).toBe('NRT_2');
  });
  it('tells whether the gate covers an issue type', () => {
    const records = parseGateRecords({
      NRT: { state: 'partly-gated', notGatedIssueTypeIds: ['10005'], checkedAt: '2026-11-30T03:00:00.000Z' },
    });
    expect(gateActiveFor(records, 'NRT', '10001')).toBe(true);
    expect(gateActiveFor(records, 'NRT', '10005')).toBe(false);
    expect(gateActiveFor(records, 'CORV', '10001')).toBeNull();
    expect(parseGateRecords('nonsense')).toEqual({});
  });
});
```

Run: `npx vitest run apps/forge/test/domain/policy.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 10: Implement** `apps/forge/src/domain/cache.ts`:

```ts
import type { LlmPolicy, TriageResult } from '@nightround/screening';

/**
 * Spec §5.1 step 2: cache a hybrid result and a 'not-needed' result only. 'no-llm', 'llm-error',
 * 'llm-unparseable' and 'llm-unverified' are not cached, so the next run calls the LLM again.
 */
export function isCacheable(result: TriageResult): boolean {
  return result.fallbackReason === null || result.fallbackReason === 'not-needed';
}

/** The cache rows a lookup may use, best first: a 'when-flagged' lookup may reuse an 'always' row. */
export function cachePoliciesFor(policy: LlmPolicy): LlmPolicy[] {
  return policy === 'always' ? ['always'] : ['when-flagged', 'always'];
}
```

`apps/forge/src/domain/budget.ts`:

```ts
/** Spec §5.3: LLM calls per installation per day, shared by live triage and Night round. */
export const DEFAULT_DAILY_LLM_CAP = 300;

export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/** The NIGHTROUND_LLM_ENABLED kill switch: false, 0, off or no turns the LLM off. */
export function llmEnabled(flag: string | undefined): boolean {
  if (flag === undefined) return true;
  return !['false', '0', 'off', 'no'].includes(flag.trim().toLowerCase());
}

export function llmAllowed(input: {
  flag: string | undefined;
  usedToday: number;
  cap: number;
}): { allowed: boolean; reason: 'kill-switch' | 'cap' | null } {
  if (!llmEnabled(input.flag)) return { allowed: false, reason: 'kill-switch' };
  if (input.usedToday >= input.cap) return { allowed: false, reason: 'cap' };
  return { allowed: true, reason: null };
}
```

`apps/forge/src/domain/settings.ts`:

```ts
import { SeedPropertySchema } from '@nightround/contract';
import { z } from 'zod';
import { DEFAULT_DAILY_LLM_CAP } from './budget';

export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]+-\d+$/;

/** KVS `settings` (spec §4.4). Plan 4 adds the scan window and the lot threshold. */
export const SettingsSchema = z.object({
  protectedProjects: z.array(z.string().regex(PROJECT_KEY_RE)).max(20).default([]),
  reviewers: z.array(z.string().min(1).max(128)).max(100).default([]),
  dailyLlmCap: z.number().int().min(0).max(10000).default(DEFAULT_DAILY_LLM_CAP),
});
export type Settings = z.infer<typeof SettingsSchema>;

export function parseSettings(value: unknown): Settings {
  const parsed = SettingsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : SettingsSchema.parse({});
}

export const isProtected = (settings: Settings, projectKey: string) =>
  settings.protectedProjects.includes(projectKey);
export const isReviewer = (settings: Settings, accountId: string) =>
  settings.reviewers.includes(accountId);

/** KVS `setup`. Plan 4's wizard writes it; Plan 3 reads only the seeding flag. */
export const SetupSchema = z.object({ seedingInProgress: z.boolean().default(false) });
export type Setup = z.infer<typeof SetupSchema>;

export function parseSetup(value: unknown): Setup {
  const parsed = SetupSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : SetupSchema.parse({});
}

/** KVS `gate`: the last gate status read per project, for the panel's "Gate not active" line. */
export const GateRecordSchema = z.object({
  state: z.enum(['gated', 'partly-gated', 'not-gated']),
  notGatedIssueTypeIds: z.array(z.string()).max(200),
  checkedAt: z.iso.datetime(),
});
export type GateRecord = z.infer<typeof GateRecordSchema>;

export function parseGateRecords(value: unknown): Record<string, GateRecord> {
  const parsed = z.record(z.string(), GateRecordSchema).safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

/** null when the project's gate was never read. */
export function gateActiveFor(
  records: Record<string, GateRecord>,
  projectKey: string,
  issueTypeId: string,
): boolean | null {
  const record = records[projectKey];
  if (!record) return null;
  return record.state !== 'not-gated' && !record.notGatedIssueTypeIds.includes(issueTypeId);
}

/** Demo data marked historical is never triaged and never reopened. */
export function isHistoricalSeed(value: unknown): boolean {
  const parsed = SeedPropertySchema.safeParse(value);
  return parsed.success && parsed.data.historical;
}

export const projectKeyOf = (issueKey: string) => issueKey.slice(0, issueKey.lastIndexOf('-'));
```

Run: `npx vitest run apps/forge/test/domain`
Expected: PASS.

- [ ] **Step 11: Full check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add apps/forge/src/api-types.ts apps/forge/src/domain/adf.ts apps/forge/src/domain/content.ts apps/forge/src/domain/identifiers.ts apps/forge/src/domain/triage-property.ts apps/forge/src/domain/cache.ts apps/forge/src/domain/budget.ts apps/forge/src/domain/settings.ts apps/forge/src/domain/pages.ts apps/forge/test/factories.ts apps/forge/test/domain/content.test.ts apps/forge/test/domain/identifiers.test.ts apps/forge/test/domain/triage-property.test.ts apps/forge/test/domain/policy.test.ts
git commit -m "feat(forge): ticket text, identifier mapper, strict triage writer, cache and cap rules

The triage property is written through a strict schema with the contract's
caps: five UDIs (valid first), five lots, three evidence items, no author.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Domain, determination side: record, mirror check, fast path, day 0, safety net, gate, report

**Files:**
- Create: `apps/forge/src/domain/json.ts`, `apps/forge/src/domain/copy.ts`, `apps/forge/src/domain/determination.ts`, `apps/forge/src/domain/determination-row.ts`, `apps/forge/src/domain/day-zero.ts`, `apps/forge/src/domain/safety-net.ts`, `apps/forge/src/domain/gate.ts`, `apps/forge/src/domain/eval-summary.ts`
- Modify: `apps/forge/test/factories.ts` (add `record()`)
- Test: `apps/forge/test/domain/determination.test.ts`, `apps/forge/test/domain/day-zero.test.ts`, `apps/forge/test/domain/safety-net.test.ts`, `apps/forge/test/domain/gate.test.ts`, `apps/forge/test/domain/eval-summary.test.ts`

**Interfaces:**
- Consumes: Task 2's `DeterminationRecordSchema`, `DeterminationRecord`, `determinationHash`; Task 1's `countFallbacks`; Task 4's `api-types.ts` and `IssueSnapshot`.
- Produces:
  - `json.ts`: `type Json = Record<string, unknown>`, `field(value, ...path): unknown`, `list(value): unknown[]`.
  - `copy.ts` (no imports; the UI uses it): `REVIEWER_REQUIRED`, `FAST_PATH_RATIONALE`, `GATE_ERROR_MESSAGE`, `GATE_MARKER = 'ISO 13485'`.
  - `determination.ts`: `isTriageCurrent(triage, contentHash, rulesVersion?)`, `fastPathEligible({triage, current, hasDetermination}): {eligible, reason}`, `fastPathInput(issueKey, created, rationale?): DeterminationInput`, `buildRecord(input, meta): DeterminationRecord`, `toProperty(record): DeterminationProperty`, `parseDeterminationProperty(value)`, `checkMirror(issueKey, property, record): MirrorState`, `needsReopen(state): boolean`, `daysSince(dayZero, today): number`, `toView(record, decidedByName): DeterminationView`, `authorizationError(input, {isReviewer, fastPath}): string | null`.
  - `determination-row.ts`: `DETERMINATION_COLUMNS`, `type DeterminationRow`, `toRow(record, hash)`, `fromRow(row): DeterminationRecord`.
  - `day-zero.ts`: `sourceLabel(source)`, `suggestDayZero(segments, created): {date, source} | null`.
  - `safety-net.ts`: `changedFields(changelog): string[]`, `statusChanged(fields)`, `contentChanged(fields)`, `TransitionOption {id, name, toName, toCategory}`, `pickReopenTransition(options)`, `safetyNetComment({reopened, state}): string`.
  - `gate.ts`: `GATE_MODULE_KEY = 'nightround-gate'`, `WorkflowBundle {statuses, workflows}`, `WorkflowUsage {otherProjects: number | null; issueTypeIds}`, `statusLookup`, `isGateRule`, `gateRule(appId, environmentId)`, `isEditable(workflow)`, `summarizeWorkflows(bundle, usage): WorkflowGate[]`, `gateTargets(bundle, summary, mode): Json[]`, `regate(bundle, workflow, rule)`, `updatePayload(bundle, workflows, rule)`, `gateStatusFrom(workflows): {state, notGatedIssueTypeIds}`.
  - `eval-summary.ts`: `p95(values)`, `summarizeEval(input): EvalReport` (no `rows` for `blind`).

- [ ] **Step 1: Add the record factory** to `apps/forge/test/factories.ts`. Add `type DeterminationRecord` to the `@nightround/contract` import, then append:

```ts
export function record(overrides: Partial<DeterminationRecord> = {}): DeterminationRecord {
  return {
    id: 'rec-1',
    issueKey: 'NRT-1',
    outcome: 'COMPLAINT',
    allegationQuote: 'the alarm went off three times',
    categories: ['performance'],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
    dayZero: '2026-11-30',
    dayZeroSource: 'Ticket created',
    rationale: null,
    reportabilityFlag: true,
    path: 'reviewer',
    triageMode: 'hybrid',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T04:00:00.000Z',
    supersedesId: null,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing determination tests** `apps/forge/test/domain/determination.test.ts`:

```ts
import { DeterminationInputSchema } from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { RULES_VERSION } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { FAST_PATH_RATIONALE, REVIEWER_REQUIRED } from '../../src/domain/copy';
import {
  authorizationError,
  buildRecord,
  checkMirror,
  daysSince,
  fastPathEligible,
  fastPathInput,
  isTriageCurrent,
  needsReopen,
  parseDeterminationProperty,
  toProperty,
  toView,
} from '../../src/domain/determination';
import { fromRow, toRow } from '../../src/domain/determination-row';
import { record, triageProperty } from '../factories';

const hash = 'a'.repeat(64);

describe('isTriageCurrent', () => {
  it('needs the same content hash and rules version', () => {
    expect(isTriageCurrent(triageProperty(), hash)).toBe(true);
    expect(isTriageCurrent(triageProperty(), 'c'.repeat(64))).toBe(false);
    expect(isTriageCurrent(triageProperty({ rulesVersion: '1.0.0' }), hash)).toBe(false);
    expect(isTriageCurrent(triageProperty({ contentHash: undefined }), hash)).toBe(false);
    expect(isTriageCurrent(null, hash)).toBe(false);
    expect(RULES_VERSION).toBe('1.1.0');
  });
});

describe('fastPathEligible (spec §6.1)', () => {
  const base = { triage: triageProperty(), current: true, hasDetermination: false };
  it('allows an unlikely, harmless, current triage, hybrid or rules only', () => {
    expect(fastPathEligible(base)).toEqual({ eligible: true, reason: '' });
    const rulesOnly = { ...base, triage: triageProperty({ mode: 'rules-only', model: null }) };
    expect(fastPathEligible(rulesOnly).eligible).toBe(true);
  });
  it('refuses with a reason in every other case', () => {
    expect(fastPathEligible({ ...base, hasDetermination: true }).eligible).toBe(false);
    expect(fastPathEligible({ ...base, triage: null }).reason).toMatch(/triage/i);
    expect(fastPathEligible({ ...base, current: false }).reason).toMatch(/out of date/);
    expect(
      fastPathEligible({ ...base, triage: triageProperty({ verdict: 'possible' }) }).eligible,
    ).toBe(false);
    expect(
      fastPathEligible({ ...base, triage: triageProperty({ harmSignal: true }) }).reason,
    ).toMatch(/harm/);
  });
});

describe('fastPathInput', () => {
  it('is a valid NOT_COMPLAINT input with day 0 on the creation date', () => {
    const input = fastPathInput('NRT-1', '2026-11-30T09:15:00.000+0700', undefined);
    expect(DeterminationInputSchema.parse(input)).toEqual(input);
    expect(input).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      path: 'fast',
      categories: [],
      ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
      rationale: FAST_PATH_RATIONALE,
    });
  });
  it("keeps the agent's edited rationale", () => {
    expect(fastPathInput('NRT-1', '2026-11-30', '  Asked for a manual. ').rationale).toBe(
      'Asked for a manual.',
    );
  });
});

describe('buildRecord and toProperty', () => {
  const meta = {
    id: 'rec-9',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T04:00:00.000Z',
    triageMode: 'rules-only' as const,
    supersedesId: 'rec-1',
  };
  it('builds the record with the reportability flag and the triage mode', () => {
    const built = buildRecord(
      {
        issueKey: 'NRT-1',
        outcome: 'COMPLAINT',
        path: 'reviewer',
        allegationQuote: ' it leaked ',
        categories: ['performance'],
        ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'NO' },
        dayZero: '2026-11-14',
        dayZeroSource: 'Mentioned in comment 10023',
      },
      meta,
    );
    expect(built).toMatchObject({
      id: 'rec-9',
      allegationQuote: 'it leaked',
      rationale: null,
      reportabilityFlag: true,
      triageMode: 'rules-only',
      supersedesId: 'rec-1',
    });
  });
  it('mirrors the record in the property, with the hash of the record', () => {
    const property = toProperty(record());
    expect(property).toEqual({
      schemaVersion: 1,
      outcome: 'COMPLAINT',
      path: 'reviewer',
      decidedBy: 'acc-reviewer',
      decidedAt: '2026-11-30T04:00:00.000Z',
      recordId: 'rec-1',
      hash: determinationHash(record()),
    });
    expect(parseDeterminationProperty(property)).toEqual(property);
    expect(parseDeterminationProperty({ outcome: 'COMPLAINT' })).toBeNull();
  });
});

describe('checkMirror (ruling R4)', () => {
  const stored = record();
  const property = toProperty(stored);
  it('is ok when the property mirrors the record of this issue', () => {
    expect(checkMirror('NRT-1', property, stored)).toBe('ok');
  });
  it('reports none, no-property, no-record and invalid', () => {
    expect(checkMirror('NRT-1', null, null)).toBe('none');
    expect(checkMirror('NRT-1', undefined, stored)).toBe('no-property');
    expect(checkMirror('NRT-1', property, null)).toBe('no-record');
    expect(checkMirror('NRT-1', { ...property, outcome: 'MAYBE' }, stored)).toBe('invalid');
  });
  it('reports a forged property: well-formed, with a hash no record has', () => {
    const forged = { ...property, hash: 'f'.repeat(64) };
    expect(checkMirror('NRT-1', forged, stored)).toBe('mismatch');
  });
  it('reports a property copied from another issue', () => {
    const foreign = record({ issueKey: 'NRT-2' });
    expect(checkMirror('NRT-1', toProperty(foreign), foreign)).toBe('mismatch');
  });
  it('reports a hand-edited outcome', () => {
    expect(checkMirror('NRT-1', { ...property, outcome: 'NOT_COMPLAINT' }, stored)).toBe(
      'mismatch',
    );
  });
  it('reopens on every state except ok and no-property', () => {
    expect(['none', 'no-record', 'mismatch', 'invalid'].every((s) => needsReopen(s as never))).toBe(
      true,
    );
    expect(needsReopen('ok')).toBe(false);
    expect(needsReopen('no-property')).toBe(false);
  });
});

describe('the SQL row (ruling R6)', () => {
  it('round-trips the record so the hash still matches', () => {
    const stored = record({ rationale: 'Because.', supersedesId: 'rec-0' });
    const row = toRow(stored, determinationHash(stored));
    expect(row.categories).toBe('["performance"]');
    expect(row.reportability_flag).toBe(1);
    const back = fromRow({ ...row, reportability_flag: '1' });
    expect(back).toEqual(stored);
    expect(determinationHash(back)).toBe(determinationHash(stored));
  });
  it('reads a false flag in any of the forms the driver returns', () => {
    const row = toRow(record({ reportabilityFlag: false }), 'x');
    for (const value of [0, '0', false]) {
      expect(fromRow({ ...row, reportability_flag: value }).reportabilityFlag).toBe(false);
    }
  });
});

describe('daysSince, toView and authorizationError', () => {
  it('counts whole days, never below zero', () => {
    expect(daysSince('2026-11-14', '2026-11-30')).toBe(16);
    expect(daysSince('2026-12-02', '2026-11-30')).toBe(0);
  });
  it('builds the view the panel shows', () => {
    expect(toView(record(), 'Riley Reviewer')).toMatchObject({
      recordId: 'rec-1',
      decidedByName: 'Riley Reviewer',
      reportabilityFlag: true,
    });
  });
  it('lets only reviewers use the full form and anyone use an eligible fast path', () => {
    const reviewerInput = { path: 'reviewer' as const };
    const fastInput = { path: 'fast' as const };
    const open = { eligible: true, reason: '' };
    const closed = { eligible: false, reason: 'Waiting for triage.' };
    expect(authorizationError(reviewerInput, { isReviewer: false, fastPath: open })).toBe(
      REVIEWER_REQUIRED,
    );
    expect(authorizationError(reviewerInput, { isReviewer: true, fastPath: closed })).toBeNull();
    expect(authorizationError(fastInput, { isReviewer: false, fastPath: open })).toBeNull();
    expect(authorizationError(fastInput, { isReviewer: true, fastPath: closed })).toBe(
      'Waiting for triage.',
    );
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run apps/forge/test/domain/determination.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 4: Implement** `apps/forge/src/domain/json.ts`:

```ts
export type Json = Record<string, unknown>;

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

`apps/forge/src/domain/copy.ts`:

```ts
// User-facing text shared by the services and the Custom UI. No imports: the UI bundles this file.

export const REVIEWER_REQUIRED = 'A complaint reviewer must decide.';

export const FAST_PATH_RATIONALE =
  'Routine request: no allegation of a device deficiency and no harm signal. Screened by Nightround triage and confirmed by the agent.';

/** The validator's message (spec §6.1). */
export const GATE_ERROR_MESSAGE =
  'A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2).';

/** Text that identifies the gate in a Jira error reply. */
export const GATE_MARKER = 'ISO 13485';
```

`apps/forge/src/domain/determination.ts`:

```ts
import {
  type DeterminationInput,
  type DeterminationProperty,
  DeterminationPropertySchema,
  type DeterminationRecord,
  DeterminationRecordSchema,
  needsReportabilityAssessment,
  SCHEMA_VERSION,
  type TriageProperty,
} from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { RULES_VERSION } from '@nightround/screening';
import { z } from 'zod';
import type { DeterminationView, MirrorState } from '../api-types';
import { FAST_PATH_RATIONALE, REVIEWER_REQUIRED } from './copy';

/** Spec §5.1 step 4: the stored triage was made on this text, with these rules. */
export function isTriageCurrent(
  triage: TriageProperty | null,
  contentHash: string,
  rulesVersion: string = RULES_VERSION,
): boolean {
  return triage !== null && triage.contentHash === contentHash && triage.rulesVersion === rulesVersion;
}

/** Spec §6.1 and ruling R12. A rules-only triage keeps the fast path open, so agents are not blocked. */
export function fastPathEligible(input: {
  triage: TriageProperty | null;
  current: boolean;
  hasDetermination: boolean;
}): { eligible: boolean; reason: string } {
  const no = (reason: string) => ({ eligible: false, reason });
  if (input.hasDetermination) return no('A determination exists. A reviewer can revise it.');
  if (!input.triage) return no('Waiting for triage.');
  if (!input.current) return no('The triage is out of date. A new triage has been queued.');
  if (input.triage.harmSignal) return no('Triage found a harm signal. A reviewer must decide.');
  if (input.triage.verdict !== 'unlikely') {
    return no('Triage suggests a possible complaint. A reviewer must decide.');
  }
  return { eligible: true, reason: '' };
}

/** The fast path records NOT_COMPLAINT, no categories, all adverse-event facts NO (ruling R12). */
export function fastPathInput(
  issueKey: string,
  created: string,
  rationale: string | undefined,
): DeterminationInput {
  return {
    issueKey,
    outcome: 'NOT_COMPLAINT',
    path: 'fast',
    categories: [],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
    dayZero: created.slice(0, 10),
    dayZeroSource: 'Ticket created',
    rationale: rationale?.trim() || FAST_PATH_RATIONALE,
  };
}

export function buildRecord(
  input: DeterminationInput,
  meta: {
    id: string;
    decidedBy: string;
    decidedAt: string;
    triageMode: 'hybrid' | 'rules-only';
    supersedesId: string | null;
  },
): DeterminationRecord {
  return DeterminationRecordSchema.parse({
    id: meta.id,
    issueKey: input.issueKey,
    outcome: input.outcome,
    allegationQuote: input.allegationQuote?.trim() || null,
    categories: input.categories,
    ae: input.ae,
    dayZero: input.dayZero,
    dayZeroSource: input.dayZeroSource,
    rationale: input.rationale?.trim() || null,
    reportabilityFlag: needsReportabilityAssessment(input),
    path: input.path,
    triageMode: meta.triageMode,
    decidedBy: meta.decidedBy,
    decidedAt: meta.decidedAt,
    supersedesId: meta.supersedesId,
  });
}

const DeterminationPropertyWriteSchema = z.strictObject(DeterminationPropertySchema.shape);

export function toProperty(record: DeterminationRecord): DeterminationProperty {
  return DeterminationPropertyWriteSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    outcome: record.outcome,
    path: record.path,
    decidedBy: record.decidedBy,
    decidedAt: record.decidedAt,
    recordId: record.id,
    hash: determinationHash(record),
  });
}

export function parseDeterminationProperty(value: unknown): DeterminationProperty | null {
  const parsed = DeterminationPropertySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Ruling R4: the property must mirror a record of this issue. A forged property (well-formed but
 * with no matching record) or one copied from another issue is a mismatch.
 */
export function checkMirror(
  issueKey: string,
  property: unknown,
  record: DeterminationRecord | null,
): MirrorState {
  if (property === null || property === undefined) return record ? 'no-property' : 'none';
  const parsed = parseDeterminationProperty(property);
  if (!parsed) return 'invalid';
  if (!record) return 'no-record';
  const same =
    record.issueKey === issueKey &&
    parsed.recordId === record.id &&
    parsed.outcome === record.outcome &&
    parsed.path === record.path &&
    parsed.decidedBy === record.decidedBy &&
    parsed.decidedAt === record.decidedAt &&
    parsed.hash === determinationHash(record);
  return same ? 'ok' : 'mismatch';
}

/**
 * The safety net reopens unless a valid record backs the ticket. 'no-property' means the record
 * exists and only the mirror is missing: the ticket was evaluated, so it is not reopened.
 */
export const needsReopen = (state: MirrorState) => state !== 'ok' && state !== 'no-property';

export function daysSince(dayZero: string, today: string): number {
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(dayZero)) / 86_400_000));
}

export function toView(record: DeterminationRecord, decidedByName: string | null): DeterminationView {
  return {
    recordId: record.id,
    outcome: record.outcome,
    path: record.path,
    decidedBy: record.decidedBy,
    decidedByName,
    decidedAt: record.decidedAt,
    allegationQuote: record.allegationQuote,
    categories: record.categories,
    ae: record.ae,
    dayZero: record.dayZero,
    dayZeroSource: record.dayZeroSource,
    rationale: record.rationale,
    reportabilityFlag: record.reportabilityFlag,
    triageMode: record.triageMode,
  };
}

/** Spec §6.1: only reviewers submit the full form; anyone may take an eligible fast path. */
export function authorizationError(
  input: Pick<DeterminationInput, 'path'>,
  context: { isReviewer: boolean; fastPath: { eligible: boolean; reason: string } },
): string | null {
  if (input.path === 'fast') return context.fastPath.eligible ? null : context.fastPath.reason;
  return context.isReviewer ? null : REVIEWER_REQUIRED;
}
```

`apps/forge/src/domain/determination-row.ts`:

```ts
import { type DeterminationRecord, DeterminationRecordSchema } from '@nightround/contract';

/** Spec §4.2 `determination` columns, in insert order. */
export const DETERMINATION_COLUMNS = [
  'id',
  'issue_key',
  'outcome',
  'allegation_quote',
  'categories',
  'ae_death',
  'ae_serious_injury',
  'ae_malfunction',
  'day_zero',
  'day_zero_source',
  'rationale',
  'reportability_flag',
  'path',
  'triage_mode',
  'decided_by',
  'decided_at',
  'supersedes_id',
  'hash',
] as const;

export type DeterminationRow = Record<(typeof DETERMINATION_COLUMNS)[number], string | number | null>;

/** Dates and times are stored as text, so the record (and its hash) survives the round trip. */
export function toRow(record: DeterminationRecord, hash: string): DeterminationRow {
  return {
    id: record.id,
    issue_key: record.issueKey,
    outcome: record.outcome,
    allegation_quote: record.allegationQuote,
    categories: JSON.stringify(record.categories),
    ae_death: record.ae.death,
    ae_serious_injury: record.ae.seriousInjury,
    ae_malfunction: record.ae.malfunction,
    day_zero: record.dayZero,
    day_zero_source: record.dayZeroSource,
    rationale: record.rationale,
    reportability_flag: record.reportabilityFlag ? 1 : 0,
    path: record.path,
    triage_mode: record.triageMode,
    decided_by: record.decidedBy,
    decided_at: record.decidedAt,
    supersedes_id: record.supersedesId,
    hash,
  };
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
const flag = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true';

export function fromRow(row: Record<string, unknown>): DeterminationRecord {
  return DeterminationRecordSchema.parse({
    id: String(row.id),
    issueKey: String(row.issue_key),
    outcome: row.outcome,
    allegationQuote: text(row.allegation_quote),
    categories: JSON.parse(String(row.categories)),
    ae: {
      death: row.ae_death,
      seriousInjury: row.ae_serious_injury,
      malfunction: row.ae_malfunction,
    },
    dayZero: String(row.day_zero),
    dayZeroSource: String(row.day_zero_source),
    rationale: text(row.rationale),
    reportabilityFlag: flag(row.reportability_flag),
    path: row.path,
    triageMode: row.triage_mode,
    decidedBy: String(row.decided_by),
    decidedAt: String(row.decided_at),
    supersedesId: text(row.supersedes_id),
  });
}
```

Run: `npx vitest run apps/forge/test/domain/determination.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing tests for day 0, the safety net and the report.** `apps/forge/test/domain/day-zero.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { sourceLabel, suggestDayZero } from '../../src/domain/day-zero';

const created = '2026-11-30T09:15:00.000+0700';

describe('suggestDayZero (spec §6.1)', () => {
  it('suggests the earliest earlier date the ticket mentions, with its source', () => {
    const segments = [
      { source: 'description', text: 'It has been failing since Nov 20, 2026.' },
      { source: 'comment:10023', text: 'Actually it started on 14 November 2026.' },
    ];
    expect(suggestDayZero(segments, created)).toEqual({
      date: '2026-11-14',
      source: 'Mentioned in comment 10023',
    });
  });
  it('reads ISO dates and ignores later, impossible and very old dates', () => {
    const segments = [
      {
        source: 'description',
        text: 'Order 2026-12-01, 31 February 2026, 2025-06-01, then 2026-11-28 it broke.',
      },
    ];
    expect(suggestDayZero(segments, created)).toEqual({
      date: '2026-11-28',
      source: 'Mentioned in the description',
    });
  });
  it('returns null when the ticket names no earlier date', () => {
    expect(suggestDayZero([{ source: 'summary', text: 'Pump alarm' }], created)).toBeNull();
  });
});

describe('sourceLabel', () => {
  it('names each kind of source', () => {
    expect(sourceLabel('summary')).toBe('the summary');
    expect(sourceLabel('description')).toBe('the description');
    expect(sourceLabel('comment:7')).toBe('comment 7');
  });
});
```

`apps/forge/test/domain/safety-net.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  changedFields,
  contentChanged,
  pickReopenTransition,
  safetyNetComment,
  statusChanged,
} from '../../src/domain/safety-net';

describe('changedFields', () => {
  it('reads field ids from a Jira changelog, lower-cased', () => {
    const changelog = {
      items: [
        { field: 'status', fieldId: 'status', fromString: 'Open', toString: 'Resolved' },
        { field: 'resolution', fieldId: 'resolution' },
        { field: 'Summary' },
      ],
    };
    const fields = changedFields(changelog);
    expect(fields).toEqual(['status', 'resolution', 'summary']);
    expect(statusChanged(fields)).toBe(true);
    expect(contentChanged(fields)).toBe(true);
  });
  it('is empty for a missing or broken changelog', () => {
    expect(changedFields(undefined)).toEqual([]);
    expect(changedFields({ items: 'x' })).toEqual([]);
    expect(statusChanged(['assignee'])).toBe(false);
    expect(contentChanged(['assignee'])).toBe(false);
  });
});

describe('pickReopenTransition', () => {
  const t = (id: string, toCategory: string) => ({ id, name: id, toName: id, toCategory });
  it('prefers an in-progress status, then a new one, never done', () => {
    expect(pickReopenTransition([t('a', 'done'), t('b', 'new'), t('c', 'indeterminate')])?.id).toBe(
      'c',
    );
    expect(pickReopenTransition([t('a', 'done'), t('b', 'new')])?.id).toBe('b');
    expect(pickReopenTransition([t('a', 'done')])).toBeNull();
  });
});

describe('safetyNetComment', () => {
  it('explains the reopen and cites ISO 13485 §8.2.2', () => {
    const text = safetyNetComment({ reopened: true, state: 'none' });
    expect(text).toMatch(/^Nightround reopened this request/);
    expect(text).toContain('ISO 13485 §8.2.2');
  });
  it('says when it could not reopen, and adds a sentence for a mismatch', () => {
    const text = safetyNetComment({ reopened: false, state: 'mismatch' });
    expect(text).toContain('could not reopen it');
    expect(text).toContain('does not match a record Nightround made');
  });
});
```

`apps/forge/test/domain/eval-summary.test.ts`:

```ts
import type { EvalRow } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { p95, summarizeEval } from '../../src/domain/eval-summary';

const row = (id: string, flagged: boolean): EvalRow => ({
  id,
  label: 'complaint',
  harm: false,
  scenario: 'secret scenario text',
  verdict: flagged ? 'possible' : 'unlikely',
  flagged,
  mode: 'hybrid',
  fallbackReason: null,
});

const input = (set: 'dev' | 'blind') => ({
  runId: 'r1',
  set,
  model: 'claude-haiku-5-5',
  startedAt: '2026-11-30T03:00:00.000Z',
  finishedAt: '2026-11-30T03:05:00.000Z',
  rows: [row('B07', true), row('B11', false)],
  llmCalls: 2,
  inputTokens: 900,
  outputTokens: 400,
  callMs: [1000, 3000],
});

describe('summarizeEval', () => {
  it('keeps per-case rows for a dev set', () => {
    const report = summarizeEval(input('dev'));
    expect(report.rows).toHaveLength(2);
    expect(report.metrics.recall).toBe(0.5);
    expect(report.fallbacks).toEqual({ none: 2 });
  });
  it('reports aggregates only for the blind set', () => {
    const report = summarizeEval(input('blind'));
    expect('rows' in report).toBe(false);
    const json = JSON.stringify(report);
    expect(json).not.toContain('B07');
    expect(json).not.toContain('secret scenario');
    expect(report.metrics.total).toBe(2);
  });
});

describe('p95', () => {
  it('takes the 95th percentile and is null for no data', () => {
    expect(p95([])).toBeNull();
    expect(p95(Array.from({ length: 100 }, (_, i) => i + 1))).toBe(95);
    expect(p95([5])).toBe(5);
  });
});
```

Run: `npx vitest run apps/forge/test/domain/day-zero.test.ts apps/forge/test/domain/safety-net.test.ts apps/forge/test/domain/eval-summary.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 6: Implement** `apps/forge/src/domain/day-zero.ts`:

```ts
import type { TextSegment } from '@nightround/screening';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

const PATTERNS: { re: RegExp; read: (m: RegExpExecArray) => [number, number, number] }[] = [
  {
    re: /\b(20\d{2})-(\d{2})-(\d{2})\b/g,
    read: (m) => [Number(m[1]), Number(m[2]), Number(m[3])],
  },
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MONTH},? (20\\d{2})\\b`, 'gi'),
    read: (m) => [Number(m[3]), monthNumber(m[2] ?? ''), Number(m[1])],
  },
  {
    re: new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d{2})\\b`, 'gi'),
    read: (m) => [Number(m[3]), monthNumber(m[1] ?? ''), Number(m[2])],
  },
];

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function sourceLabel(source: string): string {
  if (source === 'summary') return 'the summary';
  if (source === 'description') return 'the description';
  if (source.startsWith('comment:')) return `comment ${source.slice('comment:'.length)}`;
  return source;
}

/**
 * Spec §6.1: day 0 defaults to the creation date, but an earlier date the ticket mentions is
 * suggested. Only dates before the creation day and at most 365 days before it count.
 */
export function suggestDayZero(
  segments: TextSegment[],
  created: string,
): { date: string; source: string } | null {
  const createdDay = created.slice(0, 10);
  const oldest = new Date(Date.parse(createdDay) - 365 * 86_400_000).toISOString().slice(0, 10);
  let best: { date: string; source: string } | null = null;
  for (const segment of segments) {
    for (const { re, read } of PATTERNS) {
      re.lastIndex = 0;
      for (let m = re.exec(segment.text); m; m = re.exec(segment.text)) {
        const [year, month, day] = read(m);
        const date = isoDate(year, month, day);
        if (!date || date >= createdDay || date < oldest) continue;
        if (!best || date < best.date) {
          best = { date, source: `Mentioned in ${sourceLabel(segment.source)}` };
        }
      }
    }
  }
  return best;
}
```

`apps/forge/src/domain/safety-net.ts`:

```ts
import type { MirrorState } from '../api-types';
import { field, list } from './json';

/** Field ids changed by an avi:jira:updated:issue event, lower-cased. */
export function changedFields(changelog: unknown): string[] {
  return list(field(changelog, 'items'))
    .map((item) => String(field(item, 'fieldId') ?? field(item, 'field') ?? '').toLowerCase())
    .filter((name) => name.length > 0);
}

export const statusChanged = (fields: string[]) =>
  fields.includes('status') || fields.includes('resolution');
export const contentChanged = (fields: string[]) =>
  fields.includes('summary') || fields.includes('description');

export interface TransitionOption {
  id: string;
  name: string;
  toName: string;
  /** Jira status category key: new, indeterminate or done. */
  toCategory: string;
}

/** Ruling R13: back to an in-progress status if one is reachable, else to a new one. */
export function pickReopenTransition(options: TransitionOption[]): TransitionOption | null {
  return (
    options.find((t) => t.toCategory === 'indeterminate') ??
    options.find((t) => t.toCategory === 'new') ??
    null
  );
}

const REOPENED =
  'Nightround reopened this request because it was resolved without a valid complaint determination. Record the determination in the Complaint determination panel, then resolve it again (ISO 13485 §8.2.2).';
const NOT_REOPENED =
  'Nightround found that this request was resolved without a valid complaint determination, but could not reopen it, because no transition leads back to an open status. Reopen it, then record the determination in the Complaint determination panel (ISO 13485 §8.2.2).';
const MISMATCH = 'The determination stored on this request does not match a record Nightround made.';

export function safetyNetComment(input: { reopened: boolean; state: MirrorState }): string {
  const main = input.reopened ? REOPENED : NOT_REOPENED;
  const mismatch = ['mismatch', 'no-record', 'invalid'].includes(input.state);
  return mismatch ? `${main} ${MISMATCH}` : main;
}
```

`apps/forge/src/domain/eval-summary.ts`:

```ts
import { computeMetrics, countFallbacks, type EvalRow } from '@nightround/screening';
import type { EvalReport } from '../api-types';

export function p95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? null;
}

/** The measurement report. For the blind set it keeps aggregates only: no ids, no scenarios. */
export function summarizeEval(input: {
  runId: string;
  set: EvalReport['set'];
  model: string;
  startedAt: string;
  finishedAt: string;
  rows: EvalRow[];
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  callMs: number[];
}): EvalReport {
  const report: EvalReport = {
    runId: input.runId,
    set: input.set,
    model: input.model,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    metrics: computeMetrics(input.rows),
    fallbacks: countFallbacks(input.rows),
    llmCalls: input.llmCalls,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    p95CallMs: p95(input.callMs),
  };
  if (input.set !== 'blind') report.rows = input.rows;
  return report;
}
```

Run: `npx vitest run apps/forge/test/domain`
Expected: PASS.

- [ ] **Step 7: Write the failing gate tests** `apps/forge/test/domain/gate.test.ts`. The bundle has the shape `POST /rest/api/3/workflows` returned in S2 (status categories `TODO`, `IN_PROGRESS`, `DONE`):

```ts
import { describe, expect, it } from 'vitest';
import {
  gateRule,
  gateStatusFrom,
  gateTargets,
  isGateRule,
  regate,
  summarizeWorkflows,
  updatePayload,
  type WorkflowBundle,
  type WorkflowUsage,
} from '../../src/domain/gate';
import type { Json } from '../../src/domain/json';

const statuses = [
  { id: '1', name: 'Waiting for support', statusCategory: 'TODO', statusReference: 'r-new' },
  { id: '2', name: 'In progress', statusCategory: 'IN_PROGRESS', statusReference: 'r-prog' },
  { id: '3', name: 'Resolved', statusCategory: 'DONE', statusReference: 'r-done' },
  { id: '4', name: 'Canceled', statusCategory: 'DONE', statusReference: 'r-cancel' },
  { id: '5', name: 'Unused', statusCategory: 'TODO', statusReference: 'r-unused' },
];
const other = { ruleKey: 'system:check-permission-validator', parameters: { permissionKey: 'X' } };
const t = (id: string, to: string, validators: Json[] = []): Json => ({
  id,
  name: `to ${to}`,
  type: 'DIRECTIONAL',
  toStatusReference: to,
  validators,
});
const wf = (id: string, name: string, transitions: Json[], extra: Json = {}): Json => ({
  id,
  name,
  version: { id: `v-${id}`, versionNumber: 3 },
  scope: { type: 'GLOBAL' },
  statuses: ['r-new', 'r-prog', 'r-done', 'r-cancel'].map((statusReference) => ({ statusReference })),
  transitions,
  ...extra,
});
const rule = gateRule('app-1', 'env-1');
const fulfilment = wf('w1', 'NRT: Service Request Fulfilment workflow', [
  t('11', 'r-prog', [other]),
  t('21', 'r-done', [other]),
  t('31', 'r-cancel'),
]);
const bundle: WorkflowBundle = {
  statuses,
  workflows: [
    fulfilment,
    wf('w2', 'jira', [t('41', 'r-done')]),
    wf('w3', 'Locked', [t('51', 'r-done')], { isEditable: false }),
    wf('w4', 'Shared one', [t('61', 'r-done')]),
  ],
};
const usage = new Map<string, WorkflowUsage>([
  ['w1', { otherProjects: 0, issueTypeIds: ['10001', '10002'] }],
  ['w2', { otherProjects: 5, issueTypeIds: ['10005'] }],
  ['w3', { otherProjects: 0, issueTypeIds: ['10006'] }],
  ['w4', { otherProjects: null, issueTypeIds: ['10007'] }],
]);

describe('gateRule', () => {
  it('points at the nightround-gate extension of this app and environment', () => {
    expect(rule).toEqual({
      ruleKey: 'forge:expression-validator',
      parameters: {
        key: 'ari:cloud:ecosystem::extension/app-1/env-1/static/nightround-gate',
        config: '{}',
        disabled: 'false',
        tag: '',
      },
    });
    expect(isGateRule(rule)).toBe(true);
    expect(isGateRule(other)).toBe(false);
  });
});

describe('regate', () => {
  it('adds the gate to every transition into a Done status, Cancel included', () => {
    const transitions = regate(bundle, fulfilment, rule);
    const validators = (id: string) =>
      (transitions.find((x) => x.id === id)?.validators as Json[]) ?? [];
    expect(validators('11')).toEqual([other]);
    expect(validators('21')).toEqual([other, rule]);
    expect(validators('31')).toEqual([rule]);
  });
  it('is idempotent and removes only the gate', () => {
    const gated = { ...fulfilment, transitions: regate(bundle, fulfilment, rule) };
    expect(regate(bundle, gated, rule)).toEqual(gated.transitions);
    const removed = regate(bundle, gated, null);
    expect(removed.find((x) => x.id === '21')?.validators).toEqual([other]);
    expect(removed.find((x) => x.id === '31')?.validators).toEqual([]);
  });
});

describe('summarizeWorkflows and gateStatusFrom', () => {
  it('marks system, locked and shared workflows as not gateable', () => {
    const summary = summarizeWorkflows(bundle, usage);
    expect(summary.map((w) => [w.name, w.state])).toEqual([
      ['NRT: Service Request Fulfilment workflow', 'not-gated'],
      ['jira', 'not-editable'],
      ['Locked', 'not-editable'],
      ['Shared one', 'shared'],
    ]);
    expect(summary[0]).toMatchObject({ doneTransitions: 2, gatedTransitions: 0 });
  });
  it('reports partly-gated and gated workflows and the issue types left uncovered', () => {
    const half = { ...fulfilment, transitions: [t('21', 'r-done', [rule]), t('31', 'r-cancel')] };
    const full = { ...fulfilment, transitions: regate(bundle, fulfilment, rule) };
    const partly = summarizeWorkflows({ statuses, workflows: [half] }, usage);
    expect(partly[0]?.state).toBe('partly-gated');
    const summary = summarizeWorkflows({ ...bundle, workflows: [full, ...bundle.workflows.slice(1)] }, usage);
    expect(summary[0]?.state).toBe('gated');
    expect(gateStatusFrom(summary)).toEqual({
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10005', '10006', '10007'],
    });
    expect(gateStatusFrom(summary.slice(0, 1))).toEqual({ state: 'gated', notGatedIssueTypeIds: [] });
    expect(gateStatusFrom(summary.slice(1)).state).toBe('not-gated');
    expect(gateStatusFrom([]).state).toBe('not-gated');
  });
});

describe('gateTargets and updatePayload', () => {
  it('attaches only to editable, unshared workflows and removes from any editable one', () => {
    const summary = summarizeWorkflows(bundle, usage);
    expect(gateTargets(bundle, summary, 'attach').map((w) => w.id)).toEqual(['w1']);
    const gatedShared = wf('w4', 'Shared one', [t('61', 'r-done', [rule])]);
    const withGate = { ...bundle, workflows: [fulfilment, gatedShared] };
    const summary2 = summarizeWorkflows(withGate, usage);
    expect(gateTargets(withGate, summary2, 'remove').map((w) => w.id)).toEqual(['w4']);
  });
  it('sends the update fields and only the statuses the workflows use', () => {
    const payload = updatePayload(bundle, [fulfilment], rule);
    const workflows = payload.workflows as Json[];
    expect(Object.keys(workflows[0] ?? {}).sort()).toEqual(
      ['id', 'statuses', 'transitions', 'version'].sort(),
    );
    expect((payload.statuses as Json[]).map((s) => s.statusReference)).toEqual([
      'r-new',
      'r-prog',
      'r-done',
      'r-cancel',
    ]);
    expect((payload.statuses as Json[])[0]).toEqual({
      id: '1',
      name: 'Waiting for support',
      statusCategory: 'TODO',
      statusReference: 'r-new',
    });
  });
});
```

Run: `npx vitest run apps/forge/test/domain/gate.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 8: Implement** `apps/forge/src/domain/gate.ts`, ported from the Plan 2 probe (`apps/forge-probe/src/workflows.ts` in git history, variant a, the shape S2 proved):

```ts
import type { GateState, WorkflowGate } from '../api-types';
import { field, type Json, list } from './json';

export const GATE_MODULE_KEY = 'nightround-gate';

/** The reply of POST /rest/api/3/workflows for a project's issue types. */
export interface WorkflowBundle {
  statuses: Json[];
  workflows: Json[];
}

export interface WorkflowUsage {
  /** Projects other than this one that use the workflow; null when Jira did not say. */
  otherProjects: number | null;
  /** This project's issue types that use the workflow. */
  issueTypeIds: string[];
}

const WORKFLOW_UPDATE_FIELDS = [
  'id',
  'version',
  'statuses',
  'transitions',
  'description',
  'startPointLayout',
  'loopedTransitionContainerLayout',
];
const STATUS_FIELDS = ['id', 'name', 'statusCategory', 'statusReference', 'description'];

function pick(source: Json, keys: string[]): Json {
  const out: Json = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

export function statusLookup(bundle: WorkflowBundle) {
  const category = new Map<string, string>();
  for (const status of bundle.statuses) {
    category.set(String(status.statusReference), String(status.statusCategory));
  }
  return { category };
}

/** True for a validator rule that points at this app's `nightround-gate` module. */
export const isGateRule = (rule: unknown) =>
  String(field(rule, 'parameters', 'key') ?? '').endsWith(`/${GATE_MODULE_KEY}`);

/** Spec §6.3 step 4, the rule shape S2 proved (variant a). */
export function gateRule(appId: string, environmentId: string): Json {
  return {
    ruleKey: 'forge:expression-validator',
    parameters: {
      key: `ari:cloud:ecosystem::extension/${appId}/${environmentId}/static/${GATE_MODULE_KEY}`,
      config: '{}',
      disabled: 'false',
      tag: '',
    },
  };
}

/** Jira refuses to update the system workflow `jira` and workflows marked not editable (S2). */
export const isEditable = (workflow: Json) =>
  workflow.isEditable !== false && workflow.name !== 'jira';

const intoDone = (bundle: WorkflowBundle, transition: unknown) =>
  statusLookup(bundle).category.get(String(field(transition, 'toStatusReference'))) === 'DONE';

export function summarizeWorkflows(
  bundle: WorkflowBundle,
  usage: Map<string, WorkflowUsage>,
): WorkflowGate[] {
  return bundle.workflows.map((workflow) => {
    const id = String(workflow.id);
    const use = usage.get(id) ?? { otherProjects: null, issueTypeIds: [] };
    const done = list(workflow.transitions).filter((t) => intoDone(bundle, t));
    const gated = done.filter((t) => list(field(t, 'validators')).some(isGateRule)).length;
    let state: WorkflowGate['state'];
    if (!isEditable(workflow)) state = 'not-editable';
    else if (use.otherProjects === null || use.otherProjects > 0) state = 'shared';
    else if (gated === done.length) state = 'gated';
    else state = gated === 0 ? 'not-gated' : 'partly-gated';
    return {
      id,
      name: String(workflow.name),
      state,
      doneTransitions: done.length,
      gatedTransitions: gated,
      issueTypeIds: use.issueTypeIds,
    };
  });
}

/**
 * Attach: editable workflows no other project uses (spec §6.3 step 4). Remove: every editable
 * workflow that carries the gate, shared or not, so Remove gate always undoes an attach.
 */
export function gateTargets(
  bundle: WorkflowBundle,
  summary: WorkflowGate[],
  mode: 'attach' | 'remove',
): Json[] {
  const ids = new Set(
    summary
      .filter((w) =>
        mode === 'attach'
          ? w.state !== 'not-editable' && w.state !== 'shared'
          : w.state !== 'not-editable' && w.gatedTransitions > 0,
      )
      .map((w) => w.id),
  );
  return bundle.workflows.filter((w) => ids.has(String(w.id)));
}

/** The workflow's transitions with the gate on every transition into a Done status (none for null). */
export function regate(bundle: WorkflowBundle, workflow: Json, rule: Json | null): Json[] {
  return list(workflow.transitions).map((raw) => {
    const transition: Json = { ...(raw as Json) };
    const kept = list(transition.validators).filter((v) => !isGateRule(v));
    transition.validators = rule && intoDone(bundle, transition) ? [...kept, rule] : kept;
    return transition;
  });
}

export function updatePayload(bundle: WorkflowBundle, workflows: Json[], rule: Json | null): Json {
  const updated = workflows.map((wf) => ({
    ...pick(wf, WORKFLOW_UPDATE_FIELDS),
    transitions: regate(bundle, wf, rule),
  }));
  const used = new Set(
    updated.flatMap((wf) => list(wf.statuses).map((s) => String(field(s, 'statusReference')))),
  );
  const statuses = bundle.statuses
    .filter((s) => used.has(String(s.statusReference)))
    .map((s) => pick(s, STATUS_FIELDS));
  return { statuses, workflows: updated };
}

/** The project's gate state for the panel (spec §9): which issue types the gate does not cover. */
export function gateStatusFrom(workflows: WorkflowGate[]): {
  state: GateState;
  notGatedIssueTypeIds: string[];
} {
  const notGated = workflows.filter((w) => w.state !== 'gated');
  const anyGate = workflows.some((w) => w.state === 'gated' || w.state === 'partly-gated');
  const state: GateState =
    workflows.length > 0 && notGated.length === 0 ? 'gated' : anyGate ? 'partly-gated' : 'not-gated';
  return { state, notGatedIssueTypeIds: notGated.flatMap((w) => w.issueTypeIds) };
}
```

Run: `npx vitest run apps/forge/test/domain`
Expected: PASS.

- [ ] **Step 9: Full check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add apps/forge/src/domain/json.ts apps/forge/src/domain/copy.ts apps/forge/src/domain/determination.ts apps/forge/src/domain/determination-row.ts apps/forge/src/domain/day-zero.ts apps/forge/src/domain/safety-net.ts apps/forge/src/domain/gate.ts apps/forge/src/domain/eval-summary.ts apps/forge/test/factories.ts apps/forge/test/domain/determination.test.ts apps/forge/test/domain/day-zero.test.ts apps/forge/test/domain/safety-net.test.ts apps/forge/test/domain/gate.test.ts apps/forge/test/domain/eval-summary.test.ts
git commit -m "feat(forge): determination record and mirror check, safety net, gate payloads

checkMirror reports a forged or copied determination property as a mismatch.
The gate goes on every transition into a Done status of editable workflows no
other project uses. The blind measurement report keeps aggregates only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Ports, fakes, the triage job, the triggers and the safety net

**Files:**
- Create: `apps/forge/src/domain/jobs.ts`, `apps/forge/src/ports.ts`, `apps/forge/src/services/errors.ts`, `apps/forge/src/services/triage-job.ts`, `apps/forge/src/services/events.ts`
- Test: `apps/forge/test/fakes.ts`, `apps/forge/test/services/triage-job.test.ts`, `apps/forge/test/services/events.test.ts`, `apps/forge/test/services/errors.test.ts`

**Interfaces:**
- Consumes: everything Tasks 4 and 5 produce; `triage`, `RULES_VERSION`, `LlmClient`, `LlmRequest`, `LlmPolicy`, `TriageResult` from `@nightround/screening`.
- Produces:
  - `jobs.ts`: `TRIAGE_REASONS`, `type TriageReason`, `TriageJobSchema`, `type TriageJob {issueKey, reason, requestedAt, requestedBy}`, `EVAL_SETS`, `EvalJobSchema`, `type EvalJob {runId, set, startedBy}`.
  - `ports.ts`: `Identity`, `IssuePort`, `DeterminationStore`, `TriageCachePort`, `UsagePort`, `CountingLlm`, `LlmPort`, `SettingsPort`, `PendingPort`, `QueuePort`, `ReportPort`, `ProjectInfo`, `ApplyResult`, `GatePort`, `AppPort`, `Logger`, `Deps`.
  - `errors.ts`: `UserError`, `RateLimitError(retryAfterSeconds)`, `userParse(schema, value)`, `respond(log, what, run): Promise<Result<T>>`.
  - `triage-job.ts`: `MAX_LLM_RETRIES = 3`, `MAX_LLM_CHARS = 6000`, `type TriageOutcome`, `runTriageJob(job, deps, retryCount = 0)`.
  - `events.ts`: `IssueEventSchema`, `type IssueEvent`, `queueTriage(issueKey, reason, deps, requestedBy?)`, `onIssueCreated`, `onIssueCommented`, `onIssueUpdated`, `type SafetyNetOutcome`, `runSafetyNet(issueKey, deps)`, `verifyDetermination(issueKey, property, store, latest?)`.
  - `test/fakes.ts`: `FakeIssues`, `FakeDeterminations`, `FakeCache`, `FakeUsage`, `FakeLlm`, `FakeLlmPort`, `FakeSettings`, `FakePending`, `FakeQueue`, `FakeReports`, `FakeGates`, `MemoryLog`, `FakeClock`, `reply(overrides?)`, `fakeDeps()`.

- [ ] **Step 1: Write the job schemas** `apps/forge/src/domain/jobs.ts`:

```ts
import { z } from 'zod';
import { ISSUE_KEY_RE } from './settings';

/** Why a triage job was pushed (spec §5.1 step 4). 'stale' comes from the panel. */
export const TRIAGE_REASONS = ['created', 'commented', 'updated', 'rerun', 'stale'] as const;
export type TriageReason = (typeof TRIAGE_REASONS)[number];

export const TriageJobSchema = z.object({
  issueKey: z.string().regex(ISSUE_KEY_RE),
  reason: z.enum(TRIAGE_REASONS),
  requestedAt: z.number().int().nonnegative(),
  requestedBy: z.string().max(128).nullable(),
});
export type TriageJob = z.infer<typeof TriageJobSchema>;

export const EVAL_SETS = ['dev', 'dev2', 'blind'] as const;

export const EvalJobSchema = z.object({
  runId: z.string().min(1).max(64),
  set: z.enum(EVAL_SETS),
  startedBy: z.string().max(128),
});
export type EvalJob = z.infer<typeof EvalJobSchema>;
```

- [ ] **Step 2: Write the ports** `apps/forge/src/ports.ts`:

```ts
import type {
  DeterminationProperty,
  DeterminationRecord,
  TriageProperty,
} from '@nightround/contract';
import type { LlmClient, LlmPolicy, TriageResult } from '@nightround/screening';
import type { EvalReport, UserOption } from './api-types';
import type { IssueSnapshot } from './domain/content';
import type { WorkflowBundle, WorkflowUsage } from './domain/gate';
import type { EvalJob, TriageJob } from './domain/jobs';
import type { Json } from './domain/json';
import type { TransitionOption } from './domain/safety-net';
import type { GateRecord, Settings, Setup } from './domain/settings';

export type Identity = 'app' | 'user';

export interface IssuePort {
  /** null when the issue does not exist or the identity cannot see it. */
  read(issueKey: string, as: Identity): Promise<IssueSnapshot | null>;
  /** As the app: background triage (spec §3.2). */
  setTriage(issueKey: string, value: TriageProperty): Promise<void>;
  /** As the user: the audit trail names the decision-maker (spec §3.2). */
  setDetermination(issueKey: string, value: DeterminationProperty): Promise<void>;
  /** As the app. */
  transitions(issueKey: string): Promise<TransitionOption[]>;
  /** As the app; throws when Jira refuses. */
  transition(issueKey: string, transitionId: string): Promise<void>;
  /** As the app; `public` is Jira's `jsdPublic` in the reply. */
  addInternalComment(issueKey: string, text: string): Promise<{ id: string; public: boolean }>;
  deleteComment(issueKey: string, commentId: string): Promise<void>;
  displayName(accountId: string): Promise<string | null>;
  /** As the user. */
  findUsers(query: string): Promise<UserOption[]>;
}

/** Forge SQL `determination`, append-only (spec §4.2). */
export interface DeterminationStore {
  insert(record: DeterminationRecord, hash: string): Promise<void>;
  byId(id: string): Promise<DeterminationRecord | null>;
  /** The newest record of the issue by decidedAt, then id. */
  latestFor(issueKey: string): Promise<DeterminationRecord | null>;
}

/** Forge SQL `triage_cache` (spec §5.1 step 2). */
export interface TriageCachePort {
  /** The first row found, in the order of `policies`, for this rules version. */
  get(contentHash: string, policies: LlmPolicy[], rulesVersion: string): Promise<TriageResult | null>;
  /** Overwrites the row of (contentHash, policy). */
  put(contentHash: string, policy: LlmPolicy, result: TriageResult): Promise<void>;
}

/** Forge SQL `llm_usage` (ruling R6). */
export interface UsagePort {
  callsOn(day: string): Promise<number>;
  add(day: string, usage: { calls: number; inputTokens: number; outputTokens: number }): Promise<void>;
}

export interface CountingLlm extends LlmClient {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly callMs: number[];
}

export interface LlmPort {
  /** The NIGHTROUND_LLM_ENABLED variable. */
  flag(): string | undefined;
  /** A client on the model chooseModel picks, counting its calls and tokens. */
  create(): Promise<CountingLlm>;
  /** The model a new client would use; null when the list cannot be read. */
  model(): Promise<string | null>;
}

/** KVS `settings`, `setup` and `gate` (spec §4.4). */
export interface SettingsPort {
  settings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  setup(): Promise<Setup>;
  gates(): Promise<Record<string, GateRecord>>;
  saveGate(projectKey: string, record: GateRecord): Promise<void>;
}

/** KVS `pending:<issueKey>`: when a triage job was last requested. */
export interface PendingPort {
  get(issueKey: string): Promise<{ at: number } | null>;
  set(issueKey: string, at: number): Promise<void>;
  clear(issueKey: string): Promise<void>;
}

export interface QueuePort {
  /** One job at a time per issue (concurrency key = issue key). */
  pushTriage(job: TriageJob): Promise<void>;
  pushEval(job: EvalJob): Promise<void>;
}

/** KVS `eval:<runId>`: measurement reports, newest first. */
export interface ReportPort {
  save(report: EvalReport): Promise<void>;
  list(): Promise<EvalReport[]>;
}

export interface ProjectInfo {
  id: string;
  key: string;
  issueTypes: { id: string; name: string }[];
}

export interface ApplyResult {
  ok: boolean;
  errors: string[];
}

/** Workflow reads and writes, as the app; the gate check's test issue. */
export interface GatePort {
  /** The caller has Administer Jira (checked as the user). */
  callerIsAdmin(): Promise<boolean>;
  project(projectKey: string): Promise<ProjectInfo | null>;
  workflows(project: ProjectInfo): Promise<WorkflowBundle>;
  usage(workflowId: string, project: ProjectInfo): Promise<WorkflowUsage>;
  /** Validates, then applies POST /rest/api/3/workflows/update. */
  apply(payload: Json): Promise<ApplyResult>;
  /** Creates an issue marked as a historical seed, so triage and the safety net skip it. */
  createTestIssue(project: ProjectInfo, issueTypeId: string): Promise<string>;
  statusOf(issueKey: string): Promise<string>;
  transitionsOf(issueKey: string): Promise<TransitionOption[]>;
  move(issueKey: string, transitionId: string): Promise<void>;
  /** Tries a transition; retries once with a resolution when Jira asks for one. */
  tryTransition(issueKey: string, transitionId: string): Promise<{ status: number; message: string }>;
  /** Writes a well-formed determination property on the test issue, as the app. */
  setTestDetermination(issueKey: string): Promise<void>;
  /** true when the issue was deleted. */
  deleteIssue(issueKey: string): Promise<boolean>;
}

export interface AppPort {
  info(): { appId: string; environmentId: string; environmentType: string };
}

/** Logs carry keys, counts and reasons, never ticket text. */
export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

export interface Deps {
  issues: IssuePort;
  determinations: DeterminationStore;
  triageCache: TriageCachePort;
  usage: UsagePort;
  llm: LlmPort;
  settings: SettingsPort;
  pending: PendingPort;
  queue: QueuePort;
  reports: ReportPort;
  gates: GatePort;
  app: AppPort;
  ids: () => string;
  clock: () => Date;
  log: Logger;
}
```

- [ ] **Step 3: Write the fakes** `apps/forge/test/fakes.ts`:

```ts
import type { DeterminationProperty, DeterminationRecord, TriageProperty } from '@nightround/contract';
import type { LlmPolicy, LlmRequest, TriageResult } from '@nightround/screening';
import type { EvalReport, UserOption } from '../src/api-types';
import { GATE_ERROR_MESSAGE } from '../src/domain/copy';
import type { IssueSnapshot } from '../src/domain/content';
import type { WorkflowBundle, WorkflowUsage } from '../src/domain/gate';
import type { EvalJob, TriageJob } from '../src/domain/jobs';
import type { Json } from '../src/domain/json';
import type { TransitionOption } from '../src/domain/safety-net';
import {
  type GateRecord,
  parseSettings,
  parseSetup,
  type Settings,
  type Setup,
} from '../src/domain/settings';
import type {
  ApplyResult,
  CountingLlm,
  DeterminationStore,
  Deps,
  GatePort,
  Identity,
  IssuePort,
  LlmPort,
  Logger,
  PendingPort,
  ProjectInfo,
  QueuePort,
  ReportPort,
  SettingsPort,
  TriageCachePort,
  UsagePort,
} from '../src/ports';

export class FakeIssues implements IssuePort {
  issues = new Map<string, IssueSnapshot>();
  reads: { key: string; as: Identity }[] = [];
  triageWrites: { key: string; value: TriageProperty }[] = [];
  determinationWrites: { key: string; value: DeterminationProperty }[] = [];
  options = new Map<string, TransitionOption[]>();
  moves: { key: string; id: string }[] = [];
  failTransition = false;
  failDetermination = false;
  commentPublic = false;
  comments: { key: string; id: string; text: string; public: boolean }[] = [];
  deletedComments: { key: string; id: string }[] = [];
  names = new Map<string, string>();

  add(issue: IssueSnapshot) {
    this.issues.set(issue.key, structuredClone(issue));
  }
  async read(key: string, as: Identity) {
    this.reads.push({ key, as });
    const issue = this.issues.get(key);
    return issue ? structuredClone(issue) : null;
  }
  async setTriage(key: string, value: TriageProperty) {
    this.triageWrites.push({ key, value });
    const issue = this.issues.get(key);
    if (issue) issue.properties.triage = structuredClone(value);
  }
  async setDetermination(key: string, value: DeterminationProperty) {
    if (this.failDetermination) throw new Error('HTTP 403');
    this.determinationWrites.push({ key, value });
    const issue = this.issues.get(key);
    if (issue) issue.properties.determination = structuredClone(value);
  }
  async transitions(key: string) {
    return this.options.get(key) ?? [];
  }
  async transition(key: string, id: string) {
    if (this.failTransition) throw new Error('HTTP 400 Transition refused');
    this.moves.push({ key, id });
    const target = (this.options.get(key) ?? []).find((t) => t.id === id);
    const issue = this.issues.get(key);
    if (issue && target) issue.status = { name: target.toName, category: target.toCategory };
  }
  async addInternalComment(key: string, text: string) {
    const id = String(20000 + this.comments.length);
    this.comments.push({ key, id, text, public: this.commentPublic });
    return { id, public: this.commentPublic };
  }
  async deleteComment(key: string, id: string) {
    this.deletedComments.push({ key, id });
  }
  async displayName(accountId: string) {
    return this.names.get(accountId) ?? null;
  }
  async findUsers(query: string): Promise<UserOption[]> {
    return [...this.names]
      .filter(([, name]) => name.toLowerCase().includes(query.toLowerCase()))
      .map(([accountId, displayName]) => ({ accountId, displayName }));
  }
}

export class FakeDeterminations implements DeterminationStore {
  rows: { record: DeterminationRecord; hash: string }[] = [];
  async insert(record: DeterminationRecord, hash: string) {
    this.rows.push({ record: structuredClone(record), hash });
  }
  async byId(id: string) {
    return this.rows.find((r) => r.record.id === id)?.record ?? null;
  }
  async latestFor(issueKey: string) {
    const records = this.rows.map((r) => r.record).filter((r) => r.issueKey === issueKey);
    records.sort((a, b) =>
      a.decidedAt === b.decidedAt ? b.id.localeCompare(a.id) : b.decidedAt.localeCompare(a.decidedAt),
    );
    return records[0] ?? null;
  }
}

export class FakeCache implements TriageCachePort {
  rows = new Map<string, TriageResult>();
  async get(contentHash: string, policies: LlmPolicy[], rulesVersion: string) {
    for (const policy of policies) {
      const row = this.rows.get(`${contentHash}:${policy}`);
      if (row && row.rulesVersion === rulesVersion) return structuredClone(row);
    }
    return null;
  }
  async put(contentHash: string, policy: LlmPolicy, result: TriageResult) {
    this.rows.set(`${contentHash}:${policy}`, structuredClone(result));
  }
}

export class FakeUsage implements UsagePort {
  days = new Map<string, { calls: number; inputTokens: number; outputTokens: number }>();
  async callsOn(day: string) {
    return this.days.get(day)?.calls ?? 0;
  }
  async add(day: string, usage: { calls: number; inputTokens: number; outputTokens: number }) {
    const now = this.days.get(day) ?? { calls: 0, inputTokens: 0, outputTokens: 0 };
    this.days.set(day, {
      calls: now.calls + usage.calls,
      inputTokens: now.inputTokens + usage.inputTokens,
      outputTokens: now.outputTokens + usage.outputTokens,
    });
  }
}

/** A Haiku reply in the shape SYSTEM_PROMPT asks for. */
export function reply(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    assessment: 'unlikely',
    categories: [],
    evidence: [],
    ae: { death: 'no', serious_injury: 'no', malfunction: 'no' },
    rationale: 'A how-to question.',
    ...overrides,
  });
}

export class FakeLlm implements CountingLlm {
  readonly model = 'claude-haiku-5-5';
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  callMs: number[] = [];
  requests: LlmRequest[] = [];
  constructor(private readonly replies: (string | Error)[]) {}
  async complete(request: LlmRequest) {
    this.requests.push(request);
    this.calls += 1;
    this.inputTokens += 100;
    this.outputTokens += 50;
    this.callMs.push(1000);
    const next = this.replies.shift() ?? new Error('No reply left');
    if (next instanceof Error) throw next;
    return next;
  }
}

export class FakeLlmPort implements LlmPort {
  flagValue: string | undefined = undefined;
  created: FakeLlm[] = [];
  replies: () => (string | Error)[] = () => [reply()];
  flag() {
    return this.flagValue;
  }
  async create() {
    const llm = new FakeLlm(this.replies());
    this.created.push(llm);
    return llm;
  }
  async model() {
    return 'claude-haiku-5-5';
  }
  get calls() {
    return this.created.reduce((n, llm) => n + llm.calls, 0);
  }
}

export class FakeSettings implements SettingsPort {
  value: Settings = parseSettings({ protectedProjects: ['NRT'], reviewers: ['acc-reviewer'] });
  setupValue: Setup = parseSetup({});
  gateRecords: Record<string, GateRecord> = {};
  async settings() {
    return structuredClone(this.value);
  }
  async saveSettings(settings: Settings) {
    this.value = structuredClone(settings);
  }
  async setup() {
    return structuredClone(this.setupValue);
  }
  async gates() {
    return structuredClone(this.gateRecords);
  }
  async saveGate(projectKey: string, record: GateRecord) {
    this.gateRecords[projectKey] = structuredClone(record);
  }
}

export class FakePending implements PendingPort {
  markers = new Map<string, number>();
  async get(issueKey: string) {
    const at = this.markers.get(issueKey);
    return at === undefined ? null : { at };
  }
  async set(issueKey: string, at: number) {
    this.markers.set(issueKey, at);
  }
  async clear(issueKey: string) {
    this.markers.delete(issueKey);
  }
}

export class FakeQueue implements QueuePort {
  triage: TriageJob[] = [];
  evals: EvalJob[] = [];
  async pushTriage(job: TriageJob) {
    this.triage.push(structuredClone(job));
  }
  async pushEval(job: EvalJob) {
    this.evals.push(structuredClone(job));
  }
}

export class FakeReports implements ReportPort {
  reports: EvalReport[] = [];
  async save(report: EvalReport) {
    this.reports.unshift(structuredClone(report));
  }
  async list() {
    return structuredClone(this.reports);
  }
}

/** A JSM-like test workflow: Waiting for support → In progress → Resolved, Cancel from both. */
const cancel: TransitionOption = { id: '31', name: 'Cancel request', toName: 'Canceled', toCategory: 'done' };
const MACHINE: Record<string, TransitionOption[]> = {
  'Waiting for support': [
    { id: '11', name: 'Start work', toName: 'In progress', toCategory: 'indeterminate' },
    cancel,
  ],
  'In progress': [
    { id: '21', name: 'Resolve this issue', toName: 'Resolved', toCategory: 'done' },
    cancel,
  ],
};

export class FakeGates implements GatePort {
  admin = true;
  projects = new Map<string, ProjectInfo>([
    [
      'NRT',
      {
        id: '10000',
        key: 'NRT',
        issueTypes: [
          { id: '10001', name: 'Get IT help' },
          { id: '10005', name: 'Task' },
        ],
      },
    ],
  ]);
  bundle: WorkflowBundle = { statuses: [], workflows: [] };
  usages = new Map<string, WorkflowUsage>();
  applied: Json[] = [];
  applyResult: ApplyResult = { ok: true, errors: [] };
  gateOn = true;
  created: { key: string; issueTypeId: string }[] = [];
  status = new Map<string, string>();
  determined = new Set<string>();
  deleted: string[] = [];

  async callerIsAdmin() {
    return this.admin;
  }
  async project(projectKey: string) {
    return this.projects.get(projectKey) ?? null;
  }
  async workflows() {
    return structuredClone(this.bundle);
  }
  async usage(workflowId: string) {
    return this.usages.get(workflowId) ?? { otherProjects: null, issueTypeIds: [] };
  }
  async apply(payload: Json) {
    this.applied.push(structuredClone(payload));
    if (this.applyResult.ok) {
      const updated = payload.workflows as Json[];
      this.bundle.workflows = this.bundle.workflows.map((wf) => ({
        ...wf,
        ...updated.find((u) => u.id === wf.id),
      }));
    }
    return this.applyResult;
  }
  async createTestIssue(project: ProjectInfo, issueTypeId: string) {
    const key = `${project.key}-${900 + this.created.length}`;
    this.created.push({ key, issueTypeId });
    this.status.set(key, 'Waiting for support');
    return key;
  }
  async statusOf(issueKey: string) {
    return this.status.get(issueKey) ?? 'Unknown';
  }
  async transitionsOf(issueKey: string) {
    return MACHINE[this.status.get(issueKey) ?? ''] ?? [];
  }
  async move(issueKey: string, transitionId: string) {
    const target = (await this.transitionsOf(issueKey)).find((t) => t.id === transitionId);
    if (!target) throw new Error('No such transition');
    this.status.set(issueKey, target.toName);
  }
  async tryTransition(issueKey: string, transitionId: string) {
    const target = (await this.transitionsOf(issueKey)).find((t) => t.id === transitionId);
    if (!target) return { status: 400, message: 'No such transition' };
    if (target.toCategory === 'done' && this.gateOn && !this.determined.has(issueKey)) {
      return { status: 400, message: GATE_ERROR_MESSAGE };
    }
    this.status.set(issueKey, target.toName);
    return { status: 204, message: '' };
  }
  async setTestDetermination(issueKey: string) {
    this.determined.add(issueKey);
  }
  async deleteIssue(issueKey: string) {
    this.deleted.push(issueKey);
    return true;
  }
}

export class MemoryLog implements Logger {
  lines: { level: 'info' | 'warn'; message: string; data?: Record<string, unknown> }[] = [];
  info(message: string, data?: Record<string, unknown>) {
    this.lines.push({ level: 'info', message, data });
  }
  warn(message: string, data?: Record<string, unknown>) {
    this.lines.push({ level: 'warn', message, data });
  }
}

export class FakeClock {
  now = new Date('2026-11-30T03:00:00.000Z');
  tick(ms: number) {
    this.now = new Date(this.now.getTime() + ms);
  }
}

export function fakeDeps() {
  const fakes = {
    issues: new FakeIssues(),
    determinations: new FakeDeterminations(),
    triageCache: new FakeCache(),
    usage: new FakeUsage(),
    llm: new FakeLlmPort(),
    settings: new FakeSettings(),
    pending: new FakePending(),
    queue: new FakeQueue(),
    reports: new FakeReports(),
    gates: new FakeGates(),
    log: new MemoryLog(),
    time: new FakeClock(),
  };
  let next = 0;
  const deps: Deps = {
    issues: fakes.issues,
    determinations: fakes.determinations,
    triageCache: fakes.triageCache,
    usage: fakes.usage,
    llm: fakes.llm,
    settings: fakes.settings,
    pending: fakes.pending,
    queue: fakes.queue,
    reports: fakes.reports,
    gates: fakes.gates,
    log: fakes.log,
    app: {
      info: () => ({ appId: 'app-1', environmentId: 'env-1', environmentType: 'DEVELOPMENT' }),
    },
    ids: () => `rec-${++next}`,
    clock: () => fakes.time.now,
  };
  return { ...fakes, deps };
}
```

- [ ] **Step 4: Write the failing triage-job tests** `apps/forge/test/services/triage-job.test.ts`:

```ts
import { TriagePropertySchema } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { contentHash, issueSegments } from '../../src/domain/content';
import type { TriageJob } from '../../src/domain/jobs';
import { MAX_LLM_RETRIES, runTriageJob } from '../../src/services/triage-job';
import { triageResult, snapshot } from '../factories';
import { fakeDeps, reply } from '../fakes';

const job = (reason: TriageJob['reason'] = 'created'): TriageJob => ({
  issueKey: 'NRT-1',
  reason,
  requestedAt: Date.parse('2026-11-30T02:59:00.000Z'),
  requestedBy: null,
});

function setup() {
  const f = fakeDeps();
  f.issues.add(snapshot());
  return f;
}

describe('runTriageJob', () => {
  it('calls the LLM once, writes a current hybrid triage and counts the call', async () => {
    const f = setup();
    await f.pending.set('NRT-1', job().requestedAt);
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome).toMatchObject({ status: 'written', mode: 'hybrid', llmCalls: 1, retry: false });
    const written = f.issues.triageWrites[0]?.value;
    expect(TriagePropertySchema.parse(written)).toBeTruthy();
    expect(written?.contentHash).toBe(contentHash(issueSegments(snapshot())));
    expect(f.llm.created[0]?.requests[0]?.maxOutputTokens).toBe(1500);
    expect(await f.usage.callsOn('2026-11-30')).toBe(1);
    expect(f.triageCache.rows.size).toBe(1);
    expect(await f.pending.get('NRT-1')).toBeNull();
    expect(f.issues.reads[0]?.as).toBe('app');
  });

  it('skips projects that are not protected, historical seeds and seeding runs', async () => {
    const f = setup();
    f.settings.value.protectedProjects = [];
    expect(await runTriageJob(job(), f.deps)).toEqual({ status: 'skipped', reason: 'not-protected' });
    f.settings.value.protectedProjects = ['NRT'];
    f.issues.add(snapshot({ properties: { triage: null, determination: null, seed: { schemaVersion: 1, id: 's', historical: true } } }));
    expect(await runTriageJob(job(), f.deps)).toEqual({ status: 'skipped', reason: 'historical-seed' });
    f.issues.add(snapshot());
    f.settings.setupValue = { seedingInProgress: true };
    expect(await runTriageJob(job(), f.deps)).toEqual({ status: 'skipped', reason: 'seeding' });
    expect((await runTriageJob(job('rerun'), f.deps)).status).toBe('written');
    expect(await runTriageJob({ ...job(), issueKey: 'NRT-404' }, f.deps)).toEqual({
      status: 'skipped',
      reason: 'not-found',
    });
  });

  it('does nothing when the stored triage is current (updated event, same text)', async () => {
    const f = setup();
    await runTriageJob(job(), f.deps);
    const outcome = await runTriageJob(job('updated'), f.deps);
    expect(outcome).toEqual({ status: 'current' });
    expect(f.llm.calls).toBe(1);
  });

  it('reuses a cached row without calling the LLM', async () => {
    const f = setup();
    const hash = contentHash(issueSegments(snapshot()));
    await f.triageCache.put(hash, 'always', triageResult({ verdict: 'unlikely' }));
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome).toMatchObject({ status: 'written', cached: true, llmCalls: 0 });
    expect(f.llm.calls).toBe(0);
  });

  it('Re-run triage ignores the cache and overwrites the row', async () => {
    const f = setup();
    const hash = contentHash(issueSegments(snapshot()));
    await f.triageCache.put(hash, 'always', triageResult({ rationale: 'old row' }));
    const outcome = await runTriageJob(job('rerun'), f.deps);
    expect(outcome).toMatchObject({ cached: false, llmCalls: 1 });
    expect(f.triageCache.rows.get(`${hash}:always`)?.rationale).toBe('A how-to question.');
  });

  it('falls back to rules only at the daily cap or with the kill switch, and caches neither', async () => {
    const f = setup();
    f.settings.value.dailyLlmCap = 2;
    await f.usage.add('2026-11-30', { calls: 2, inputTokens: 0, outputTokens: 0 });
    const capped = await runTriageJob(job(), f.deps);
    expect(capped).toMatchObject({ mode: 'rules-only', fallbackReason: 'no-llm', llmCalls: 0 });
    expect(f.triageCache.rows.size).toBe(0);
    const g = setup();
    g.llm.flagValue = 'false';
    expect(await runTriageJob(job(), g.deps)).toMatchObject({ fallbackReason: 'no-llm' });
    expect(g.llm.created).toHaveLength(0);
  });

  it('writes a rules-only triage on an LLM error and asks for a retry, three times at most', async () => {
    const f = setup();
    f.llm.replies = () => [new Error('timeout')];
    await f.pending.set('NRT-1', job().requestedAt);
    const first = await runTriageJob(job(), f.deps, 0);
    expect(first).toMatchObject({ mode: 'rules-only', fallbackReason: 'llm-error', retry: true });
    expect(f.issues.triageWrites).toHaveLength(1);
    expect(await f.pending.get('NRT-1')).not.toBeNull();
    const retried = await runTriageJob(job(), f.deps, 1);
    expect(retried).toMatchObject({ status: 'written', retry: true });
    const last = await runTriageJob(job(), f.deps, MAX_LLM_RETRIES);
    expect(last).toMatchObject({ retry: false });
    expect(await f.pending.get('NRT-1')).toBeNull();
    f.llm.replies = () => [reply()];
    expect(await runTriageJob(job(), f.deps, 1)).toMatchObject({ mode: 'hybrid' });
  });

  it('keeps a pending marker that a newer request set while the job ran', async () => {
    const f = setup();
    await f.pending.set('NRT-1', f.time.now.getTime() + 5000);
    await runTriageJob(job(), f.deps);
    expect(await f.pending.get('NRT-1')).not.toBeNull();
  });

  it('writes a valid property for a ticket with 150 comments and many UDIs', async () => {
    const f = fakeDeps();
    const udis = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`).join(' ');
    f.issues.add(
      snapshot({
        description: `Codes ${udis} (01)09520000123451(10)2406A`,
        comments: Array.from({ length: 150 }, (_, i) => ({
          id: String(30000 + i),
          text: `Update ${i}: the sensor failed again.`,
          created: '2026-11-30T10:00:00.000+0700',
          nightround: false,
        })),
      }),
    );
    f.llm.replies = () => [
      reply({
        assessment: 'likely',
        categories: ['reliability'],
        evidence: [{ quote: 'the sensor failed again', source: 'comment:30000' }],
      }),
    ];
    await runTriageJob(job(), f.deps);
    const written = f.issues.triageWrites[0]?.value;
    expect(TriagePropertySchema.safeParse(written).success).toBe(true);
    expect(written?.udis).toHaveLength(5);
    expect(written?.udis[0]?.valid).toBe(true);
  });
});
```

Run: `npx vitest run apps/forge/test/services/triage-job.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 5: Implement** `apps/forge/src/services/errors.ts`:

```ts
import type { z } from 'zod';
import type { Result } from '../api-types';
import type { Logger } from '../ports';

/** An error whose message the user may see. */
export class UserError extends Error {}

/** Jira answered 429; the job is retried after the Retry-After value (spec §9). */
export class RateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`Jira rate limit; retry after ${retryAfterSeconds} s`);
  }
}

export function userParse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new UserError(parsed.error.issues.map((issue) => issue.message).join(' '));
}

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Runs a resolver call and turns errors into a message the UI can show. */
export async function respond<T>(
  log: Logger,
  what: string,
  run: () => Promise<T>,
): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    if (error instanceof RateLimitError) {
      return { ok: false, error: 'Jira is busy. Try again in a minute.' };
    }
    log.warn(`${what} failed`, { error: message(error) });
    return {
      ok: false,
      error: 'Something went wrong. Try again. If it keeps failing, an admin can check the app logs.',
    };
  }
}
```

`apps/forge/src/services/triage-job.ts`:

```ts
import { RULES_VERSION, type TriageResult, triage } from '@nightround/screening';
import { llmAllowed, utcDay } from '../domain/budget';
import { cachePoliciesFor, isCacheable } from '../domain/cache';
import { contentHash, fullText, issueSegments, yearOf } from '../domain/content';
import { isTriageCurrent } from '../domain/determination';
import { contractIdentifiers } from '../domain/identifiers';
import type { TriageJob } from '../domain/jobs';
import { isHistoricalSeed, isProtected } from '../domain/settings';
import { buildTriageProperty, parseTriageProperty } from '../domain/triage-property';
import type { CountingLlm, Deps } from '../ports';

/** Spec §9: an LLM error is retried up to three times. */
export const MAX_LLM_RETRIES = 3;
/** Spec §5.1 step 1: only the part sent to the LLM is truncated. */
export const MAX_LLM_CHARS = 6000;

export type TriageOutcome =
  | { status: 'skipped'; reason: 'not-found' | 'not-protected' | 'historical-seed' | 'seeding' }
  | { status: 'current' }
  | {
      status: 'written';
      mode: 'hybrid' | 'rules-only';
      fallbackReason: TriageResult['fallbackReason'];
      cached: boolean;
      llmCalls: number;
      retry: boolean;
    };

/** Clears the pending marker unless a newer request set it after this job started. */
async function clearPending(deps: Deps, issueKey: string, started: Date) {
  const marker = await deps.pending.get(issueKey);
  if (marker && marker.at <= started.getTime()) await deps.pending.clear(issueKey);
}

/**
 * The triage consumer (spec §5.1, live path, llmPolicy 'always'). It reads the ticket as the app,
 * so the content hash it stores is the one the panel computes (ruling R7). A retry or a Re-run
 * skips the "already current" check and the cache.
 */
export async function runTriageJob(
  job: TriageJob,
  deps: Deps,
  retryCount = 0,
): Promise<TriageOutcome> {
  const started = deps.clock();
  const issue = await deps.issues.read(job.issueKey, 'app');
  if (!issue) return { status: 'skipped', reason: 'not-found' };
  const settings = await deps.settings.settings();
  if (!isProtected(settings, issue.projectKey)) return { status: 'skipped', reason: 'not-protected' };
  if (isHistoricalSeed(issue.properties.seed)) {
    return { status: 'skipped', reason: 'historical-seed' };
  }
  if (job.reason !== 'rerun' && (await deps.settings.setup()).seedingInProgress) {
    return { status: 'skipped', reason: 'seeding' };
  }

  const force = job.reason === 'rerun' || retryCount > 0;
  const segments = issueSegments(issue);
  const hash = contentHash(segments);
  if (!force && isTriageCurrent(parseTriageProperty(issue.properties.triage), hash)) {
    await clearPending(deps, issue.key, started);
    return { status: 'current' };
  }

  let result = force
    ? null
    : await deps.triageCache.get(hash, cachePoliciesFor('always'), RULES_VERSION);
  const cached = result !== null;
  let llm: CountingLlm | null = null;
  if (!result) {
    const day = utcDay(started);
    const allowed = llmAllowed({
      flag: deps.llm.flag(),
      usedToday: await deps.usage.callsOn(day),
      cap: settings.dailyLlmCap,
    });
    llm = allowed.allowed ? await deps.llm.create() : null;
    result = await triage(segments, { llm, llmPolicy: 'always', maxLlmChars: MAX_LLM_CHARS });
    if (llm && llm.calls > 0) {
      await deps.usage.add(day, {
        calls: llm.calls,
        inputTokens: llm.inputTokens,
        outputTokens: llm.outputTokens,
      });
    }
    if (isCacheable(result)) await deps.triageCache.put(hash, 'always', result);
  }

  const ids = contractIdentifiers(fullText(segments), yearOf(issue.created, started.getUTCFullYear()));
  const property = buildTriageProperty(result, ids, hash, deps.clock().toISOString());
  await deps.issues.setTriage(issue.key, property);
  const retry = result.fallbackReason === 'llm-error' && retryCount < MAX_LLM_RETRIES;
  if (!retry) await clearPending(deps, issue.key, started);
  const llmCalls = llm?.calls ?? 0;
  deps.log.info('triage written', {
    issueKey: issue.key,
    reason: job.reason,
    mode: result.mode,
    fallbackReason: result.fallbackReason,
    cached,
    llmCalls,
    retry,
  });
  return {
    status: 'written',
    mode: result.mode,
    fallbackReason: result.fallbackReason,
    cached,
    llmCalls,
    retry,
  };
}
```

Run: `npx vitest run apps/forge/test/services/triage-job.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing event and safety-net tests** `apps/forge/test/services/events.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { toProperty } from '../../src/domain/determination';
import type { TransitionOption } from '../../src/domain/safety-net';
import {
  onIssueCommented,
  onIssueCreated,
  onIssueUpdated,
  runSafetyNet,
  verifyDetermination,
} from '../../src/services/events';
import { record, snapshot } from '../factories';
import { fakeDeps } from '../fakes';

const reopen: TransitionOption[] = [
  { id: '41', name: 'Reopen', toName: 'Waiting for support', toCategory: 'new' },
  { id: '51', name: 'Back to work', toName: 'In progress', toCategory: 'indeterminate' },
  { id: '61', name: 'Close', toName: 'Closed', toCategory: 'done' },
];
const resolved = snapshot({ status: { name: 'Resolved', category: 'done' } });
const statusEvent = {
  issue: { key: 'NRT-1' },
  changelog: { items: [{ field: 'status', fieldId: 'status' }, { field: 'resolution', fieldId: 'resolution' }] },
};

function setup(issue = resolved) {
  const f = fakeDeps();
  f.issues.add(issue);
  f.issues.options.set('NRT-1', reopen);
  return f;
}

describe('triggers', () => {
  it('queue a triage job for a new ticket or comment in a protected project', async () => {
    const f = setup(snapshot());
    expect(await onIssueCreated({ issue: { key: 'NRT-1' } }, f.deps)).toBe(true);
    expect(await onIssueCommented({ issue: { key: 'NRT-1' } }, f.deps)).toBe(true);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['created', 'commented']);
    expect(await f.pending.get('NRT-1')).toEqual({ at: f.time.now.getTime() });
  });
  it('skip other projects, events the app caused, and seeding runs', async () => {
    const f = setup(snapshot());
    expect(await onIssueCreated({ issue: { key: 'CORV-1' } }, f.deps)).toBe(false);
    expect(await onIssueCreated({ issue: { key: 'NRT-1' }, selfGenerated: true }, f.deps)).toBe(false);
    f.settings.setupValue = { seedingInProgress: true };
    expect(await onIssueCreated({ issue: { key: 'NRT-1' } }, f.deps)).toBe(false);
    expect(f.queue.triage).toHaveLength(0);
  });
  it('re-triage on a summary or description edit only', async () => {
    const f = setup(snapshot());
    const edit = (field: string) => ({ issue: { key: 'NRT-1' }, changelog: { items: [{ field, fieldId: field }] } });
    expect((await onIssueUpdated(edit('assignee'), f.deps)).queued).toBe(false);
    expect((await onIssueUpdated(edit('description'), f.deps)).queued).toBe(true);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['updated']);
  });
});

describe('the safety net', () => {
  it('reopens a ticket resolved without a determination, into an in-progress status', async () => {
    const f = setup();
    const { safetyNet } = await onIssueUpdated(statusEvent, f.deps);
    expect(safetyNet).toEqual({
      action: 'reopened',
      state: 'none',
      transition: 'Back to work',
      deletedPublicComment: false,
    });
    expect(f.issues.moves).toEqual([{ key: 'NRT-1', id: '51' }]);
    expect(f.issues.comments[0]?.text).toMatch(/^Nightround reopened this request/);
  });

  it('leaves a ticket with a valid determination alone', async () => {
    const stored = record();
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: toProperty(stored), seed: null },
      }),
    );
    await f.determinations.insert(stored, 'h');
    expect(await runSafetyNet('NRT-1', f.deps)).toEqual({ action: 'none', state: 'ok' });
    expect(f.issues.moves).toHaveLength(0);
  });

  it('reopens a ticket whose property was forged: well-formed, no record', async () => {
    const forged = toProperty(record({ id: 'made-up' }));
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: forged, seed: null },
      }),
    );
    const outcome = await runSafetyNet('NRT-1', f.deps);
    expect(outcome).toMatchObject({ action: 'reopened', state: 'no-record' });
    expect(f.issues.comments[0]?.text).toContain('does not match a record Nightround made');
  });

  it("reopens a ticket carrying another ticket's determination", async () => {
    const foreign = record({ issueKey: 'NRT-2' });
    const f = setup(
      snapshot({
        status: { name: 'Resolved', category: 'done' },
        properties: { triage: null, determination: toProperty(foreign), seed: null },
      }),
    );
    await f.determinations.insert(foreign, 'h');
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({ action: 'reopened', state: 'mismatch' });
  });

  it('deletes the comment at once if Jira made it public', async () => {
    const f = setup();
    f.issues.commentPublic = true;
    const outcome = await runSafetyNet('NRT-1', f.deps);
    expect(outcome).toMatchObject({ deletedPublicComment: true });
    expect(f.issues.deletedComments).toEqual([{ key: 'NRT-1', id: '20000' }]);
    expect(f.log.lines.some((l) => l.level === 'warn' && /public/.test(l.message))).toBe(true);
  });

  it('says so when it cannot reopen', async () => {
    const f = setup();
    f.issues.options.set('NRT-1', [reopen[2] as TransitionOption]);
    expect(await runSafetyNet('NRT-1', f.deps)).toMatchObject({ action: 'not-reopened', transition: null });
    expect(f.issues.comments[0]?.text).toContain('could not reopen it');
    const g = setup();
    g.issues.failTransition = true;
    expect(await runSafetyNet('NRT-1', g.deps)).toMatchObject({ action: 'not-reopened', transition: 'Back to work' });
  });

  it('skips open tickets, historical seeds and unprotected projects', async () => {
    expect(await runSafetyNet('NRT-1', setup(snapshot()).deps)).toEqual({
      action: 'skipped',
      reason: 'not-done',
    });
    const seed = { schemaVersion: 1, id: 's', historical: true };
    const f = setup(snapshot({ status: { name: 'Resolved', category: 'done' }, properties: { triage: null, determination: null, seed } }));
    expect(await runSafetyNet('NRT-1', f.deps)).toEqual({ action: 'skipped', reason: 'historical-seed' });
    expect(await runSafetyNet('CORV-1', f.deps)).toEqual({ action: 'skipped', reason: 'not-protected' });
  });
});

describe('verifyDetermination', () => {
  it('flags a property that mirrors a superseded record', async () => {
    const f = fakeDeps();
    const old = record();
    const newer = record({ id: 'rec-2', decidedAt: '2026-11-30T05:00:00.000Z', supersedesId: 'rec-1' });
    await f.determinations.insert(old, 'h1');
    await f.determinations.insert(newer, 'h2');
    expect(await verifyDetermination('NRT-1', toProperty(old), f.determinations)).toBe('mismatch');
    expect(await verifyDetermination('NRT-1', toProperty(newer), f.determinations)).toBe('ok');
    expect(await verifyDetermination('NRT-1', null, f.determinations)).toBe('no-property');
  });
});
```

Run: `npx vitest run apps/forge/test/services/events.test.ts`
Expected: FAIL, `../../src/services/events` does not exist.

- [ ] **Step 7: Implement** `apps/forge/src/services/events.ts`:

```ts
import type { DeterminationRecord } from '@nightround/contract';
import { z } from 'zod';
import type { MirrorState } from '../api-types';
import { checkMirror, needsReopen, parseDeterminationProperty } from '../domain/determination';
import type { TriageReason } from '../domain/jobs';
import {
  changedFields,
  contentChanged,
  pickReopenTransition,
  safetyNetComment,
  statusChanged,
} from '../domain/safety-net';
import { ISSUE_KEY_RE, isHistoricalSeed, isProtected, projectKeyOf } from '../domain/settings';
import type { DeterminationStore, Deps } from '../ports';

/** The part of a Jira product event Nightround reads. Everything else passes through unread. */
export const IssueEventSchema = z.looseObject({
  issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }),
  changelog: z.unknown().optional(),
  selfGenerated: z.boolean().optional(),
});
export type IssueEvent = z.infer<typeof IssueEventSchema>;

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Pushes a triage job and marks it pending, unless the project is not protected or seeding runs. */
export async function queueTriage(
  issueKey: string,
  reason: TriageReason,
  deps: Deps,
  requestedBy: string | null = null,
): Promise<boolean> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, projectKeyOf(issueKey))) return false;
  if (reason !== 'rerun' && (await deps.settings.setup()).seedingInProgress) return false;
  const at = deps.clock().getTime();
  await deps.pending.set(issueKey, at);
  await deps.queue.pushTriage({ issueKey, reason, requestedAt: at, requestedBy });
  return true;
}

export async function onIssueCreated(event: IssueEvent, deps: Deps): Promise<boolean> {
  if (event.selfGenerated) return false;
  return queueTriage(event.issue.key, 'created', deps);
}

export async function onIssueCommented(event: IssueEvent, deps: Deps): Promise<boolean> {
  if (event.selfGenerated) return false;
  return queueTriage(event.issue.key, 'commented', deps);
}

export async function onIssueUpdated(
  event: IssueEvent,
  deps: Deps,
): Promise<{ safetyNet: SafetyNetOutcome | null; queued: boolean }> {
  if (event.selfGenerated) return { safetyNet: null, queued: false };
  const fields = changedFields(event.changelog);
  const safetyNet = statusChanged(fields) ? await runSafetyNet(event.issue.key, deps) : null;
  const queued = contentChanged(fields) ? await queueTriage(event.issue.key, 'updated', deps) : false;
  return { safetyNet, queued };
}

/**
 * Ruling R4: compares the property with the record it names and with the issue's newest record.
 * Pass `latest` when the caller already read it.
 */
export async function verifyDetermination(
  issueKey: string,
  property: unknown,
  store: DeterminationStore,
  latest?: DeterminationRecord | null,
): Promise<MirrorState> {
  const newest = latest === undefined ? await store.latestFor(issueKey) : latest;
  const parsed = parseDeterminationProperty(property);
  const named = parsed && parsed.recordId !== newest?.id ? await store.byId(parsed.recordId) : newest;
  const state = checkMirror(issueKey, property, named);
  if (state === 'ok' && newest && named && newest.id !== named.id) return 'mismatch';
  return state;
}

export type SafetyNetOutcome =
  | {
      action: 'skipped';
      reason: 'not-protected' | 'seeding' | 'not-found' | 'not-done' | 'historical-seed';
    }
  | { action: 'none'; state: MirrorState }
  | {
      action: 'reopened' | 'not-reopened';
      state: MirrorState;
      transition: string | null;
      deletedPublicComment: boolean;
    };

/**
 * Spec §9: a ticket in a Done status without a valid determination goes back to an open status,
 * as the app, with an internal comment. Covers workflows the gate could not reach (not editable,
 * shared) and properties the gate accepted but no record backs (Review Focus 3).
 */
export async function runSafetyNet(issueKey: string, deps: Deps): Promise<SafetyNetOutcome> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, projectKeyOf(issueKey))) {
    return { action: 'skipped', reason: 'not-protected' };
  }
  if ((await deps.settings.setup()).seedingInProgress) return { action: 'skipped', reason: 'seeding' };
  const issue = await deps.issues.read(issueKey, 'app');
  if (!issue) return { action: 'skipped', reason: 'not-found' };
  if (issue.status.category !== 'done') return { action: 'skipped', reason: 'not-done' };
  if (isHistoricalSeed(issue.properties.seed)) {
    return { action: 'skipped', reason: 'historical-seed' };
  }

  const state = await verifyDetermination(issue.key, issue.properties.determination, deps.determinations);
  if (!needsReopen(state)) return { action: 'none', state };

  const target = pickReopenTransition(await deps.issues.transitions(issue.key));
  let reopened = false;
  if (target) {
    try {
      await deps.issues.transition(issue.key, target.id);
      reopened = true;
    } catch (error) {
      deps.log.warn('safety net could not reopen', {
        issueKey: issue.key,
        transition: target.name,
        error: message(error),
      });
    }
  }

  let deletedPublicComment = false;
  try {
    const comment = await deps.issues.addInternalComment(
      issue.key,
      safetyNetComment({ reopened, state }),
    );
    if (comment.public) {
      // Review Focus 4: the explanation must never reach the customer.
      await deps.issues.deleteComment(issue.key, comment.id);
      deletedPublicComment = true;
      deps.log.warn('safety net comment came back public and was deleted', { issueKey: issue.key });
    }
  } catch (error) {
    deps.log.warn('safety net could not comment', { issueKey: issue.key, error: message(error) });
  }

  deps.log.info('safety net', { issueKey: issue.key, state, reopened });
  return {
    action: reopened ? 'reopened' : 'not-reopened',
    state,
    transition: target?.name ?? null,
    deletedPublicComment,
  };
}
```

- [ ] **Step 8: Write the error-envelope test** `apps/forge/test/services/errors.test.ts`:

```ts
import { DeterminationInputSchema } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { RateLimitError, respond, UserError, userParse } from '../../src/services/errors';
import { MemoryLog } from '../fakes';

describe('respond', () => {
  it('wraps data and turns known errors into messages', async () => {
    const log = new MemoryLog();
    expect(await respond(log, 'x', async () => 1)).toEqual({ ok: true, data: 1 });
    expect(
      await respond(log, 'x', async () => {
        throw new UserError('A complaint reviewer must decide.');
      }),
    ).toEqual({ ok: false, error: 'A complaint reviewer must decide.' });
    expect(
      await respond(log, 'x', async () => {
        throw new RateLimitError(30);
      }),
    ).toEqual({ ok: false, error: 'Jira is busy. Try again in a minute.' });
    expect(log.lines).toHaveLength(0);
  });
  it('hides other errors from the user and logs them', async () => {
    const log = new MemoryLog();
    const result = await respond(log, 'submit', async () => {
      throw new Error('HTTP 500 boom');
    });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('boom');
    expect(log.lines[0]).toMatchObject({ level: 'warn', message: 'submit failed' });
  });
});

describe('userParse', () => {
  it("throws the schema's messages as a UserError", () => {
    expect(() =>
      userParse(DeterminationInputSchema, {
        issueKey: 'NRT-1',
        outcome: 'NOT_COMPLAINT',
        path: 'reviewer',
        categories: [],
        ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
        dayZero: '2026-11-30',
        dayZeroSource: 'Ticket created',
      }),
    ).toThrow('A rationale is required when the request is not a complaint.');
  });
});
```

Run: `npx vitest run apps/forge/test/services`
Expected: PASS.

- [ ] **Step 9: Full check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add apps/forge/src/domain/jobs.ts apps/forge/src/ports.ts apps/forge/src/services/errors.ts apps/forge/src/services/triage-job.ts apps/forge/src/services/events.ts apps/forge/test/fakes.ts apps/forge/test/services/triage-job.test.ts apps/forge/test/services/events.test.ts apps/forge/test/services/errors.test.ts
git commit -m "feat(forge): triage job, triggers and the safety net against in-memory fakes

The consumer reads as the app, honours the cache rule, the daily cap and the
kill switch, and retries an LLM error three times. The safety net reopens a
resolved ticket whose determination is missing, forged or foreign, and deletes
its own comment if Jira made it public.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Services for the panel, the admin page and the measurement

**Files:**
- Create: `apps/forge/src/services/panel.ts`, `apps/forge/src/services/admin.ts`, `apps/forge/src/services/eval-run.ts`
- Test: `apps/forge/test/services/panel.test.ts`, `apps/forge/test/services/admin.test.ts`, `apps/forge/test/services/eval-run.test.ts`

**Interfaces:**
- Consumes: Task 6's `Deps`, `queueTriage`, `verifyDetermination`, `runTriageJob`, `UserError`, `userParse`, fakes; Task 5's domain functions; Task 4's `PanelState` and friends.
- Produces:
  - `panel.ts`: `PENDING_WINDOW_MS = 120000`, `PanelContext {issueKey, accountId}`, `getPanelState(ctx, deps): Promise<PanelState>`, `requestRetriage(ctx, deps): Promise<PanelState>`, `submitDetermination(ctx, payload: unknown, deps): Promise<PanelState>`.
  - `admin.ts`: `MAX_WALK_STEPS = 8`, `getAdminState(deps)`, `saveSettings(ctx, input, deps)`, `findUsers(query, deps)`, `gateStatus(projectKey, deps)`, `changeGate(projectKey, mode, deps)`, `checkGate(projectKey, workflowId, deps)`, `startEval(set, ctx, deps)`, `evalReports(deps)`.
  - `eval-run.ts`: `runEvalJob(job, cases, deps): Promise<EvalReport>`.

- [ ] **Step 1: Write the failing panel tests** `apps/forge/test/services/panel.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { contentHash, issueSegments } from '../../src/domain/content';
import { REVIEWER_REQUIRED } from '../../src/domain/copy';
import {
  getPanelState,
  PENDING_WINDOW_MS,
  requestRetriage,
  submitDetermination,
} from '../../src/services/panel';
import { runTriageJob } from '../../src/services/triage-job';
import { snapshot, triageProperty } from '../factories';
import { fakeDeps } from '../fakes';

const agent = { issueKey: 'NRT-1', accountId: 'acc-agent' };
const reviewer = { issueKey: 'NRT-1', accountId: 'acc-reviewer' };
const current = () => contentHash(issueSegments(snapshot()));

function withTriage(overrides = {}) {
  const f = fakeDeps();
  f.issues.add(
    snapshot({
      properties: {
        triage: triageProperty({ contentHash: current(), ...overrides }),
        determination: null,
        seed: null,
      },
    }),
  );
  return f;
}

const complaint = {
  path: 'reviewer',
  outcome: 'COMPLAINT',
  allegationQuote: 'alarm went off three times',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'UNKNOWN', malfunction: 'YES' },
  dayZero: '2026-11-28',
  dayZeroSource: 'Mentioned in comment 10023',
};

describe('getPanelState', () => {
  it('reads as the app and agrees with the consumer on the content hash (Review Focus 1)', async () => {
    const f = fakeDeps();
    f.issues.add(snapshot());
    await runTriageJob(
      { issueKey: 'NRT-1', reason: 'created', requestedAt: 0, requestedBy: null },
      f.deps,
    );
    const state = await getPanelState(agent, f.deps);
    expect(state.triageCurrent).toBe(true);
    expect(f.queue.triage).toHaveLength(0);
    expect(f.issues.reads.every((r) => r.as === 'app')).toBe(true);
  });

  it('hides the fast path on a stale triage and queues one job per two minutes (Review Focus 2)', async () => {
    const f = withTriage({ contentHash: 'c'.repeat(64) });
    const first = await getPanelState(agent, f.deps);
    expect(first).toMatchObject({ triageCurrent: false, pending: true });
    expect(first.fastPath.eligible).toBe(false);
    await getPanelState(agent, f.deps);
    expect(f.queue.triage.map((j) => j.reason)).toEqual(['stale']);
    f.time.tick(PENDING_WINDOW_MS + 1000);
    await getPanelState(agent, f.deps);
    expect(f.queue.triage).toHaveLength(2);
  });

  it('offers the fast path on a current, unlikely, harmless triage', async () => {
    const state = await getPanelState(agent, withTriage().deps);
    expect(state.fastPath).toEqual({ eligible: true, reason: '' });
    expect(state).toMatchObject({ protectedProject: true, canReview: false, mirror: 'none' });
    expect(state.llm).toEqual({ enabled: true, usedToday: 0, cap: 300 });
  });

  it('prefills the form from the triage and suggests an earlier day 0', async () => {
    const f = fakeDeps();
    f.issues.add(
      snapshot({
        description: 'It started on 14 November 2026, the alarm went off three times.',
        properties: {
          triage: triageProperty({
            verdict: 'possible',
            ae: null,
            categories: ['performance'],
            evidence: [{ quote: 'the alarm went off three times', source: 'description' }],
          }),
          determination: null,
          seed: null,
        },
      }),
    );
    const { form } = await getPanelState(reviewer, f.deps);
    expect(form).toMatchObject({
      allegationQuote: 'the alarm went off three times',
      categories: ['performance'],
      ae: { death: 'UNKNOWN', seriousInjury: 'UNKNOWN', malfunction: 'UNKNOWN' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
      suggestedDayZero: { date: '2026-11-14', source: 'Mentioned in the description' },
    });
  });

  it('queues nothing outside protected projects and reports the gate state', async () => {
    const f = withTriage({ contentHash: 'c'.repeat(64) });
    f.settings.value.protectedProjects = [];
    const state = await getPanelState(agent, f.deps);
    expect(state.protectedProject).toBe(false);
    expect(f.queue.triage).toHaveLength(0);
    expect(state.gateActive).toBeNull();
    f.settings.gateRecords.NRT = {
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10001'],
      checkedAt: '2026-11-30T03:00:00.000Z',
    };
    expect((await getPanelState(agent, f.deps)).gateActive).toBe(false);
  });
});

describe('submitDetermination', () => {
  it('records a fast-path NOT_COMPLAINT as the user, mirrored in the property', async () => {
    const f = withTriage({ mode: 'rules-only', model: null });
    const state = await submitDetermination(agent, { path: 'fast' }, f.deps);
    expect(state.mirror).toBe('ok');
    expect(state.determination).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      path: 'fast',
      decidedBy: 'acc-agent',
      triageMode: 'rules-only',
    });
    expect(f.determinations.rows).toHaveLength(1);
    expect(f.issues.determinationWrites[0]?.value.recordId).toBe('rec-1');
  });

  it('refuses the fast path on a stale triage and after a determination exists', async () => {
    const stale = withTriage({ contentHash: 'c'.repeat(64) });
    await expect(submitDetermination(agent, { path: 'fast' }, stale.deps)).rejects.toThrow(
      /out of date/,
    );
    const f = withTriage();
    await submitDetermination(agent, { path: 'fast' }, f.deps);
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /A determination exists/,
    );
  });

  it('lets only reviewers submit the full form', async () => {
    const f = withTriage({ verdict: 'possible' });
    await expect(submitDetermination(agent, complaint, f.deps)).rejects.toThrow(REVIEWER_REQUIRED);
    const state = await submitDetermination(reviewer, complaint, f.deps);
    expect(state.determination).toMatchObject({ outcome: 'COMPLAINT', reportabilityFlag: true });
  });

  it('records a revision that supersedes the previous record', async () => {
    const f = withTriage({ verdict: 'possible' });
    await submitDetermination(reviewer, complaint, f.deps);
    f.time.tick(60_000);
    const revised = { ...complaint, outcome: 'NOT_COMPLAINT', rationale: 'Asked about setup only.' };
    const state = await submitDetermination(reviewer, revised, f.deps);
    expect(f.determinations.rows[1]?.record.supersedesId).toBe('rec-1');
    expect(state).toMatchObject({ mirror: 'ok', determination: { recordId: 'rec-2' } });
  });

  it('returns the schema message for an incomplete form', async () => {
    const f = withTriage({ verdict: 'possible' });
    await expect(
      submitDetermination(reviewer, { ...complaint, categories: [] }, f.deps),
    ).rejects.toThrow('Pick at least one deficiency category.');
  });

  it('keeps the record and says so when the property cannot be written', async () => {
    const f = withTriage();
    f.issues.failDetermination = true;
    await expect(submitDetermination(agent, { path: 'fast' }, f.deps)).rejects.toThrow(
      /could not write it to the request/,
    );
    expect(f.determinations.rows).toHaveLength(1);
    f.issues.failDetermination = false;
    expect((await getPanelState(agent, f.deps)).mirror).toBe('no-property');
  });
});

describe('requestRetriage', () => {
  it('queues a rerun with the requester, once per two minutes', async () => {
    const f = withTriage();
    const state = await requestRetriage(agent, f.deps);
    expect(state.pending).toBe(true);
    expect(f.queue.triage[0]).toMatchObject({ reason: 'rerun', requestedBy: 'acc-agent' });
    await expect(requestRetriage(agent, f.deps)).rejects.toThrow(/already running/);
  });
});
```

Run: `npx vitest run apps/forge/test/services/panel.test.ts`
Expected: FAIL, `../../src/services/panel` does not exist.

- [ ] **Step 2: Implement** `apps/forge/src/services/panel.ts`:

```ts
import {
  type DeterminationRecord,
  DeterminationInputSchema,
  type TriageProperty,
} from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import type { TextSegment } from '@nightround/screening';
import { z } from 'zod';
import type { DeterminationForm, PanelState } from '../api-types';
import { llmEnabled, utcDay } from '../domain/budget';
import { contentHash, type IssueSnapshot, issueSegments } from '../domain/content';
import { suggestDayZero } from '../domain/day-zero';
import {
  authorizationError,
  buildRecord,
  fastPathEligible,
  fastPathInput,
  isTriageCurrent,
  toProperty,
  toView,
} from '../domain/determination';
import { gateActiveFor, isHistoricalSeed, isProtected, isReviewer } from '../domain/settings';
import { parseTriageProperty } from '../domain/triage-property';
import type { Deps } from '../ports';
import { UserError, userParse } from './errors';
import { queueTriage, verifyDetermination } from './events';

/** Review Focus 2: at most one queued re-triage per issue in this window, however often the panel loads. */
export const PENDING_WINDOW_MS = 120_000;

export interface PanelContext {
  issueKey: string;
  accountId: string;
}

const FastPayloadSchema = z.object({ path: z.literal('fast'), rationale: z.string().max(2000).optional() });

/** Ruling R7: read as the app, the view the consumer hashed. */
async function readIssue(ctx: PanelContext, deps: Deps): Promise<IssueSnapshot> {
  const issue = await deps.issues.read(ctx.issueKey, 'app');
  if (!issue) throw new UserError('Nightround cannot read this request.');
  return issue;
}

function formDefaults(
  issue: IssueSnapshot,
  segments: TextSegment[],
  triage: TriageProperty | null,
  latest: DeterminationRecord | null,
): DeterminationForm {
  const suggestedDayZero = suggestDayZero(segments, issue.created);
  if (latest) {
    return {
      allegationQuote: latest.allegationQuote ?? '',
      categories: latest.categories,
      ae: latest.ae,
      dayZero: latest.dayZero,
      dayZeroSource: latest.dayZeroSource,
      rationale: latest.rationale ?? '',
      suggestedDayZero,
    };
  }
  return {
    allegationQuote: triage?.evidence[0]?.quote ?? '',
    categories: triage?.categories ?? [],
    ae: triage?.ae ?? { death: 'UNKNOWN', seriousInjury: 'UNKNOWN', malfunction: 'UNKNOWN' },
    dayZero: issue.created.slice(0, 10),
    dayZeroSource: 'Ticket created',
    rationale: '',
    suggestedDayZero,
  };
}

export async function getPanelState(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  const settings = await deps.settings.settings();
  const gates = await deps.settings.gates();
  const now = deps.clock();
  const today = utcDay(now);
  const protectedProject = isProtected(settings, issue.projectKey);
  const segments = issueSegments(issue);
  const triage = parseTriageProperty(issue.properties.triage);
  const triageCurrent = isTriageCurrent(triage, contentHash(segments));

  const marker = await deps.pending.get(issue.key);
  let pending = marker !== null && now.getTime() - marker.at < PENDING_WINDOW_MS;
  if (protectedProject && !triageCurrent && !pending && !isHistoricalSeed(issue.properties.seed)) {
    // Spec §5.1 step 4: a stale triage queues a re-triage; the fast path stays hidden meanwhile.
    pending = await queueTriage(issue.key, 'stale', deps);
  }

  const latest = await deps.determinations.latestFor(issue.key);
  const mirror = await verifyDetermination(
    issue.key,
    issue.properties.determination,
    deps.determinations,
    latest,
  );
  const hasDetermination = latest !== null || issue.properties.determination != null;
  return {
    issueKey: issue.key,
    protectedProject,
    status: issue.status,
    triage,
    triageCurrent,
    pending,
    determination: latest ? toView(latest, await deps.issues.displayName(latest.decidedBy)) : null,
    mirror,
    fastPath: fastPathEligible({ triage, current: triageCurrent, hasDetermination }),
    canReview: isReviewer(settings, ctx.accountId),
    form: formDefaults(issue, segments, triage, latest),
    gateActive: gateActiveFor(gates, issue.projectKey, issue.issueTypeId),
    llm: {
      enabled: llmEnabled(deps.llm.flag()),
      usedToday: await deps.usage.callsOn(today),
      cap: settings.dailyLlmCap,
    },
    today,
  };
}

/** The "Re-run triage" button: bypasses the cache (spec §5.1 step 2). */
export async function requestRetriage(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  if (!isProtected(await deps.settings.settings(), issue.projectKey)) {
    throw new UserError('Nightround is not active for this project.');
  }
  const marker = await deps.pending.get(issue.key);
  if (marker && deps.clock().getTime() - marker.at < PENDING_WINDOW_MS) {
    throw new UserError('A triage is already running for this request.');
  }
  await queueTriage(issue.key, 'rerun', deps, ctx.accountId);
  return getPanelState(ctx, deps);
}

/**
 * Records a determination: the SQL record first (the source of truth), then the property as the
 * user (spec §3.2). The server decides the fast path again; the UI's view is not trusted.
 */
export async function submitDetermination(
  ctx: PanelContext,
  payload: unknown,
  deps: Deps,
): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  const settings = await deps.settings.settings();
  if (!isProtected(settings, issue.projectKey)) {
    throw new UserError('Nightround is not active for this project.');
  }
  const isFast = (payload as { path?: unknown } | null)?.path === 'fast';
  const raw = isFast
    ? fastPathInput(issue.key, issue.created, userParse(FastPayloadSchema, payload).rationale)
    : { ...(payload as object), issueKey: issue.key, path: 'reviewer' };
  const input = userParse(DeterminationInputSchema, raw);

  const triage = parseTriageProperty(issue.properties.triage);
  const current = isTriageCurrent(triage, contentHash(issueSegments(issue)));
  const latest = await deps.determinations.latestFor(issue.key);
  const fastPath = fastPathEligible({
    triage,
    current,
    hasDetermination: latest !== null || issue.properties.determination != null,
  });
  const denied = authorizationError(input, {
    isReviewer: isReviewer(settings, ctx.accountId),
    fastPath,
  });
  if (denied) throw new UserError(denied);

  const record = buildRecord(input, {
    id: deps.ids(),
    decidedBy: ctx.accountId,
    decidedAt: deps.clock().toISOString(),
    triageMode: triage?.mode ?? 'rules-only',
    supersedesId: latest?.id ?? null,
  });
  await deps.determinations.insert(record, determinationHash(record));
  try {
    await deps.issues.setDetermination(issue.key, toProperty(record));
  } catch (error) {
    deps.log.warn('determination property not written', {
      issueKey: issue.key,
      recordId: record.id,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 300),
    });
    throw new UserError(
      'The determination was saved, but Nightround could not write it to the request. You may lack permission to edit it. A reviewer who can edit the request can record it again.',
    );
  }
  deps.log.info('determination recorded', {
    issueKey: issue.key,
    outcome: record.outcome,
    path: record.path,
    triageMode: record.triageMode,
  });
  return getPanelState(ctx, deps);
}
```

Run: `npx vitest run apps/forge/test/services/panel.test.ts`
Expected: PASS.

- [ ] **Step 3: Write the failing admin and measurement tests** `apps/forge/test/services/admin.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { gateRule, isGateRule } from '../../src/domain/gate';
import type { Json } from '../../src/domain/json';
import {
  changeGate,
  checkGate,
  findUsers,
  gateStatus,
  getAdminState,
  saveSettings,
  startEval,
} from '../../src/services/admin';
import { fakeDeps } from '../fakes';

const admin = { accountId: 'acc-admin' };
const t = (id: string, to: string, validators: Json[] = []): Json => ({
  id,
  name: `to ${to}`,
  toStatusReference: to,
  validators,
});
const statuses = [
  { id: '1', name: 'Waiting for support', statusCategory: 'TODO', statusReference: 'r-new' },
  { id: '3', name: 'Resolved', statusCategory: 'DONE', statusReference: 'r-done' },
  { id: '4', name: 'Canceled', statusCategory: 'DONE', statusReference: 'r-cancel' },
];
const workflow = (id: string, name: string): Json => ({
  id,
  name,
  version: { id: `v-${id}`, versionNumber: 1 },
  statuses: statuses.map((s) => ({ statusReference: s.statusReference })),
  transitions: [t('21', 'r-done'), t('31', 'r-cancel')],
});

function setup() {
  const f = fakeDeps();
  f.gates.bundle = {
    statuses,
    workflows: [workflow('w1', 'NRT: Service Request Fulfilment workflow'), workflow('w2', 'jira')],
  };
  f.gates.usages.set('w1', { otherProjects: 0, issueTypeIds: ['10001'] });
  f.gates.usages.set('w2', { otherProjects: 3, issueTypeIds: ['10005'] });
  return f;
}

describe('admin access', () => {
  it('refuses anyone who is not a Jira admin', async () => {
    const f = setup();
    f.gates.admin = false;
    await expect(getAdminState(f.deps)).rejects.toThrow(/Only Jira admins/);
    await expect(changeGate('NRT', 'attach', f.deps)).rejects.toThrow(/Only Jira admins/);
  });
});

describe('settings', () => {
  it('shows reviewers by name, usage, the model and the environment', async () => {
    const f = setup();
    f.issues.names.set('acc-reviewer', 'Riley Reviewer');
    const state = await getAdminState(f.deps);
    expect(state.settings.reviewers).toEqual([
      { accountId: 'acc-reviewer', displayName: 'Riley Reviewer' },
    ]);
    expect(state).toMatchObject({
      development: true,
      llm: { enabled: true, usedToday: 0, cap: 300, model: 'claude-haiku-5-5' },
    });
  });
  it('normalizes keys, checks projects exist and defaults the reviewer list to the caller', async () => {
    const f = setup();
    const state = await saveSettings(
      admin,
      { protectedProjects: [' nrt '], reviewers: [], dailyLlmCap: 150 },
      f.deps,
    );
    expect(f.settings.value).toEqual({
      protectedProjects: ['NRT'],
      reviewers: ['acc-admin'],
      dailyLlmCap: 150,
    });
    expect(state.llm.cap).toBe(150);
    await expect(
      saveSettings(admin, { protectedProjects: ['NOPE'], reviewers: [], dailyLlmCap: 1 }, f.deps),
    ).rejects.toThrow('Project NOPE was not found.');
  });
  it('searches users with at least two characters', async () => {
    const f = setup();
    f.issues.names.set('acc-1', 'Riley Reviewer');
    expect(await findUsers('r', f.deps)).toEqual([]);
    expect(await findUsers('ril', f.deps)).toEqual([
      { accountId: 'acc-1', displayName: 'Riley Reviewer' },
    ]);
  });
});

describe('the gate', () => {
  it('attaches to the editable, unshared workflow and records the status', async () => {
    const f = setup();
    const change = await changeGate('NRT', 'attach', f.deps);
    expect(change.changed).toEqual(['NRT: Service Request Fulfilment workflow']);
    expect(change.skipped).toEqual(['jira (not-editable)']);
    const sent = (f.gates.applied[0]?.workflows as Json[])[0];
    const validators = (sent?.transitions as Json[]).map((x) => x.validators);
    expect(validators).toEqual([[gateRule('app-1', 'env-1')], [gateRule('app-1', 'env-1')]]);
    expect(change.status.state).toBe('partly-gated');
    expect(f.settings.gateRecords.NRT).toMatchObject({
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10005'],
    });
  });
  it('removes the gate it attached', async () => {
    const f = setup();
    await changeGate('NRT', 'attach', f.deps);
    const change = await changeGate('NRT', 'remove', f.deps);
    const sent = (f.gates.applied[1]?.workflows as Json[])[0];
    expect((sent?.transitions as Json[]).every((x) => !(x.validators as Json[]).some(isGateRule))).toBe(
      true,
    );
    expect(change.status.state).toBe('not-gated');
  });
  it('reports Jira validation errors and changes nothing', async () => {
    const f = setup();
    f.gates.applyResult = { ok: false, errors: ['INVALID_TRANSITION'] };
    const change = await changeGate('NRT', 'attach', f.deps);
    expect(change).toMatchObject({ changed: [], errors: ['INVALID_TRANSITION'] });
    expect(change.status.state).toBe('not-gated');
  });
  it('reads the status of an unknown project as an error', async () => {
    await expect(gateStatus('NOPE', setup().deps)).rejects.toThrow('Project NOPE was not found.');
  });
});

describe('checkGate', () => {
  it('walks every Done transition it can reach, Cancel included, then passes with a determination', async () => {
    const f = setup();
    const check = await checkGate('NRT', 'w1', f.deps);
    expect(check.attempts.map((a) => [a.from, a.transition, a.blockedByGate])).toEqual([
      ['Waiting for support', 'Cancel request', true],
      ['In progress', 'Resolve this issue', true],
      ['In progress', 'Cancel request', true],
    ]);
    expect(check).toMatchObject({ leaked: false, passedWithDetermination: true, deleted: true });
    expect(f.gates.created[0]).toEqual({ key: 'NRT-900', issueTypeId: '10001' });
  });
  it('reports a leak when a Done transition goes through without a determination', async () => {
    const f = setup();
    f.gates.gateOn = false;
    const check = await checkGate('NRT', 'w1', f.deps);
    expect(check).toMatchObject({ leaked: true, passedWithDetermination: null, deleted: true });
    expect(check.attempts).toHaveLength(1);
  });
  it('refuses a workflow the project does not use', async () => {
    await expect(checkGate('NRT', 'w9', setup().deps)).rejects.toThrow(/not used by this project/);
  });
});

describe('startEval', () => {
  it('queues a measurement in development only, with the LLM on', async () => {
    const f = setup();
    expect(await startEval('dev', admin, f.deps)).toEqual({ runId: 'rec-1' });
    expect(f.queue.evals).toEqual([{ runId: 'rec-1', set: 'dev', startedBy: 'acc-admin' }]);
    f.llm.flagValue = 'off';
    await expect(startEval('dev', admin, f.deps)).rejects.toThrow(/switched off/);
    const g = setup();
    g.deps.app = { info: () => ({ appId: 'a', environmentId: 'e', environmentType: 'PRODUCTION' }) };
    await expect(startEval('blind', admin, g.deps)).rejects.toThrow(/development environment/);
  });
});
```

`apps/forge/test/services/eval-run.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { runEvalJob } from '../../src/services/eval-run';
import { fakeDeps, reply } from '../fakes';

const cases = [
  {
    id: 'D1',
    label: 'complaint' as const,
    harm: false,
    scenario: 'leak',
    segments: [{ source: 'description', text: 'The cartridge leaked twice this week.' }],
  },
  {
    id: 'D2',
    label: 'not_complaint' as const,
    harm: false,
    scenario: 'how-to',
    segments: [{ source: 'description', text: 'How do I change the alarm volume?' }],
  },
];

describe('runEvalJob', () => {
  it('measures the live path, records usage and saves the report', async () => {
    const f = fakeDeps();
    f.llm.replies = () => [
      reply({
        assessment: 'likely',
        categories: ['quality'],
        evidence: [{ quote: 'The cartridge leaked twice', source: 'description' }],
      }),
      reply(),
    ];
    const report = await runEvalJob({ runId: 'r1', set: 'dev', startedBy: 'acc' }, cases, f.deps);
    expect(report.metrics).toMatchObject({ total: 2, complaints: 1, tp: 1 });
    expect(report.fallbacks).toEqual({ none: 2 });
    expect(report.llmCalls).toBe(2);
    expect(report.rows).toHaveLength(2);
    expect(await f.usage.callsOn('2026-11-30')).toBe(2);
    expect(f.reports.reports[0]?.runId).toBe('r1');
  });
  it('keeps no rows for the blind set', async () => {
    const f = fakeDeps();
    f.llm.replies = () => [reply(), reply()];
    const report = await runEvalJob({ runId: 'r2', set: 'blind', startedBy: 'acc' }, cases, f.deps);
    expect(report.rows).toBeUndefined();
    expect(JSON.stringify(f.reports.reports)).not.toContain('D1');
  });
});
```

Run: `npx vitest run apps/forge/test/services/admin.test.ts apps/forge/test/services/eval-run.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 4: Implement** `apps/forge/src/services/admin.ts`:

```ts
import { z } from 'zod';
import type {
  AdminState,
  BlockCheck,
  GateChange,
  ProjectGate,
  UserOption,
  WorkflowGate,
} from '../api-types';
import { llmEnabled, utcDay } from '../domain/budget';
import { GATE_MARKER } from '../domain/copy';
import {
  gateRule,
  gateStatusFrom,
  gateTargets,
  summarizeWorkflows,
  updatePayload,
  type WorkflowBundle,
} from '../domain/gate';
import { EVAL_SETS } from '../domain/jobs';
import { PROJECT_KEY_RE } from '../domain/settings';
import type { Deps, ProjectInfo } from '../ports';
import { UserError, userParse } from './errors';

/** The S2 block check walks at most this many statuses. */
export const MAX_WALK_STEPS = 8;

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

async function requireAdmin(deps: Deps) {
  if (!(await deps.gates.callerIsAdmin())) {
    throw new UserError('Only Jira admins can change the Nightround setup.');
  }
}

export async function getAdminState(deps: Deps): Promise<AdminState> {
  await requireAdmin(deps);
  const settings = await deps.settings.settings();
  const reviewers = await Promise.all(
    settings.reviewers.map(async (accountId) => ({
      accountId,
      displayName: await deps.issues.displayName(accountId),
    })),
  );
  return {
    settings: {
      protectedProjects: settings.protectedProjects,
      reviewers,
      dailyLlmCap: settings.dailyLlmCap,
    },
    llm: {
      enabled: llmEnabled(deps.llm.flag()),
      usedToday: await deps.usage.callsOn(utcDay(deps.clock())),
      cap: settings.dailyLlmCap,
      model: await deps.llm.model(),
    },
    development: deps.app.info().environmentType === 'DEVELOPMENT',
    gates: await deps.settings.gates(),
  };
}

const SettingsInputSchema = z.object({
  protectedProjects: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(PROJECT_KEY_RE, 'A project key is 2 to 10 capital letters, digits or underscores.'),
    )
    .max(20),
  reviewers: z.array(z.string().min(1).max(128)).max(100),
  dailyLlmCap: z.number().int().min(0).max(10000),
});

/** Spec §6.3: the reviewer list defaults to the person saving the setup. */
export async function saveSettings(
  ctx: { accountId: string },
  input: unknown,
  deps: Deps,
): Promise<AdminState> {
  await requireAdmin(deps);
  const parsed = userParse(SettingsInputSchema, input);
  const projects = [...new Set(parsed.protectedProjects)];
  for (const key of projects) {
    if (!(await deps.gates.project(key))) throw new UserError(`Project ${key} was not found.`);
  }
  const reviewers = [...new Set(parsed.reviewers)];
  await deps.settings.saveSettings({
    protectedProjects: projects,
    reviewers: reviewers.length > 0 ? reviewers : [ctx.accountId],
    dailyLlmCap: parsed.dailyLlmCap,
  });
  deps.log.info('settings saved', { projects: projects.length, reviewers: reviewers.length });
  return getAdminState(deps);
}

export async function findUsers(query: string, deps: Deps): Promise<UserOption[]> {
  await requireAdmin(deps);
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2) return [];
  return (await deps.issues.findUsers(trimmed)).slice(0, 10);
}

async function readGate(
  projectKey: string,
  deps: Deps,
): Promise<{ project: ProjectInfo; bundle: WorkflowBundle; summary: WorkflowGate[] }> {
  const project = await deps.gates.project(projectKey);
  if (!project) throw new UserError(`Project ${projectKey} was not found.`);
  const bundle = await deps.gates.workflows(project);
  const usage = new Map(
    await Promise.all(
      bundle.workflows.map(
        async (wf) => [String(wf.id), await deps.gates.usage(String(wf.id), project)] as const,
      ),
    ),
  );
  return { project, bundle, summary: summarizeWorkflows(bundle, usage) };
}

async function recordStatus(
  project: ProjectInfo,
  summary: WorkflowGate[],
  deps: Deps,
): Promise<ProjectGate> {
  const checkedAt = deps.clock().toISOString();
  const { state, notGatedIssueTypeIds } = gateStatusFrom(summary);
  await deps.settings.saveGate(project.key, { state, notGatedIssueTypeIds, checkedAt });
  return { projectKey: project.key, state, workflows: summary, issueTypes: project.issueTypes, checkedAt };
}

export async function gateStatus(projectKey: string, deps: Deps): Promise<ProjectGate> {
  await requireAdmin(deps);
  const { project, summary } = await readGate(projectKey, deps);
  return recordStatus(project, summary, deps);
}

/**
 * Spec §6.3 step 4: attach puts the gate on every Done transition of the project's editable,
 * unshared workflows; remove takes it off every editable workflow that has it.
 */
export async function changeGate(
  projectKey: string,
  mode: 'attach' | 'remove',
  deps: Deps,
): Promise<GateChange> {
  await requireAdmin(deps);
  const { bundle, summary } = await readGate(projectKey, deps);
  const targets = gateTargets(bundle, summary, mode);
  const targetIds = new Set(targets.map((wf) => String(wf.id)));
  const skipped = summary.filter((w) => !targetIds.has(w.id)).map((w) => `${w.name} (${w.state})`);
  let errors: string[] = [];
  if (targets.length > 0) {
    const { appId, environmentId } = deps.app.info();
    const rule = mode === 'attach' ? gateRule(appId, environmentId) : null;
    errors = (await deps.gates.apply(updatePayload(bundle, targets, rule))).errors;
  }
  const after = await readGate(projectKey, deps);
  const status = await recordStatus(after.project, after.summary, deps);
  deps.log.info(`gate ${mode}`, { projectKey, workflows: targets.length, errors: errors.length });
  return {
    projectKey,
    changed: errors.length === 0 ? targets.map((wf) => String(wf.name)) : [],
    skipped,
    errors,
    status,
  };
}

/**
 * The S2 block check on a test issue of one workflow: every Done transition the walk reaches,
 * "Cancel request" included, must be refused by the gate; then a determination lets it through.
 * The test issue is marked as a historical seed and deleted at the end.
 */
export async function checkGate(
  projectKey: string,
  workflowId: string,
  deps: Deps,
): Promise<BlockCheck> {
  await requireAdmin(deps);
  const { project, summary } = await readGate(projectKey, deps);
  const workflow = summary.find((w) => w.id === workflowId);
  if (!workflow) throw new UserError('That workflow is not used by this project.');
  const issueTypeId = workflow.issueTypeIds[0];
  if (!issueTypeId) throw new UserError('No issue type of this project uses that workflow.');
  const result: BlockCheck = {
    projectKey,
    workflowId,
    workflowName: workflow.name,
    issueTypeId,
    issueKey: null,
    attempts: [],
    leaked: false,
    passedWithDetermination: null,
    deleted: false,
    error: null,
  };
  const ok = (status: number) => status >= 200 && status < 300;
  try {
    const key = await deps.gates.createTestIssue(project, issueTypeId);
    result.issueKey = key;
    const visited = new Set<string>();
    for (let step = 0; step < MAX_WALK_STEPS && !result.leaked; step++) {
      const from = await deps.gates.statusOf(key);
      visited.add(from);
      const options = await deps.gates.transitionsOf(key);
      for (const option of options.filter((o) => o.toCategory === 'done')) {
        const reply = await deps.gates.tryTransition(key, option.id);
        result.attempts.push({
          from,
          transition: option.name,
          to: option.toName,
          httpStatus: reply.status,
          blockedByGate: reply.message.includes(GATE_MARKER),
          message: reply.message.slice(0, 300),
        });
        if (ok(reply.status)) {
          result.leaked = true;
          break;
        }
      }
      const next = options.find((o) => o.toCategory !== 'done' && !visited.has(o.toName));
      if (!next || result.leaked) break;
      await deps.gates.move(key, next.id);
    }
    if (!result.leaked) {
      const done = (await deps.gates.transitionsOf(key)).find((o) => o.toCategory === 'done');
      if (done) {
        await deps.gates.setTestDetermination(key);
        result.passedWithDetermination = ok((await deps.gates.tryTransition(key, done.id)).status);
      }
    }
  } catch (error) {
    result.error = message(error);
  } finally {
    if (result.issueKey) {
      result.deleted = await deps.gates.deleteIssue(result.issueKey).catch(() => false);
    }
  }
  deps.log.info('gate check', {
    projectKey,
    workflowId,
    attempts: result.attempts.length,
    leaked: result.leaked,
  });
  return result;
}

/** Ruling R9: the live LLM measurement, development only. */
export async function startEval(
  set: unknown,
  ctx: { accountId: string },
  deps: Deps,
): Promise<{ runId: string }> {
  await requireAdmin(deps);
  const which = userParse(z.enum(EVAL_SETS), set);
  if (deps.app.info().environmentType !== 'DEVELOPMENT') {
    throw new UserError('Measurement runs only in the development environment.');
  }
  if (!llmEnabled(deps.llm.flag())) {
    throw new UserError('The LLM is switched off (NIGHTROUND_LLM_ENABLED).');
  }
  const runId = deps.ids();
  await deps.queue.pushEval({ runId, set: which, startedBy: ctx.accountId });
  return { runId };
}

export async function evalReports(deps: Deps) {
  await requireAdmin(deps);
  return deps.reports.list();
}
```

`apps/forge/src/services/eval-run.ts`:

```ts
import { type EvalCase, runEval } from '@nightround/screening';
import type { EvalReport } from '../api-types';
import { utcDay } from '../domain/budget';
import { summarizeEval } from '../domain/eval-summary';
import type { EvalJob } from '../domain/jobs';
import type { Deps } from '../ports';

/**
 * Plan 1 handoff: measure the live path with runEval(cases, {llm, llmPolicy: 'always'}) and
 * count fallback reasons. Not capped, but every call is recorded in llm_usage.
 */
export async function runEvalJob(
  job: EvalJob,
  cases: EvalCase[],
  deps: Pick<Deps, 'llm' | 'usage' | 'reports' | 'clock' | 'log'>,
): Promise<EvalReport> {
  const startedAt = deps.clock();
  const llm = await deps.llm.create();
  const { rows } = await runEval(cases, { llm, llmPolicy: 'always' });
  await deps.usage.add(utcDay(startedAt), {
    calls: llm.calls,
    inputTokens: llm.inputTokens,
    outputTokens: llm.outputTokens,
  });
  const report = summarizeEval({
    runId: job.runId,
    set: job.set,
    model: llm.model,
    startedAt: startedAt.toISOString(),
    finishedAt: deps.clock().toISOString(),
    rows,
    llmCalls: llm.calls,
    inputTokens: llm.inputTokens,
    outputTokens: llm.outputTokens,
    callMs: llm.callMs,
  });
  await deps.reports.save(report);
  deps.log.info('eval finished', {
    runId: job.runId,
    set: job.set,
    total: report.metrics.total,
    llmCalls: llm.calls,
  });
  return report;
}
```

Run: `npx vitest run apps/forge/test/services`
Expected: PASS.

- [ ] **Step 5: Full check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add apps/forge/src/services/panel.ts apps/forge/src/services/admin.ts apps/forge/src/services/eval-run.ts apps/forge/test/services/panel.test.ts apps/forge/test/services/admin.test.ts apps/forge/test/services/eval-run.test.ts
git commit -m "feat(forge): panel, determination, gate admin and measurement services

The panel reads as the app, hides the fast path on a stale triage and queues
one re-triage per two minutes. Determinations go to SQL first, then to the
property as the user. Gate attach, remove and the S2 block check run per
project; measurement runs in development only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Forge adapters, handlers and the manifest

**Files:**
- Create: `apps/forge/src/keys.ts`, `apps/forge/src/infra/jira-map.ts`, `apps/forge/src/infra/jira.ts`, `apps/forge/src/infra/issues.ts`, `apps/forge/src/infra/workflows.ts`, `apps/forge/src/infra/sql.ts`, `apps/forge/src/infra/forge-sql.ts`, `apps/forge/src/infra/kvs.ts`, `apps/forge/src/infra/llm.ts`, `apps/forge/src/infra/queue.ts`, `apps/forge/src/infra/deps.ts`, `apps/forge/src/handlers/retry.ts`, `apps/forge/src/handlers/invocation.ts`, `apps/forge/src/handlers/context.ts`, `apps/forge/src/handlers/triggers.ts`, `apps/forge/src/handlers/consumers.ts`, `apps/forge/src/handlers/panel-resolver.ts`, `apps/forge/src/handlers/admin-resolver.ts`, `apps/forge/src/index.ts`, `apps/forge/src/eval/cases.ts`, `apps/forge/src/eval-entry.ts`, `apps/forge/scripts/copy-eval.mjs`
- Modify: `apps/forge/manifest.yml`, `apps/forge/package.json` (build script), `.gitignore`
- Test: `apps/forge/test/infra/jira-map.test.ts`, `apps/forge/test/infra/sql.test.ts`, `apps/forge/test/handlers/retry.test.ts`, `apps/forge/test/handlers/context.test.ts`, `apps/forge/test/manifest.test.ts`
- Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t8-lint.txt`

**Interfaces:**
- Consumes: every port in `ports.ts` (Task 6); `runTriageJob`, `TriageOutcome`, `IssueEventSchema`, `onIssueCreated`, `onIssueCommented`, `onIssueUpdated`, `RateLimitError`, `UserError`, `userParse`, `respond` (Task 6); the panel, admin and measurement services (Task 7); `documentText`, `adfParagraph`, `collectPages`, `field`, `list`, `Json`, `chooseModel`, `toRow`, `fromRow`, `DETERMINATION_COLUMNS`, `GATE_MARKER`, `GATE_ERROR_MESSAGE`, `GATE_MODULE_KEY`, `ISSUE_KEY_RE`, `PROJECT_KEY_RE`, the settings parsers (Tasks 3–5).
- Produces:
  - `keys.ts`: `QUEUES = {triage: 'triage-queue', eval: 'eval-queue'}`.
  - `infra/jira-map.ts` (pure): `NOTE_PROPERTY = 'nightround-note'`, `errorText(body)`, `retryAfterSeconds(header)`, `snapshotFrom(issue, comments)`, `commentFrom(raw)`, `commentPage(body): Page<IssueComment>`, `transitionOptions(body)`, `projectFrom(body)`, `userOptions(body)`, `usageFrom(projectsBody, issueTypesBody, projectId)`.
  - `infra/sql.ts` (pure): `type SqlValue`, `interface SqlRunner {rows, run}`, `MIGRATIONS`, `SqlDeterminations`, `SqlTriageCache`, `SqlUsage` (each `new X(runner, ready)`).
  - `infra/forge-sql.ts`: `forgeSql: SqlRunner`, `ensureSchema(): Promise<void>`.
  - `infra/*`: `jiraAs(identity)`, `ok(reply, what)`, `ForgeIssues`, `ForgeGates`, `KvsSettings`, `KvsPending`, `KvsReports`, `KVS_KEYS`, `forgeLlm`, `ForgeLlmClient`, `forgeQueue`, `forgeDeps(): Deps`, `consoleLog`.
  - `handlers/retry.ts` (pure): `MAX_EVENT_RETRIES = 3`, `RETRY_AFTER_SECONDS = 60`, `type RetryDecision`, `retryDecision(error, retryCount)`, `triageRetry(outcome)`, `errorMessage(error)`.
  - `handlers/context.ts` (pure): `panelContext(context): PanelContext`, `adminContext(context): {accountId}`, `projectKeyIn(payload)`, `workflowIdIn(payload)`.
  - Forge handlers, exported from `src/index.ts`: `onIssueCreatedTrigger`, `onIssueUpdatedTrigger`, `onIssueCommentedTrigger`, `onAppLifecycle`, `triageConsumer`, `panelResolver`, `adminResolver`; from `src/eval-entry.ts`: `evalConsumer`.
  - Panel resolver keys: `getState`, `rerun`, `submit`. Admin resolver keys: `getAdmin`, `saveSettings`, `findUsers`, `gateStatus`, `attachGate`, `removeGate`, `checkGate`, `startEval`, `evalReports`. Each returns `Result<T>`.

The adapters are thin and are type-checked by the build. Their pure parts (reply parsing, SQL statements, retry rules, context parsing, the manifest's cross-references) are unit-tested here; the rest is exercised live in Tasks 11–12.

- [ ] **Step 1: Write the failing reply-parsing tests** `apps/forge/test/infra/jira-map.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  commentPage,
  errorText,
  NOTE_PROPERTY,
  projectFrom,
  retryAfterSeconds,
  snapshotFrom,
  transitionOptions,
  usageFrom,
  userOptions,
} from '../../src/infra/jira-map';

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const issue = (fields: Record<string, unknown> = {}, properties: Record<string, unknown> = {}) => ({
  key: 'NRT-7',
  fields: {
    summary: 'Pump alarm',
    description: adf('It beeped all night.'),
    created: '2026-11-30T09:15:00.000+0700',
    status: { name: 'Resolved', statusCategory: { key: 'done' } },
    issuetype: { id: '10001' },
    project: { key: 'NRT' },
    ...fields,
  },
  properties,
});

describe('snapshotFrom', () => {
  it('maps the fields, the status category and the three properties', () => {
    const snap = snapshotFrom(
      issue({}, { 'nightround-triage': { verdict: 'likely' }, 'nightround-seed': { historical: true } }),
      [],
    );
    expect(snap).toMatchObject({
      key: 'NRT-7',
      projectKey: 'NRT',
      issueTypeId: '10001',
      created: '2026-11-30T09:15:00.000+0700',
      status: { name: 'Resolved', category: 'done' },
      summary: 'Pump alarm',
      description: 'It beeped all night.',
      comments: [],
    });
    expect(snap.properties).toEqual({
      triage: { verdict: 'likely' },
      determination: null,
      seed: { historical: true },
    });
  });

  it('reads a missing description as empty text', () => {
    expect(snapshotFrom(issue({ description: null }), []).description).toBe('');
  });
});

describe('commentPage', () => {
  it('keeps the order and marks Nightround notes', () => {
    const page = commentPage({
      total: 2,
      comments: [
        { id: '1', created: '2026-11-30T10:00:00.000+0700', body: adf('first'), properties: [] },
        {
          id: '2',
          created: '2026-11-30T11:00:00.000+0700',
          body: adf('note'),
          properties: [{ key: NOTE_PROPERTY, value: { schemaVersion: 1 } }],
        },
      ],
    });
    expect(page.total).toBe(2);
    expect(page.values.map((c) => [c.id, c.text, c.nightround])).toEqual([
      ['1', 'first', false],
      ['2', 'note', true],
    ]);
  });

  it('reads a reply without comments as an empty last page', () => {
    expect(commentPage({})).toEqual({ values: [], total: 0 });
  });
});

describe('transitionOptions', () => {
  it('keeps the target status and its category', () => {
    const body = {
      transitions: [{ id: '21', name: 'Resolve', to: { name: 'Resolved', statusCategory: { key: 'done' } } }],
    };
    expect(transitionOptions(body)).toEqual([
      { id: '21', name: 'Resolve', toName: 'Resolved', toCategory: 'done' },
    ]);
  });
});

describe('projectFrom', () => {
  it('leaves sub-task issue types out', () => {
    const body = {
      id: '10000',
      key: 'NRT',
      issueTypes: [
        { id: '10001', name: 'Get IT help', subtask: false },
        { id: '10002', name: 'Sub-task', subtask: true },
      ],
    };
    expect(projectFrom(body)).toEqual({
      id: '10000',
      key: 'NRT',
      issueTypes: [{ id: '10001', name: 'Get IT help' }],
    });
  });
});

describe('userOptions', () => {
  it('keeps active Atlassian accounts only', () => {
    const body = [
      { accountId: 'a', displayName: 'Dana', accountType: 'atlassian', active: true },
      { accountId: 'b', displayName: 'Bot', accountType: 'app', active: true },
      { accountId: 'c', displayName: 'Gone', accountType: 'atlassian', active: false },
      { accountId: 'd', displayName: 'Portal', accountType: 'customer', active: true },
    ];
    expect(userOptions(body)).toEqual([{ accountId: 'a', displayName: 'Dana' }]);
  });
});

describe('usageFrom', () => {
  it('counts the other projects and lists this project’s issue types', () => {
    const projects = { projects: { values: [{ id: '100' }, { id: '200' }] } };
    const types = { issueTypes: { values: [{ id: '10001' }] } };
    expect(usageFrom(projects, types, '100')).toEqual({ otherProjects: 1, issueTypeIds: ['10001'] });
  });

  it('counts a further page as another project', () => {
    const projects = { projects: { values: [{ id: '100' }], nextPageToken: 'x' } };
    expect(usageFrom(projects, null, '100')).toEqual({ otherProjects: 1, issueTypeIds: [] });
  });

  it('says it does not know when Jira did not answer', () => {
    expect(usageFrom(null, { issueTypes: { values: [{ id: '1' }] } }, '100')).toEqual({
      otherProjects: null,
      issueTypeIds: ['1'],
    });
  });
});

describe('errorText', () => {
  it('joins Jira error messages and field errors', () => {
    const body = { errorMessages: ['Nope.'], errors: { resolution: 'Resolution is required.' } };
    expect(errorText(body)).toBe('Nope. | Resolution is required.');
    expect(errorText('<html>')).toBe('');
  });
});

describe('retryAfterSeconds', () => {
  it('reads Retry-After, defaults to 30 s and caps at 15 min', () => {
    expect(retryAfterSeconds('12')).toBe(12);
    expect(retryAfterSeconds('2.5')).toBe(3);
    expect(retryAfterSeconds(null)).toBe(30);
    expect(retryAfterSeconds('soon')).toBe(30);
    expect(retryAfterSeconds('86400')).toBe(900);
  });
});
```

Run: `npx vitest run apps/forge/test/infra/jira-map.test.ts`
Expected: FAIL, the module `../../src/infra/jira-map` does not exist.

- [ ] **Step 2: Implement** `apps/forge/src/keys.ts`:

```ts
/** Names the code and manifest.yml share; test/manifest.test.ts keeps them in step. */
export const QUEUES = { triage: 'triage-queue', eval: 'eval-queue' } as const;
```

and `apps/forge/src/infra/jira-map.ts`:

```ts
import { PROPERTY_KEYS } from '@nightround/contract';
import type { UserOption } from '../api-types';
import { documentText } from '../domain/adf';
import type { IssueComment, IssueSnapshot } from '../domain/content';
import type { WorkflowUsage } from '../domain/gate';
import { field, list } from '../domain/json';
import type { Page } from '../domain/pages';
import type { TransitionOption } from '../domain/safety-net';
import type { ProjectInfo } from '../ports';

/** The comment property that marks Nightround's own notes, so triage never reads them. */
export const NOTE_PROPERTY = 'nightround-note';

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** Jira's error text from an ErrorCollection body; empty for any other body. */
export function errorText(body: unknown): string {
  const messages = list(field(body, 'errorMessages')).map(String);
  const errors = field(body, 'errors');
  const fieldErrors = errors && typeof errors === 'object' ? Object.values(errors).map(String) : [];
  return [...messages, ...fieldErrors].join(' | ');
}

/** Spec §9: wait as long as Retry-After says; 30 s when it says nothing usable; 15 min at most. */
export function retryAfterSeconds(header: string | null | undefined): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 900) : 30;
}

/** GET /rest/api/3/issue/{key}?fields=…&properties=… plus the comments read separately. */
export function snapshotFrom(issue: unknown, comments: IssueComment[]): IssueSnapshot {
  const fields = field(issue, 'fields');
  const property = (key: string) => field(issue, 'properties', key) ?? null;
  return {
    key: text(field(issue, 'key')),
    projectKey: text(field(fields, 'project', 'key')),
    issueTypeId: text(field(fields, 'issuetype', 'id')),
    created: text(field(fields, 'created')),
    status: {
      name: text(field(fields, 'status', 'name')),
      category: text(field(fields, 'status', 'statusCategory', 'key')),
    },
    summary: text(field(fields, 'summary')),
    description: documentText(field(fields, 'description')),
    comments,
    properties: {
      triage: property(PROPERTY_KEYS.triage),
      determination: property(PROPERTY_KEYS.determination),
      seed: property(PROPERTY_KEYS.seed),
    },
  };
}

export function commentFrom(raw: unknown): IssueComment {
  return {
    id: text(field(raw, 'id')),
    text: documentText(field(raw, 'body')),
    created: text(field(raw, 'created')),
    nightround: list(field(raw, 'properties')).some((p) => field(p, 'key') === NOTE_PROPERTY),
  };
}

/** One page of GET /rest/api/3/issue/{key}/comment?expand=properties. */
export function commentPage(body: unknown): Page<IssueComment> {
  return {
    values: list(field(body, 'comments')).map(commentFrom),
    total: Number(field(body, 'total') ?? 0) || 0,
  };
}

export function transitionOptions(body: unknown): TransitionOption[] {
  return list(field(body, 'transitions')).map((t) => ({
    id: text(field(t, 'id')),
    name: text(field(t, 'name')),
    toName: text(field(t, 'to', 'name')),
    toCategory: text(field(t, 'to', 'statusCategory', 'key')),
  }));
}

export function projectFrom(body: unknown): ProjectInfo {
  return {
    id: text(field(body, 'id')),
    key: text(field(body, 'key')),
    issueTypes: list(field(body, 'issueTypes'))
      .filter((t) => field(t, 'subtask') !== true)
      .map((t) => ({ id: text(field(t, 'id')), name: text(field(t, 'name')) })),
  };
}

/** GET /rest/api/3/user/search: people only (no apps, no portal customers), active only. */
export function userOptions(body: unknown): UserOption[] {
  return list(body)
    .filter((u) => field(u, 'accountType') === 'atlassian' && field(u, 'active') !== false)
    .map((u) => ({ accountId: text(field(u, 'accountId')), displayName: text(field(u, 'displayName')) }));
}

/**
 * The two usage endpoints of one workflow; a null body means Jira did not answer. A further
 * page of projects counts as one more project: the gate only needs to know whether any exist.
 */
export function usageFrom(
  projectsBody: unknown,
  issueTypesBody: unknown,
  projectId: string,
): WorkflowUsage {
  const projects = field(projectsBody, 'projects', 'values');
  const otherProjects = Array.isArray(projects)
    ? projects.filter((p) => text(field(p, 'id')) !== projectId).length +
      (field(projectsBody, 'projects', 'nextPageToken') ? 1 : 0)
    : null;
  const issueTypeIds = list(field(issueTypesBody, 'issueTypes', 'values')).map((t) =>
    text(field(t, 'id')),
  );
  return { otherProjects, issueTypeIds };
}
```

Run: `npx vitest run apps/forge/test/infra/jira-map.test.ts`
Expected: PASS.

- [ ] **Step 3: Write the failing SQL tests** `apps/forge/test/infra/sql.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DETERMINATION_COLUMNS, toRow } from '../../src/domain/determination-row';
import {
  MIGRATIONS,
  SqlDeterminations,
  type SqlRunner,
  SqlTriageCache,
  SqlUsage,
  type SqlValue,
} from '../../src/infra/sql';
import { record, triageResult } from '../factories';

class FakeSql implements SqlRunner {
  readonly statements: { statement: string; params: SqlValue[] }[] = [];
  constructor(readonly answer: (statement: string) => Record<string, unknown>[] = () => []) {}
  async rows(statement: string, params: SqlValue[] = []) {
    this.statements.push({ statement, params });
    return this.answer(statement);
  }
  async run(statement: string, params: SqlValue[] = []) {
    this.statements.push({ statement, params });
  }
}

const hash = 'b'.repeat(64);

function setup(answer?: (statement: string) => Record<string, unknown>[]) {
  const db = new FakeSql(answer);
  let readyCalls = 0;
  const ready = async () => {
    readyCalls += 1;
  };
  return { db, ready, readyCalls: () => readyCalls };
}

describe('MIGRATIONS', () => {
  it('are named in order and never renamed', () => {
    expect(MIGRATIONS.map(([name]) => name)).toEqual([
      'v001_create_determination',
      'v002_create_triage_cache',
      'v003_create_llm_usage',
    ]);
  });
  it('create every determination column the row mapper writes', () => {
    const ddl = MIGRATIONS[0]?.[1] ?? '';
    for (const column of DETERMINATION_COLUMNS) expect(ddl).toContain(`${column} `);
  });
});

describe('SqlDeterminations', () => {
  it('inserts the row in column order after the schema is ready', async () => {
    const { db, ready, readyCalls } = setup();
    await new SqlDeterminations(db, ready).insert(record(), hash);
    const [insert] = db.statements;
    expect(readyCalls()).toBe(1);
    expect(insert?.statement).toMatch(/^INSERT INTO determination \(id, issue_key, /);
    expect(insert?.statement.match(/\?/g)).toHaveLength(DETERMINATION_COLUMNS.length);
    const row = toRow(record(), hash);
    expect(insert?.params).toEqual(DETERMINATION_COLUMNS.map((c) => row[c]));
  });

  it('reads the newest record of an issue back into a record', async () => {
    const stored = { ...toRow(record(), hash), reportability_flag: '1' };
    const { db, ready } = setup(() => [stored]);
    const latest = await new SqlDeterminations(db, ready).latestFor('NRT-1');
    expect(latest).toEqual(record());
    expect(db.statements[0]?.statement).toContain('ORDER BY decided_at DESC, id DESC LIMIT 1');
    expect(db.statements[0]?.params).toEqual(['NRT-1']);
  });

  it('returns null when no record has the id', async () => {
    const { db, ready } = setup();
    expect(await new SqlDeterminations(db, ready).byId('rec-9')).toBeNull();
  });
});

describe('SqlTriageCache', () => {
  it('returns the row of the first policy in the order asked', async () => {
    const flagged = triageResult({ score: 10 });
    const always = triageResult({ score: 90 });
    const { db, ready } = setup(() => [
      { llm_policy: 'always', result: JSON.stringify(always) },
      { llm_policy: 'when-flagged', result: JSON.stringify(flagged) },
    ]);
    const cache = new SqlTriageCache(db, ready);
    expect(await cache.get(hash, ['when-flagged', 'always'], '1.1.0')).toEqual(flagged);
    expect(db.statements[0]?.params).toEqual([hash, '1.1.0', 'when-flagged', 'always']);
  });

  it('skips a row it cannot read', async () => {
    const { db, ready } = setup(() => [{ llm_policy: 'always', result: '{not json' }]);
    expect(await new SqlTriageCache(db, ready).get(hash, ['always'], '1.1.0')).toBeNull();
  });

  it('overwrites the row of one content hash and policy', async () => {
    const { db, ready } = setup();
    const result = triageResult();
    await new SqlTriageCache(db, ready).put(hash, 'always', result);
    expect(db.statements[0]?.statement).toMatch(/^REPLACE INTO triage_cache /);
    expect(db.statements[0]?.params.slice(0, 5)).toEqual([
      hash,
      'always',
      result.rulesVersion,
      result.model,
      JSON.stringify(result),
    ]);
  });
});

describe('SqlUsage', () => {
  it('adds to the day’s counts in one statement', async () => {
    const { db, ready } = setup();
    await new SqlUsage(db, ready).add('2026-11-30', { calls: 2, inputTokens: 900, outputTokens: 300 });
    expect(db.statements[0]?.statement).toContain('ON DUPLICATE KEY UPDATE');
    expect(db.statements[0]?.params).toEqual(['2026-11-30', 2, 900, 300, 2, 900, 300]);
  });

  it('writes nothing for an empty add', async () => {
    const { db, ready } = setup();
    await new SqlUsage(db, ready).add('2026-11-30', { calls: 0, inputTokens: 0, outputTokens: 0 });
    expect(db.statements).toHaveLength(0);
  });

  it('reads the day’s calls, 0 when there is no row', async () => {
    expect(await new SqlUsage(setup(() => [{ llm_calls: '7' }]).db, async () => {}).callsOn('2026-11-30')).toBe(7);
    expect(await new SqlUsage(setup().db, async () => {}).callsOn('2026-11-30')).toBe(0);
  });
});
```

Run: `npx vitest run apps/forge/test/infra/sql.test.ts`
Expected: FAIL, the module `../../src/infra/sql` does not exist.

- [ ] **Step 4: Implement** `apps/forge/src/infra/sql.ts`:

```ts
import type { DeterminationRecord } from '@nightround/contract';
import type { LlmPolicy, TriageResult } from '@nightround/screening';
import { DETERMINATION_COLUMNS, fromRow, toRow } from '../domain/determination-row';
import type { DeterminationStore, TriageCachePort, UsagePort } from '../ports';

export type SqlValue = string | number | null;

/** The two calls Nightround makes on Forge SQL; forge-sql.ts binds them to @forge/sql. */
export interface SqlRunner {
  rows(statement: string, params?: SqlValue[]): Promise<Record<string, unknown>[]>;
  run(statement: string, params?: SqlValue[]): Promise<void>;
}

type Ready = () => Promise<void>;

/**
 * Spec §4.2. Append only: a migration is never edited or renamed once deployed; a change is a new
 * migration. Times are ISO text, so a record and its hash survive the round trip unchanged.
 */
export const MIGRATIONS: readonly (readonly [string, string])[] = [
  [
    'v001_create_determination',
    `CREATE TABLE IF NOT EXISTS determination (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      issue_key VARCHAR(32) NOT NULL,
      outcome VARCHAR(16) NOT NULL,
      allegation_quote TEXT NULL,
      categories TEXT NOT NULL,
      ae_death VARCHAR(8) NOT NULL,
      ae_serious_injury VARCHAR(8) NOT NULL,
      ae_malfunction VARCHAR(8) NOT NULL,
      day_zero VARCHAR(10) NOT NULL,
      day_zero_source VARCHAR(300) NOT NULL,
      rationale TEXT NULL,
      reportability_flag TINYINT(1) NOT NULL,
      path VARCHAR(16) NOT NULL,
      triage_mode VARCHAR(16) NOT NULL,
      decided_by VARCHAR(128) NOT NULL,
      decided_at VARCHAR(32) NOT NULL,
      supersedes_id VARCHAR(64) NULL,
      hash CHAR(64) NOT NULL,
      KEY idx_determination_issue (issue_key, decided_at)
    )`,
  ],
  [
    'v002_create_triage_cache',
    `CREATE TABLE IF NOT EXISTS triage_cache (
      content_hash CHAR(64) NOT NULL,
      llm_policy VARCHAR(16) NOT NULL,
      rules_version VARCHAR(32) NOT NULL,
      model VARCHAR(64) NULL,
      result TEXT NOT NULL,
      created_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (content_hash, llm_policy)
    )`,
  ],
  [
    'v003_create_llm_usage',
    `CREATE TABLE IF NOT EXISTS llm_usage (
      usage_day VARCHAR(10) NOT NULL PRIMARY KEY,
      llm_calls INT NOT NULL DEFAULT 0,
      input_tokens BIGINT NOT NULL DEFAULT 0,
      output_tokens BIGINT NOT NULL DEFAULT 0
    )`,
  ],
];

const INSERT_DETERMINATION = `INSERT INTO determination (${DETERMINATION_COLUMNS.join(', ')}) VALUES (${DETERMINATION_COLUMNS.map(() => '?').join(', ')})`;

export class SqlDeterminations implements DeterminationStore {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async insert(record: DeterminationRecord, hash: string): Promise<void> {
    await this.ready();
    const row = toRow(record, hash);
    await this.db.run(
      INSERT_DETERMINATION,
      DETERMINATION_COLUMNS.map((column) => row[column]),
    );
  }

  async byId(id: string): Promise<DeterminationRecord | null> {
    await this.ready();
    const [row] = await this.db.rows('SELECT * FROM determination WHERE id = ?', [id]);
    return row ? fromRow(row) : null;
  }

  async latestFor(issueKey: string): Promise<DeterminationRecord | null> {
    await this.ready();
    const [row] = await this.db.rows(
      'SELECT * FROM determination WHERE issue_key = ? ORDER BY decided_at DESC, id DESC LIMIT 1',
      [issueKey],
    );
    return row ? fromRow(row) : null;
  }
}

function parseResult(value: unknown): TriageResult | null {
  try {
    const parsed = JSON.parse(String(value)) as TriageResult | null;
    return parsed && typeof parsed.verdict === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export class SqlTriageCache implements TriageCachePort {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async get(
    contentHash: string,
    policies: LlmPolicy[],
    rulesVersion: string,
  ): Promise<TriageResult | null> {
    if (policies.length === 0) return null;
    await this.ready();
    const rows = await this.db.rows(
      `SELECT llm_policy, result FROM triage_cache WHERE content_hash = ? AND rules_version = ? AND llm_policy IN (${policies.map(() => '?').join(', ')})`,
      [contentHash, rulesVersion, ...policies],
    );
    for (const policy of policies) {
      const row = rows.find((r) => r.llm_policy === policy);
      const result = row ? parseResult(row.result) : null;
      if (result) return result;
    }
    return null;
  }

  async put(contentHash: string, policy: LlmPolicy, result: TriageResult): Promise<void> {
    await this.ready();
    await this.db.run(
      'REPLACE INTO triage_cache (content_hash, llm_policy, rules_version, model, result, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        contentHash,
        policy,
        result.rulesVersion,
        result.model,
        JSON.stringify(result),
        new Date().toISOString(),
      ],
    );
  }
}

export class SqlUsage implements UsagePort {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async callsOn(day: string): Promise<number> {
    await this.ready();
    const [row] = await this.db.rows('SELECT llm_calls FROM llm_usage WHERE usage_day = ?', [day]);
    return row ? Number(row.llm_calls) || 0 : 0;
  }

  async add(
    day: string,
    usage: { calls: number; inputTokens: number; outputTokens: number },
  ): Promise<void> {
    const counts = [usage.calls, usage.inputTokens, usage.outputTokens];
    if (counts.every((n) => n === 0)) return;
    await this.ready();
    await this.db.run(
      'INSERT INTO llm_usage (usage_day, llm_calls, input_tokens, output_tokens) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE llm_calls = llm_calls + ?, input_tokens = input_tokens + ?, output_tokens = output_tokens + ?',
      [day, ...counts, ...counts],
    );
  }
}
```

Run: `npx vitest run apps/forge/test/infra/sql.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing retry and context tests.** `apps/forge/test/handlers/retry.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  MAX_EVENT_RETRIES,
  RETRY_AFTER_SECONDS,
  retryDecision,
  triageRetry,
} from '../../src/handlers/retry';
import { RateLimitError } from '../../src/services/errors';

describe('retryDecision (spec §9)', () => {
  it('waits as long as Jira asked on a rate limit', () => {
    expect(retryDecision(new RateLimitError(42), 0)).toEqual({ retryAfter: 42, rateLimited: true });
  });
  it('retries any other error after a minute', () => {
    expect(retryDecision(new Error('HTTP 502'), 1)).toEqual({
      retryAfter: RETRY_AFTER_SECONDS,
      rateLimited: false,
    });
  });
  it('gives up after three retries', () => {
    expect(MAX_EVENT_RETRIES).toBe(3);
    expect(retryDecision(new RateLimitError(5), 3)).toBeNull();
  });
});

describe('triageRetry', () => {
  const written = {
    status: 'written' as const,
    mode: 'rules-only' as const,
    fallbackReason: 'llm-error' as const,
    cached: false,
    llmCalls: 1,
    retry: true,
  };
  it('retries a triage the job wrote rules only because the LLM failed', () => {
    expect(triageRetry(written)).toEqual({ retryAfter: RETRY_AFTER_SECONDS, rateLimited: false });
  });
  it('does not retry anything else', () => {
    expect(triageRetry({ ...written, retry: false })).toBeNull();
    expect(triageRetry({ status: 'current' })).toBeNull();
    expect(triageRetry({ status: 'skipped', reason: 'not-protected' })).toBeNull();
  });
});
```

`apps/forge/test/handlers/context.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  adminContext,
  panelContext,
  projectKeyIn,
  workflowIdIn,
} from '../../src/handlers/context';
import { UserError } from '../../src/services/errors';

describe('panelContext', () => {
  it('takes the issue key from the context Forge provides', () => {
    const context = {
      accountId: 'acc-agent',
      extension: { type: 'jira:issuePanel', issue: { key: 'NRT-4', id: '10042' } },
    };
    expect(panelContext(context)).toEqual({ issueKey: 'NRT-4', accountId: 'acc-agent' });
  });
  it('refuses a context without an issue or with a malformed key', () => {
    expect(() => panelContext({ accountId: 'a', extension: {} })).toThrow(UserError);
    expect(() =>
      panelContext({ accountId: 'a', extension: { issue: { key: 'nrt-4; DROP' } } }),
    ).toThrow(UserError);
    expect(() => panelContext({ extension: { issue: { key: 'NRT-4' } } })).toThrow(UserError);
  });
});

describe('adminContext', () => {
  it('needs the caller’s account', () => {
    expect(adminContext({ accountId: 'acc-admin', extension: {} })).toEqual({ accountId: 'acc-admin' });
    expect(() => adminContext({})).toThrow(UserError);
  });
});

describe('payload readers', () => {
  it('read a project key and a workflow id, or refuse with a user message', () => {
    expect(projectKeyIn({ projectKey: ' nrt ' })).toBe('NRT');
    expect(() => projectKeyIn({ projectKey: 'N R T' })).toThrow(UserError);
    expect(workflowIdIn({ workflowId: 'f1a2' })).toBe('f1a2');
    expect(() => workflowIdIn({})).toThrow(UserError);
  });
});
```

Run: `npx vitest run apps/forge/test/handlers`
Expected: FAIL, the modules do not exist.

- [ ] **Step 6: Implement** `apps/forge/src/handlers/retry.ts`:

```ts
import { RateLimitError } from '../services/errors';
import type { TriageOutcome } from '../services/triage-job';

/** Spec §9: Forge retries an event at most this many times on our request. */
export const MAX_EVENT_RETRIES = 3;
export const RETRY_AFTER_SECONDS = 60;

export type RetryDecision = { retryAfter: number; rateLimited: boolean } | null;

export const errorMessage = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** A rate limit waits for Retry-After; any other error waits a minute; three retries at most. */
export function retryDecision(error: unknown, retryCount: number): RetryDecision {
  if (retryCount >= MAX_EVENT_RETRIES) return null;
  if (error instanceof RateLimitError) {
    return { retryAfter: error.retryAfterSeconds, rateLimited: true };
  }
  return { retryAfter: RETRY_AFTER_SECONDS, rateLimited: false };
}

/** runTriageJob sets `retry` when the LLM failed and retries are left (spec §9). */
export function triageRetry(outcome: TriageOutcome): RetryDecision {
  return outcome.status === 'written' && outcome.retry
    ? { retryAfter: RETRY_AFTER_SECONDS, rateLimited: false }
    : null;
}
```

`apps/forge/src/handlers/context.ts`:

```ts
import { z } from 'zod';
import { ISSUE_KEY_RE, PROJECT_KEY_RE } from '../domain/settings';
import { UserError, userParse } from '../services/errors';
import type { PanelContext } from '../services/panel';

const AccountSchema = z.looseObject({ accountId: z.string().min(1).max(128) });

const PanelContextSchema = AccountSchema.extend({
  extension: z.looseObject({
    issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }),
  }),
});

/** The issue key comes from the context Forge provides, never from the browser's payload. */
export function panelContext(context: unknown): PanelContext {
  const parsed = PanelContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open this panel from a Jira request.');
  return { issueKey: parsed.data.extension.issue.key, accountId: parsed.data.accountId };
}

export function adminContext(context: unknown): { accountId: string } {
  const parsed = AccountSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Sign in to Jira to use the Nightround setup.');
  return { accountId: parsed.data.accountId };
}

const ProjectPayload = z.object({
  projectKey: z.string().trim().toUpperCase().regex(PROJECT_KEY_RE, 'Pick a project.'),
});
const WorkflowPayload = z.object({
  workflowId: z.string('Pick a workflow.').min(1, 'Pick a workflow.').max(64),
});

export const projectKeyIn = (payload: unknown) => userParse(ProjectPayload, payload).projectKey;
export const workflowIdIn = (payload: unknown) => userParse(WorkflowPayload, payload).workflowId;
```

Run: `npx vitest run apps/forge/test/handlers`
Expected: PASS.

- [ ] **Step 7: Write the Forge adapters.** These import Forge packages and are checked by the build and by Tasks 11–12. `apps/forge/src/infra/jira.ts`:

```ts
import api, { type Route } from '@forge/api';
import type { Identity } from '../ports';
import { RateLimitError } from '../services/errors';
import { errorText, retryAfterSeconds } from './jira-map';

export interface Reply {
  status: number;
  body: unknown;
}

export interface Jira {
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

/** Jira REST as the app or as the calling user. A 429 throws RateLimitError (spec §9). */
export function jiraAs(identity: Identity): Jira {
  const requester = identity === 'app' ? api.asApp() : api.asUser();
  return {
    async request(path, init = {}) {
      const res = await requester.requestJira(path, {
        method: init.method ?? 'GET',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (res.status === 429) {
        throw new RateLimitError(retryAfterSeconds(res.headers.get('Retry-After')));
      }
      const text = await res.text();
      let body: unknown = text;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        // Not JSON: keep the text.
      }
      return { status: res.status, body };
    },
  };
}

/** The body of a 2xx reply. Otherwise throws with Jira's error text, never the body itself. */
export function ok<T = unknown>(reply: Reply, what: string): T {
  if (reply.status < 200 || reply.status > 299) {
    throw new Error(`${what}: HTTP ${reply.status} ${errorText(reply.body)}`.trim());
  }
  return reply.body as T;
}

export const success = (reply: Reply) => reply.status >= 200 && reply.status < 300;
```

`apps/forge/src/infra/issues.ts`:

```ts
import { route } from '@forge/api';
import {
  type DeterminationProperty,
  PROPERTY_KEYS,
  type TriageProperty,
} from '@nightround/contract';
import type { UserOption } from '../api-types';
import { adfParagraph } from '../domain/adf';
import type { IssueSnapshot } from '../domain/content';
import { field } from '../domain/json';
import { collectPages } from '../domain/pages';
import type { TransitionOption } from '../domain/safety-net';
import type { Identity, IssuePort } from '../ports';
import { jiraAs, ok, success } from './jira';
import { commentPage, NOTE_PROPERTY, snapshotFrom, transitionOptions, userOptions } from './jira-map';

const FIELDS = 'summary,description,created,status,issuetype,project';
const PROPERTIES = [PROPERTY_KEYS.triage, PROPERTY_KEYS.determination, PROPERTY_KEYS.seed].join(',');
const COMMENT_PAGE = '100';
/** Comments read per ticket; later ones are left out of the triage text. */
export const MAX_COMMENTS = 1000;

export class ForgeIssues implements IssuePort {
  async read(issueKey: string, as: Identity): Promise<IssueSnapshot | null> {
    const jira = jiraAs(as);
    const reply = await jira.request(
      route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}&properties=${PROPERTIES}`,
    );
    if (reply.status === 404 || reply.status === 403) return null;
    const issue = ok(reply, `read ${issueKey}`);
    const comments = await collectPages(async (startAt) => {
      const page = await jira.request(
        route`/rest/api/3/issue/${issueKey}/comment?startAt=${String(startAt)}&maxResults=${COMMENT_PAGE}&orderBy=created&expand=properties`,
      );
      return commentPage(ok(page, `comments of ${issueKey}`));
    }, MAX_COMMENTS);
    return snapshotFrom(issue, comments);
  }

  async setTriage(issueKey: string, value: TriageProperty): Promise<void> {
    ok(
      await jiraAs('app').request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.triage}`,
        { method: 'PUT', body: value },
      ),
      `write the triage of ${issueKey}`,
    );
  }

  async setDetermination(issueKey: string, value: DeterminationProperty): Promise<void> {
    ok(
      await jiraAs('user').request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.determination}`,
        { method: 'PUT', body: value },
      ),
      `write the determination of ${issueKey}`,
    );
  }

  async transitions(issueKey: string): Promise<TransitionOption[]> {
    const reply = await jiraAs('app').request(route`/rest/api/3/issue/${issueKey}/transitions`);
    return transitionOptions(ok(reply, `transitions of ${issueKey}`));
  }

  async transition(issueKey: string, transitionId: string): Promise<void> {
    ok(
      await jiraAs('app').request(route`/rest/api/3/issue/${issueKey}/transitions`, {
        method: 'POST',
        body: { transition: { id: transitionId } },
      }),
      `transition ${issueKey}`,
    );
  }

  /** `sd.public.comment` makes it internal in JSM; `nightround-note` keeps it out of triage. */
  async addInternalComment(issueKey: string, text: string): Promise<{ id: string; public: boolean }> {
    const body = ok(
      await jiraAs('app').request(route`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        body: {
          body: adfParagraph(text),
          properties: [
            { key: 'sd.public.comment', value: { internal: true } },
            { key: NOTE_PROPERTY, value: { schemaVersion: 1 } },
          ],
        },
      }),
      `comment on ${issueKey}`,
    );
    return { id: String(field(body, 'id') ?? ''), public: field(body, 'jsdPublic') === true };
  }

  async deleteComment(issueKey: string, commentId: string): Promise<void> {
    ok(
      await jiraAs('app').request(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`, {
        method: 'DELETE',
      }),
      `delete comment ${commentId} on ${issueKey}`,
    );
  }

  async displayName(accountId: string): Promise<string | null> {
    const reply = await jiraAs('app').request(route`/rest/api/3/user?accountId=${accountId}`);
    const name = success(reply) ? field(reply.body, 'displayName') : null;
    return typeof name === 'string' ? name : null;
  }

  async findUsers(query: string): Promise<UserOption[]> {
    const reply = await jiraAs('user').request(
      route`/rest/api/3/user/search?query=${query}&maxResults=20`,
    );
    return userOptions(ok(reply, 'find users'));
  }
}
```

`apps/forge/src/infra/workflows.ts`:

```ts
import { route } from '@forge/api';
import {
  DeterminationPropertySchema,
  PROPERTY_KEYS,
  SCHEMA_VERSION,
  SeedPropertySchema,
} from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { GATE_MARKER } from '../domain/copy';
import type { WorkflowBundle, WorkflowUsage } from '../domain/gate';
import { field, type Json, list } from '../domain/json';
import type { TransitionOption } from '../domain/safety-net';
import type { ApplyResult, GatePort, ProjectInfo } from '../ports';
import { jiraAs, ok, success } from './jira';
import { errorText, projectFrom, transitionOptions, usageFrom } from './jira-map';

/** A resolver has 25 s; the task poll gives up after 12 s and asks the admin to re-read. */
const TASK_POLLS = 8;
const TASK_POLL_MS = 1500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Workflow reads and writes as the app (S2), plus the gate check's test issue. */
export class ForgeGates implements GatePort {
  private readonly app = jiraAs('app');

  async callerIsAdmin(): Promise<boolean> {
    const reply = await jiraAs('user').request(
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
    );
    return success(reply) && field(reply.body, 'permissions', 'ADMINISTER', 'havePermission') === true;
  }

  async project(projectKey: string): Promise<ProjectInfo | null> {
    const reply = await this.app.request(route`/rest/api/3/project/${projectKey}`);
    if (reply.status === 404 || reply.status === 403) return null;
    return projectFrom(ok(reply, `project ${projectKey}`));
  }

  async workflows(project: ProjectInfo): Promise<WorkflowBundle> {
    const body = ok(
      await this.app.request(route`/rest/api/3/workflows`, {
        method: 'POST',
        body: {
          projectAndIssueTypes: project.issueTypes.map((t) => ({
            projectId: project.id,
            issueTypeId: t.id,
          })),
        },
      }),
      `workflows of ${project.key}`,
    );
    return {
      statuses: list(field(body, 'statuses')) as Json[],
      workflows: list(field(body, 'workflows')) as Json[],
    };
  }

  async usage(workflowId: string, project: ProjectInfo): Promise<WorkflowUsage> {
    const projects = await this.app.request(
      route`/rest/api/3/workflow/${workflowId}/projectUsages?maxResults=50`,
    );
    const issueTypes = await this.app.request(
      route`/rest/api/3/workflow/${workflowId}/project/${project.id}/issueTypeUsages?maxResults=50`,
    );
    return usageFrom(
      success(projects) ? projects.body : null,
      success(issueTypes) ? issueTypes.body : null,
      project.id,
    );
  }

  /** Validates (levels ERROR and WARNING), applies, then waits for the update task if Jira made one. */
  async apply(payload: Json): Promise<ApplyResult> {
    const validation = await this.app.request(route`/rest/api/3/workflows/update/validation`, {
      method: 'POST',
      body: { payload, validationOptions: { levels: ['ERROR', 'WARNING'] } },
    });
    if (!success(validation)) {
      return {
        ok: false,
        errors: [`Jira refused the validation (HTTP ${validation.status}). ${errorText(validation.body)}`.trim()],
      };
    }
    const blocking = list(field(validation.body, 'errors'))
      .filter((e) => field(e, 'level') === 'ERROR')
      .map((e) => String(field(e, 'message') ?? 'Validation error.'));
    if (blocking.length > 0) return { ok: false, errors: blocking };
    const applied = await this.app.request(route`/rest/api/3/workflows/update`, {
      method: 'POST',
      body: payload,
    });
    if (!success(applied)) {
      return {
        ok: false,
        errors: [`Jira refused the update (HTTP ${applied.status}). ${errorText(applied.body)}`.trim()],
      };
    }
    const taskId = field(applied.body, 'taskId');
    const task = typeof taskId === 'string' ? await this.waitForTask(taskId) : 'COMPLETE';
    if (task === 'COMPLETE') return { ok: true, errors: [] };
    const error =
      task === 'STILL_RUNNING'
        ? 'The workflow update is still running. Read the gate status again in a minute.'
        : `The workflow update ended as ${task}.`;
    return { ok: false, errors: [error] };
  }

  async createTestIssue(project: ProjectInfo, issueTypeId: string): Promise<string> {
    const seed = SeedPropertySchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: `gate-check-${Date.now()}`,
      historical: true,
    });
    const body = ok(
      await this.app.request(route`/rest/api/3/issue`, {
        method: 'POST',
        body: {
          fields: {
            project: { id: project.id },
            issuetype: { id: issueTypeId },
            summary: 'Nightround gate check (test)',
          },
          properties: [{ key: PROPERTY_KEYS.seed, value: seed }],
        },
      }),
      `create a test issue in ${project.key}`,
    );
    return String(field(body, 'key'));
  }

  async statusOf(issueKey: string): Promise<string> {
    const body = ok(
      await this.app.request(route`/rest/api/3/issue/${issueKey}?fields=status`),
      `status of ${issueKey}`,
    );
    return String(field(body, 'fields', 'status', 'name') ?? '');
  }

  async transitionsOf(issueKey: string): Promise<TransitionOption[]> {
    const reply = await this.app.request(route`/rest/api/3/issue/${issueKey}/transitions`);
    return transitionOptions(ok(reply, `transitions of ${issueKey}`));
  }

  async move(issueKey: string, transitionId: string): Promise<void> {
    ok(await this.post(issueKey, transitionId), `move ${issueKey}`);
  }

  /** A 400 that is not the gate usually means the screen wants a resolution: retry with one. */
  async tryTransition(
    issueKey: string,
    transitionId: string,
  ): Promise<{ status: number; message: string }> {
    let reply = await this.post(issueKey, transitionId);
    if (reply.status === 400 && !errorText(reply.body).includes(GATE_MARKER)) {
      const resolution = await this.firstResolution();
      if (resolution) {
        reply = await this.post(issueKey, transitionId, { resolution: { id: resolution } });
      }
    }
    return { status: reply.status, message: success(reply) ? '' : errorText(reply.body) };
  }

  async setTestDetermination(issueKey: string): Promise<void> {
    const base = {
      schemaVersion: SCHEMA_VERSION,
      outcome: 'NOT_COMPLAINT' as const,
      path: 'reviewer' as const,
      decidedBy: 'nightround-gate-check',
      decidedAt: new Date().toISOString(),
      recordId: `gate-check-${Date.now()}`,
    };
    const value = DeterminationPropertySchema.parse({ ...base, hash: hashRecord(base) });
    ok(
      await this.app.request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.determination}`,
        { method: 'PUT', body: value },
      ),
      `test determination on ${issueKey}`,
    );
  }

  async deleteIssue(issueKey: string): Promise<boolean> {
    return success(
      await this.app.request(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' }),
    );
  }

  private post(issueKey: string, transitionId: string, fields?: Json) {
    return this.app.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
    });
  }

  private async firstResolution(): Promise<string | null> {
    const reply = await this.app.request(route`/rest/api/3/resolution`);
    const first = success(reply) ? list(reply.body)[0] : undefined;
    return first ? String(field(first, 'id')) : null;
  }

  private async waitForTask(taskId: string): Promise<string> {
    for (let i = 0; i < TASK_POLLS; i++) {
      const reply = await this.app.request(route`/rest/api/3/task/${taskId}`);
      const status = String(field(reply.body, 'status') ?? 'UNKNOWN');
      if (status !== 'ENQUEUED' && status !== 'RUNNING') return status;
      await sleep(TASK_POLL_MS);
    }
    return 'STILL_RUNNING';
  }
}
```

`apps/forge/src/infra/forge-sql.ts`:

```ts
import { migrationRunner, sql } from '@forge/sql';
import { MIGRATIONS, type SqlRunner } from './sql';

export const forgeSql: SqlRunner = {
  async rows(statement, params = []) {
    const result = await sql
      .prepare<Record<string, unknown>>(statement)
      .bindParams(...params)
      .execute();
    return result.rows;
  },
  async run(statement, params = []) {
    await sql
      .prepare(statement)
      .bindParams(...params)
      .execute();
  },
};

let ready: Promise<void> | null = null;

/** Runs pending migrations once per function instance; a failure is retried on the next call. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    for (const [name, statement] of MIGRATIONS) migrationRunner.enqueue(name, statement);
    ready = migrationRunner.run().then(
      () => undefined,
      (error: unknown) => {
        ready = null;
        throw error;
      },
    );
  }
  return ready;
}
```

`apps/forge/src/infra/kvs.ts`:

```ts
import { kvs } from '@forge/kvs';
import type { EvalReport } from '../api-types';
import {
  type GateRecord,
  parseGateRecords,
  parseSettings,
  parseSetup,
  type Settings,
  type Setup,
} from '../domain/settings';
import type { PendingPort, ReportPort, SettingsPort } from '../ports';

/** Spec §4.4 KVS keys. */
export const KVS_KEYS = {
  settings: 'settings',
  setup: 'setup',
  gate: 'gate',
  reportIndex: 'eval-index',
  pending: (issueKey: string) => `pending:${issueKey}`,
  report: (runId: string) => `eval:${runId}`,
} as const;

/** Measurement reports kept; older ones are deleted. */
export const MAX_REPORTS = 20;

export class KvsSettings implements SettingsPort {
  async settings(): Promise<Settings> {
    return parseSettings(await kvs.get(KVS_KEYS.settings));
  }
  async saveSettings(settings: Settings): Promise<void> {
    await kvs.set(KVS_KEYS.settings, settings);
  }
  async setup(): Promise<Setup> {
    return parseSetup(await kvs.get(KVS_KEYS.setup));
  }
  async gates(): Promise<Record<string, GateRecord>> {
    return parseGateRecords(await kvs.get(KVS_KEYS.gate));
  }
  async saveGate(projectKey: string, record: GateRecord): Promise<void> {
    const all = await this.gates();
    all[projectKey] = record;
    await kvs.set(KVS_KEYS.gate, all);
  }
}

export class KvsPending implements PendingPort {
  async get(issueKey: string): Promise<{ at: number } | null> {
    const value = await kvs.get<{ at?: unknown }>(KVS_KEYS.pending(issueKey));
    return value && typeof value.at === 'number' ? { at: value.at } : null;
  }
  async set(issueKey: string, at: number): Promise<void> {
    await kvs.set(KVS_KEYS.pending(issueKey), { at });
  }
  async clear(issueKey: string): Promise<void> {
    await kvs.delete(KVS_KEYS.pending(issueKey));
  }
}

export class KvsReports implements ReportPort {
  async save(report: EvalReport): Promise<void> {
    const index = [report.runId, ...(await this.index()).filter((id) => id !== report.runId)];
    await kvs.set(KVS_KEYS.report(report.runId), report);
    for (const old of index.slice(MAX_REPORTS)) await kvs.delete(KVS_KEYS.report(old));
    await kvs.set(KVS_KEYS.reportIndex, index.slice(0, MAX_REPORTS));
  }

  async list(): Promise<EvalReport[]> {
    const reports = await Promise.all(
      (await this.index()).map((id) => kvs.get<EvalReport>(KVS_KEYS.report(id))),
    );
    return reports.filter((r): r is EvalReport => r !== undefined && r !== null);
  }

  private async index(): Promise<string[]> {
    const value = await kvs.get<unknown>(KVS_KEYS.reportIndex);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  }
}
```

`apps/forge/src/infra/llm.ts`:

```ts
import { chat, list } from '@forge/llm';
import type { LlmRequest } from '@nightround/screening';
import { chooseModel } from '../domain/model';
import type { CountingLlm, LlmPort } from '../ports';

/** list() is read at most once an hour per function instance. */
const MODEL_TTL_MS = 60 * 60 * 1000;
let cached: { model: string; at: number } | null = null;

async function currentModel(): Promise<string> {
  if (cached && Date.now() - cached.at < MODEL_TTL_MS) return cached.model;
  const { models } = await list();
  const model = chooseModel(models.map((m) => ({ model: m.model, status: m.status })));
  cached = { model, at: Date.now() };
  return model;
}

/** Spec §5.3: no temperature is sent. Counts calls, tokens and time for llm_usage and reports. */
export class ForgeLlmClient implements CountingLlm {
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  readonly callMs: number[] = [];

  constructor(readonly model: string) {}

  async complete(request: LlmRequest): Promise<string> {
    const started = Date.now();
    this.calls += 1;
    try {
      const response = await chat({
        model: this.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        max_completion_tokens: request.maxOutputTokens,
      });
      this.inputTokens += response.usage?.input_tokens ?? 0;
      this.outputTokens += response.usage?.output_tokens ?? 0;
      const content = response.choices[0]?.message.content ?? '';
      return typeof content === 'string' ? content : content.map((part) => part.text).join('');
    } finally {
      this.callMs.push(Date.now() - started);
    }
  }
}

export const forgeLlm: LlmPort = {
  flag: () => process.env.NIGHTROUND_LLM_ENABLED,
  create: async () => new ForgeLlmClient(await currentModel()),
  model: () => currentModel().catch(() => null),
};
```

`apps/forge/src/infra/queue.ts`:

```ts
import { Queue } from '@forge/events';
import { QUEUES } from '../keys';
import type { QueuePort } from '../ports';

const triageQueue = new Queue({ key: QUEUES.triage });
const evalQueue = new Queue({ key: QUEUES.eval });

export const forgeQueue: QueuePort = {
  /** One job at a time per issue, so two triage jobs never race on one ticket (Review Focus 2). */
  async pushTriage(job) {
    await triageQueue.push({ body: { ...job }, concurrency: { key: job.issueKey, limit: 1 } });
  },
  async pushEval(job) {
    await evalQueue.push({ body: { ...job } });
  },
};
```

`apps/forge/src/infra/deps.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { getAppContext } from '@forge/api';
import type { Deps, Logger } from '../ports';
import { ensureSchema, forgeSql } from './forge-sql';
import { ForgeIssues } from './issues';
import { KvsPending, KvsReports, KvsSettings } from './kvs';
import { forgeLlm } from './llm';
import { forgeQueue } from './queue';
import { SqlDeterminations, SqlTriageCache, SqlUsage } from './sql';
import { ForgeGates } from './workflows';

/** One JSON line per event: keys, counts and reasons only, never ticket text (spec §4.5). */
export const consoleLog: Logger = {
  info: (message, data) => console.log(JSON.stringify({ level: 'info', message, ...data })),
  warn: (message, data) => console.warn(JSON.stringify({ level: 'warn', message, ...data })),
};

export function forgeDeps(): Deps {
  return {
    issues: new ForgeIssues(),
    determinations: new SqlDeterminations(forgeSql, ensureSchema),
    triageCache: new SqlTriageCache(forgeSql, ensureSchema),
    usage: new SqlUsage(forgeSql, ensureSchema),
    llm: forgeLlm,
    settings: new KvsSettings(),
    pending: new KvsPending(),
    queue: forgeQueue,
    reports: new KvsReports(),
    gates: new ForgeGates(),
    app: {
      info: () => {
        const context = getAppContext();
        return {
          appId: context.appAri.appId,
          environmentId: context.environmentAri.environmentId,
          environmentType: String(context.environmentType),
        };
      },
    },
    ids: () => randomUUID(),
    clock: () => new Date(),
    log: consoleLog,
  };
}
```

- [ ] **Step 8: Write the handlers and the entry points.** `apps/forge/src/handlers/invocation.ts`:

```ts
import { InvocationError, InvocationErrorCode } from '@forge/events';
import type { RetryDecision } from './retry';

/** Returned from a trigger or consumer, it asks Forge to run the event again later. */
export function toInvocationError(decision: RetryDecision): InvocationError | undefined {
  if (!decision) return undefined;
  return new InvocationError({
    retryAfter: decision.retryAfter,
    retryReason: decision.rateLimited
      ? InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED
      : InvocationErrorCode.FUNCTION_RETRY_REQUEST,
  });
}
```

`apps/forge/src/handlers/triggers.ts`:

```ts
import { field } from '../domain/json';
import { forgeDeps } from '../infra/deps';
import { ensureSchema } from '../infra/forge-sql';
import type { Deps } from '../ports';
import {
  type IssueEvent,
  IssueEventSchema,
  onIssueCommented,
  onIssueCreated,
  onIssueUpdated,
} from '../services/events';
import { toInvocationError } from './invocation';
import { errorMessage, retryDecision } from './retry';

async function handle(
  name: string,
  event: unknown,
  run: (event: IssueEvent, deps: Deps) => Promise<unknown>,
) {
  const deps = forgeDeps();
  const parsed = IssueEventSchema.safeParse(event);
  if (!parsed.success) {
    deps.log.warn(`${name}: event without a valid issue key`);
    return undefined;
  }
  const issueKey = parsed.data.issue.key;
  const retryCount = Number(field(event, 'retryContext', 'retryCount') ?? 0) || 0;
  try {
    deps.log.info(name, { issueKey, retryCount, result: await run(parsed.data, deps) });
    return undefined;
  } catch (error) {
    const decision = retryDecision(error, retryCount);
    deps.log.warn(`${name} failed`, {
      issueKey,
      retryCount,
      retry: decision !== null,
      error: errorMessage(error),
    });
    return toInvocationError(decision);
  }
}

export const onIssueCreatedTrigger = (event: unknown) =>
  handle('issue created', event, onIssueCreated);
export const onIssueCommentedTrigger = (event: unknown) =>
  handle('issue commented', event, onIssueCommented);
export const onIssueUpdatedTrigger = (event: unknown) =>
  handle('issue updated', event, onIssueUpdated);

/** Install and upgrade: create the tables early. A failure is retried on the first query. */
export async function onAppLifecycle(): Promise<void> {
  const deps = forgeDeps();
  try {
    await ensureSchema();
    deps.log.info('schema ready');
  } catch (error) {
    deps.log.warn('schema migration failed', { error: errorMessage(error) });
  }
}
```

`apps/forge/src/handlers/consumers.ts`:

```ts
import type { AsyncEvent } from '@forge/events';
import { TriageJobSchema } from '../domain/jobs';
import { forgeDeps } from '../infra/deps';
import { runTriageJob } from '../services/triage-job';
import { toInvocationError } from './invocation';
import { errorMessage, retryDecision, triageRetry } from './retry';

export async function triageConsumer(event: AsyncEvent) {
  const deps = forgeDeps();
  const retryCount = event.retryContext?.retryCount ?? 0;
  const job = TriageJobSchema.safeParse(event.body);
  if (!job.success) {
    deps.log.warn('triage job is malformed');
    return undefined;
  }
  const { issueKey, reason } = job.data;
  try {
    const outcome = await runTriageJob(job.data, deps, retryCount);
    deps.log.info('triage', { issueKey, reason, retryCount, outcome });
    return toInvocationError(triageRetry(outcome));
  } catch (error) {
    const decision = retryDecision(error, retryCount);
    deps.log.warn('triage failed', {
      issueKey,
      reason,
      retryCount,
      retry: decision !== null,
      error: errorMessage(error),
    });
    if (!decision) await deps.pending.clear(issueKey).catch(() => undefined);
    return toInvocationError(decision);
  }
}
```

`apps/forge/src/handlers/panel-resolver.ts`:

```ts
import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import { respond } from '../services/errors';
import { getPanelState, requestRetriage, submitDetermination } from '../services/panel';
import { panelContext } from './context';

const resolver = new Resolver();

resolver.define('getState', ({ context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'getState', () => getPanelState(panelContext(context), deps));
});

resolver.define('rerun', ({ context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'rerun', () => requestRetriage(panelContext(context), deps));
});

resolver.define('submit', ({ payload, context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'submit', () =>
    submitDetermination(panelContext(context), payload, deps),
  );
});

export const panelResolver = resolver.getDefinitions();
```

`apps/forge/src/handlers/admin-resolver.ts`:

```ts
import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import type { Deps } from '../ports';
import {
  changeGate,
  checkGate,
  evalReports,
  findUsers,
  gateStatus,
  getAdminState,
  saveSettings,
  startEval,
} from '../services/admin';
import { respond } from '../services/errors';
import { adminContext, projectKeyIn, workflowIdIn } from './context';

const resolver = new Resolver();

function run<T>(what: string, call: (deps: Deps) => Promise<T>) {
  const deps = forgeDeps();
  return respond(deps.log, what, () => call(deps));
}

resolver.define('getAdmin', () => run('getAdmin', (deps) => getAdminState(deps)));
resolver.define('saveSettings', ({ payload, context }) =>
  run('saveSettings', (deps) => saveSettings(adminContext(context), payload, deps)),
);
resolver.define('findUsers', ({ payload }) =>
  run('findUsers', (deps) => findUsers(String(payload?.query ?? ''), deps)),
);
resolver.define('gateStatus', ({ payload }) =>
  run('gateStatus', (deps) => gateStatus(projectKeyIn(payload), deps)),
);
resolver.define('attachGate', ({ payload }) =>
  run('attachGate', (deps) => changeGate(projectKeyIn(payload), 'attach', deps)),
);
resolver.define('removeGate', ({ payload }) =>
  run('removeGate', (deps) => changeGate(projectKeyIn(payload), 'remove', deps)),
);
resolver.define('checkGate', ({ payload }) =>
  run('checkGate', (deps) => checkGate(projectKeyIn(payload), workflowIdIn(payload), deps)),
);
resolver.define('startEval', ({ payload, context }) =>
  run('startEval', (deps) => startEval(payload?.set, adminContext(context), deps)),
);
resolver.define('evalReports', () => run('evalReports', (deps) => evalReports(deps)));

export const adminResolver = resolver.getDefinitions();
```

`apps/forge/src/index.ts`:

```ts
export { adminResolver } from './handlers/admin-resolver';
export { triageConsumer } from './handlers/consumers';
export { panelResolver } from './handlers/panel-resolver';
export {
  onAppLifecycle,
  onIssueCommentedTrigger,
  onIssueCreatedTrigger,
  onIssueUpdatedTrigger,
} from './handlers/triggers';
```

`apps/forge/src/eval/cases.ts` (the data files are copied by the build and ignored by git):

```ts
import { type EvalCase, EvalCaseSchema } from '@nightround/screening';
import type { EvalJob } from '../domain/jobs';
import blind from './data/blind.json';
import dev from './data/dev.json';
import dev2 from './data/dev2.json';

const SETS = { dev, dev2, blind };

export function casesFor(set: EvalJob['set']): EvalCase[] {
  return EvalCaseSchema.array().parse(SETS[set]);
}
```

`apps/forge/src/eval-entry.ts` (its own function, so the triage functions never bundle the eval sets; Plan 6 removes it before the production deploy):

```ts
import type { AsyncEvent } from '@forge/events';
import { EvalJobSchema } from './domain/jobs';
import { casesFor } from './eval/cases';
import { forgeDeps } from './infra/deps';
import { runEvalJob } from './services/eval-run';

export async function evalConsumer(event: AsyncEvent): Promise<void> {
  const deps = forgeDeps();
  const job = EvalJobSchema.safeParse(event.body);
  if (!job.success) {
    deps.log.warn('eval job is malformed');
    return;
  }
  if ((event.retryContext?.retryCount ?? 0) > 0) {
    deps.log.warn('eval job retried by Forge; not run twice', { runId: job.data.runId });
    return;
  }
  await runEvalJob(job.data, casesFor(job.data.set), deps);
}
```

`apps/forge/scripts/copy-eval.mjs`:

```js
// Copies the three eval sets into src/eval/data for the development-only measurement consumer.
// It never prints or parses them: the blind set is copied as bytes and stays unread.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(app, '..', '..');
const out = join(app, 'src', 'eval', 'data');
mkdirSync(out, { recursive: true });
for (const set of ['dev', 'dev2', 'blind']) {
  copyFileSync(join(root, 'eval', set, 'cases.json'), join(out, `${set}.json`));
}
console.log('copied 3 eval sets to src/eval/data');
```

In `apps/forge/package.json` set `"build": "node scripts/copy-eval.mjs && tsc -p tsconfig.json"`. In `.gitignore`, under the Forge CLI block, add:

```
# Eval sets copied in by the Forge build (scripts/copy-eval.mjs)
apps/forge/src/eval/data/
```

- [ ] **Step 9: Write the manifest test** `apps/forge/test/manifest.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { PROPERTY_KEYS } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { GATE_ERROR_MESSAGE } from '../src/domain/copy';
import { GATE_MODULE_KEY } from '../src/domain/gate';
import { QUEUES } from '../src/keys';

const app = new URL('../', import.meta.url);
const manifest = readFileSync(new URL('manifest.yml', app), 'utf8').replace(/\r\n/g, '\n');
const source = (file: string) => readFileSync(new URL(`src/${file}.ts`, app), 'utf8');

describe('manifest.yml', () => {
  it('declares the gate the code attaches, with the text the code looks for', () => {
    expect(manifest).toContain(`- key: ${GATE_MODULE_KEY}\n`);
    expect(manifest).toContain(`errorMessage: "${GATE_ERROR_MESSAGE}"`);
    expect(manifest).toContain(
      `expression: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['${PROPERTY_KEYS.determination}']?.outcome ?? '')"`,
    );
  });

  it('declares the queues the code pushes to', () => {
    for (const queue of Object.values(QUEUES)) expect(manifest).toContain(`queue: ${queue}\n`);
  });

  it('points every function at a handler its file exports', () => {
    const handlers = [...manifest.matchAll(/handler: ([\w-]+)\.(\w+)/g)];
    expect(handlers.length).toBeGreaterThanOrEqual(6);
    for (const [, file = '', name = ''] of handlers) {
      expect(source(file), `${file}.${name}`).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it('defines every function a module names', () => {
    const defined = new Set(
      [...manifest.matchAll(/- key: ([\w-]+)\n\s+handler:/g)].map((m) => m[1]),
    );
    const used = [...manifest.matchAll(/function: ([\w-]+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const key of used) expect(defined.has(key), key).toBe(true);
  });

  it('ignores the app’s own events and asks for no egress and no extra scope', () => {
    expect(manifest.match(/ignoreSelf: true/g)).toHaveLength(3);
    expect(manifest).not.toContain('external:');
    const scopes = [...manifest.matchAll(/- ((?:read|write|manage|storage):[\w:-]+)/g)].map(
      (m) => m[1],
    );
    expect(scopes.sort()).toEqual([
      'manage:jira-configuration',
      'read:jira-user',
      'read:jira-work',
      'storage:app',
      'write:jira-work',
    ]);
  });
});
```

Run: `npx vitest run apps/forge/test/manifest.test.ts`
Expected: FAIL, the gate, queues and handlers are not in the manifest yet.

- [ ] **Step 10: Write `apps/forge/manifest.yml`.** Keep the `id:` line `forge register` wrote in Task 3; replace everything else. The panel and the admin page (with their resolver functions and resources) are added by Tasks 9 and 10, once their builds exist, because `forge lint` refuses a resource path that does not exist.

```yaml
app:
  id: ari:cloud:ecosystem::app/<keep the ID forge register wrote>
  runtime:
    name: nodejs24.x
permissions:
  scopes:
    - read:jira-work
    - write:jira-work
    - read:jira-user
    - manage:jira-configuration
    - storage:app
modules:
  jira:workflowValidator:
    - key: nightround-gate
      name: Nightround complaint gate
      description: Blocks resolving a request until a complaint determination is recorded.
      expression: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')"
      errorMessage: "A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2)."
      projectTypes:
        - company-managed
        - team-managed
  jira:entityProperty:
    - key: nightround-triage-index
      entityType: issue
      propertyKey: nightround-triage
      values:
        - path: verdict
          type: string
          searchAlias: nightroundVerdict
    - key: nightround-determination-index
      entityType: issue
      propertyKey: nightround-determination
      values:
        - path: outcome
          type: string
          searchAlias: nightroundOutcome
  trigger:
    - key: on-issue-created
      function: on-created-fn
      events:
        - avi:jira:created:issue
      filter:
        ignoreSelf: true
    - key: on-issue-updated
      function: on-updated-fn
      events:
        - avi:jira:updated:issue
      filter:
        ignoreSelf: true
    - key: on-issue-commented
      function: on-commented-fn
      events:
        - avi:jira:commented:issue
      filter:
        ignoreSelf: true
    - key: on-app-lifecycle
      function: on-lifecycle-fn
      events:
        - avi:forge:installed:app
        - avi:forge:upgraded:app
  consumer:
    - key: triage-consumer
      queue: triage-queue
      function: triage-consumer-fn
    - key: eval-consumer
      queue: eval-queue
      function: eval-consumer-fn
  llm:
    - key: nightround-llm
      model:
        - claude
  sql:
    - key: main
      engine: mysql
  function:
    - key: on-created-fn
      handler: index.onIssueCreatedTrigger
    - key: on-updated-fn
      handler: index.onIssueUpdatedTrigger
    - key: on-commented-fn
      handler: index.onIssueCommentedTrigger
    - key: on-lifecycle-fn
      handler: index.onAppLifecycle
    - key: triage-consumer-fn
      handler: index.triageConsumer
      timeoutSeconds: 300
    - key: eval-consumer-fn
      handler: eval-entry.evalConsumer
      timeoutSeconds: 900
```

Run: `npx vitest run apps/forge/test/manifest.test.ts`
Expected: PASS.

- [ ] **Step 11: Build, check and lint the manifest with Forge**

Run: `npm run build -w @nightround/forge && npm run format && npm run check`
Expected: `copied 3 eval sets to src/eval/data`, then `check` passes. `git status --short apps/forge/src/eval` shows nothing (the data folder is ignored).

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t8-lint forge lint`
Expected: exit 0 and no error lines (warnings are read and either fixed or noted in the commit message). If the CLI says the login has expired, stop and ask the user to run `forge login` in their own terminal, then run the step again.

- [ ] **Step 12: Commit**

```bash
git add apps/forge/src/keys.ts apps/forge/src/infra apps/forge/src/handlers apps/forge/src/index.ts apps/forge/src/eval/cases.ts apps/forge/src/eval-entry.ts apps/forge/scripts/copy-eval.mjs apps/forge/manifest.yml apps/forge/package.json .gitignore apps/forge/test/infra apps/forge/test/handlers apps/forge/test/manifest.test.ts docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t8-lint.txt
git status --short
git commit -m "feat(forge): Jira, SQL, KVS, LLM and queue adapters, handlers and manifest

Triggers ignore the app's own events and queue one triage job per issue at a
time. A 429 waits for Retry-After; other failures retry after a minute, three
times at most. Migrations create determination, triage_cache and llm_usage.
The eval sets are copied in by the build for the development-only
measurement consumer and are not committed again.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected from `git status --short` before the commit: only the paths above are staged; nothing under `apps/forge/src/eval/data/`.

---

### Task 9: The "Complaint determination" panel (Custom UI)

**Files:**
- Create: `apps/forge/static/app/tsconfig.json`, `apps/forge/static/app/vite.config.ts`, `apps/forge/static/app/public/icon.svg`, `apps/forge/static/app/panel/index.html`, `apps/forge/static/app/panel/main.tsx`, `apps/forge/static/app/src/shared/api.ts`, `apps/forge/static/app/src/shared/labels.ts`, `apps/forge/static/app/src/shared/Field.tsx`, `apps/forge/static/app/src/panel/form-state.ts`, `apps/forge/static/app/src/panel/App.tsx`, `apps/forge/static/app/src/panel/Suggestion.tsx`, `apps/forge/static/app/src/panel/Determination.tsx`
- Create: `apps/forge/scripts/bundle-size.mjs`
- Modify: `apps/forge/package.json` (UI devDependencies, `build`, `build:ui`), `package-lock.json`, `apps/forge/manifest.yml` (panel module, its function and resource, `content.styles`)
- Test: `apps/forge/test/ui/labels.test.ts`, `apps/forge/test/ui/form-state.test.ts`
- Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t9-lint.txt`, `t9-bundle.txt`, `t9-a11y.txt`

**Interfaces:**
- Consumes: `PanelState`, `DeterminationView`, `DeterminationForm`, `SubmitPayload`, `MirrorState`, `Result` (Task 4 `api-types.ts`, types only); `REVIEWER_REQUIRED`, `FAST_PATH_RATIONALE` (Task 5 `copy.ts`, no imports); `sourceLabel` (Task 5 `day-zero.ts`, type-only imports); the panel resolver keys `getState`, `rerun`, `submit` (Task 8).
- Produces:
  - `shared/api.ts`: `call<T>(key, payload?): Promise<T>` (throws `Error(message)` on `{ok: false}`), `messageOf(error)`.
  - `shared/labels.ts` (pure): `DECISION_SUPPORT`, `type Appearance`, `statusChip(state)`, `verdictLabel`, `verdictAppearance`, `CATEGORY_ORDER`, `categoryLabel`, `TRI_ORDER`, `triLabel`, `AE_FIELDS`, `evidenceSource`, `mirrorMessage`, `daysBetween`, `reportabilityText`, `udiLine`, `rulesOnlyNote`, `shortTime`.
  - `panel/form-state.ts` (pure): `MANUAL_SOURCE`, `FormState`, `initialForm`, `toggle`, `withDayZero`, `formErrors(form, today)`, `toPayload(form, today)`, `needsReportability(form)`.
  - `shared/Field.tsx`: `Field({label, htmlFor?, children})`.
  - Build output `apps/forge/static/app/dist/panel/` (ignored by the root `dist/` rule).
  - `scripts/bundle-size.mjs`: `node scripts/bundle-size.mjs <dist dir>` prints each file's raw and gzip size and the totals.
  - The panel logs `nightround panel ready in <N> ms` to the browser console once, after its first state loads (Task 12 measures it).

The UI imports nothing that pulls in `node:crypto` or zod: only types from `api-types.ts` and `@nightround/contract`, plus `copy.ts` and `day-zero.ts`, which have no runtime imports. The pure modules are tested by Vitest and type-checked by the app's own tsconfig too.

- [ ] **Step 0: Read the project, then load the UI standard**

Read `README.md` (the top through "Nightround in 60 seconds", and "Limits, stated plainly"), and spec §1, §3, §6.1 and §6.3. Then invoke `premium-product-ui` with the Skill tool. From it, write down in a scratch note, before any UI code: the one product metaphor (the night round: a reviewer's quiet second look at what support closed), how each honest state reads on the panel (hybrid vs rules only, out-of-date triage, triage running, "Gate not active", the daily LLM limit, a record mismatch), and the performance and accessibility budgets the skill sets for a Custom UI surface (bundle size, time to first content). Those budgets are fixed from here on: Steps 6 and 7 and Task 12 measure against them and never raise them. Skip the skill's Vietnamese typesetting part; the repo is English only.

- [ ] **Step 1: Add the UI dependencies (the user's yes)**

List the packages and versions below to the user in chat, with one line each on what it is for, and wait for a yes (user rule: no package is installed without asking). Read each one's peer dependencies first: `npm view <name>@<version> peerDependencies`.

Run: `npm install -w @nightround/forge --save-dev --save-exact @forge/bridge@7.3.0 react@19.3.1 react-dom@19.3.1 @types/react@19.3.0 @types/react-dom@19.3.0 vite@8.3.8 @vitejs/plugin-react@6.3.0 @atlaskit/button@25.8.1 @atlaskit/lozenge@17.0.8 @atlaskit/section-message@10.3.0 @atlaskit/textarea@10.3.1 @atlaskit/textfield@10.3.1 @atlaskit/checkbox@19.3.2 @atlaskit/radio@10.2.6 @atlaskit/spinner@20.4.4 @atlaskit/heading@8.0.0 @atlaskit/primitives@22.7.1`
Expected: no `ERESOLVE` peer error. If npm reports one, stop and report the conflicting peer range rather than adding `--legacy-peer-deps`.

Run: `/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node /c/Users/eric/AppData/Roaming/nvm/v24.22.2/node_modules/npm/bin/npm-cli.js ci --dry-run`
Expected: finishes without `EUSAGE` or a missing-package error.

- [ ] **Step 2: Write the failing label tests** `apps/forge/test/ui/labels.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { CATEGORIES, TRI } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { toView } from '../../src/domain/determination';
import {
  CATEGORY_ORDER,
  DECISION_SUPPORT,
  daysBetween,
  evidenceSource,
  mirrorMessage,
  reportabilityText,
  rulesOnlyNote,
  shortTime,
  statusChip,
  TRI_ORDER,
  udiLine,
  verdictAppearance,
  verdictLabel,
} from '../../static/app/src/shared/labels';
import { record } from '../factories';

const view = toView(record(), 'Dana');

describe('DECISION_SUPPORT', () => {
  it('is the README sentence, word for word', () => {
    const readme = readFileSync(new URL('../../../../README.md', import.meta.url), 'utf8');
    expect(readme.replaceAll('**', '')).toContain(DECISION_SUPPORT);
  });
});

describe('statusChip', () => {
  it('asks for a determination until a matching one exists', () => {
    expect(statusChip({ determination: null, mirror: 'none' })).toEqual({
      text: 'Determination required',
      appearance: 'moved',
    });
    expect(statusChip({ determination: view, mirror: 'no-property' }).text).toBe(
      'Determination required',
    );
    expect(statusChip({ determination: null, mirror: 'no-record' }).text).toBe(
      'Determination required',
    );
  });
  it('shows the outcome when the record and the property agree', () => {
    expect(statusChip({ determination: view, mirror: 'ok' })).toEqual({
      text: 'Complaint',
      appearance: 'removed',
    });
    const routine = { ...view, outcome: 'NOT_COMPLAINT' as const };
    expect(statusChip({ determination: routine, mirror: 'ok' })).toEqual({
      text: 'Not a complaint',
      appearance: 'success',
    });
  });
});

describe('verdicts, categories and facts', () => {
  it('labels each verdict', () => {
    expect(verdictLabel('likely')).toBe('Likely complaint');
    expect(verdictAppearance('possible')).toBe('moved');
    expect(verdictAppearance('unlikely')).toBe('default');
  });
  it('keeps the contract’s display order without importing it at run time', () => {
    expect(CATEGORY_ORDER).toEqual([...CATEGORIES]);
    expect(TRI_ORDER).toEqual([...TRI]);
  });
  it('names where a quote came from', () => {
    expect(evidenceSource('description')).toBe('From the description');
    expect(evidenceSource('comment:10042')).toBe('From comment 10042');
  });
});

describe('mirrorMessage (spec §4 principle)', () => {
  it('says nothing when there is nothing to compare or both agree', () => {
    expect(mirrorMessage('none')).toBeNull();
    expect(mirrorMessage('ok')).toBeNull();
  });
  it('names a mismatch the way the spec does', () => {
    expect(mirrorMessage('mismatch')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('no-record')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('invalid')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('no-property')?.title).toBe('Determination not on the request');
  });
});

describe('reportability (spec §6.1)', () => {
  it('counts whole days since day 0, never below zero', () => {
    expect(daysBetween('2026-11-28', '2026-11-30')).toBe(2);
    expect(daysBetween('2026-12-01', '2026-11-30')).toBe(0);
    expect(daysBetween('not a date', '2026-11-30')).toBe(0);
  });
  it('names both regulations and the day count', () => {
    expect(reportabilityText(1)).toBe(
      'Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, 1 day since day 0',
    );
    expect(reportabilityText(3)).toMatch(/3 days since day 0$/);
  });
});

describe('udiLine', () => {
  it('lists the parts and flags a failed check digit', () => {
    expect(
      udiLine({ issuer: 'GS1', di: '09520000123451', lot: '2406A', expiry: '2027-12-31', valid: true }),
    ).toBe('GS1 DI 09520000123451 · lot 2406A · expires 2027-12-31');
    expect(udiLine({ issuer: 'GS1', di: '09520000123452', valid: false })).toBe(
      'GS1 DI 09520000123452 · check failed, low confidence',
    );
  });
});

describe('rulesOnlyNote and shortTime', () => {
  it('explains why the LLM was not used', () => {
    expect(rulesOnlyNote({ enabled: false, usedToday: 0, cap: 300 })).toMatch(/switched off/);
    expect(rulesOnlyNote({ enabled: true, usedToday: 300, cap: 300 })).toMatch(/daily LLM limit/);
    expect(rulesOnlyNote({ enabled: true, usedToday: 2, cap: 300 })).toMatch(/could not be used/);
  });
  it('shows a UTC time to the minute', () => {
    expect(shortTime('2026-11-30T04:05:06.000Z')).toBe('2026-11-30 04:05 UTC');
  });
});
```

`apps/forge/test/ui/form-state.test.ts`:

```ts
import { needsReportabilityAssessment } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import type { DeterminationForm } from '../../src/api-types';
import {
  formErrors,
  initialForm,
  MANUAL_SOURCE,
  needsReportability,
  toggle,
  toPayload,
  withDayZero,
} from '../../static/app/src/panel/form-state';

const today = '2026-11-30';
const defaults: DeterminationForm = {
  allegationQuote: 'the alarm went off three times',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
  dayZero: '2026-11-30',
  dayZeroSource: 'Ticket created',
  rationale: '',
  suggestedDayZero: { date: '2026-11-28', source: 'Mentioned in the description' },
};

describe('initialForm', () => {
  it('starts from the server defaults with no outcome chosen', () => {
    const form = initialForm(defaults);
    expect(form.outcome).toBeNull();
    expect(form.categories).toEqual(['performance']);
    expect(form.categories).not.toBe(defaults.categories);
  });
});

describe('formErrors (the contract rules, checked before the round trip)', () => {
  it('asks for an outcome first', () => {
    expect(formErrors(initialForm(defaults), today)).toContain('Choose complaint or not a complaint.');
  });
  it('needs a quote and a category for a complaint', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const, allegationQuote: ' ', categories: [] };
    expect(formErrors(form, today)).toEqual([
      'Quote the allegation that makes this a complaint.',
      'Pick at least one deficiency category.',
    ]);
  });
  it('needs a rationale for not a complaint', () => {
    const form = { ...initialForm(defaults), outcome: 'NOT_COMPLAINT' as const };
    expect(formErrors(form, today)).toEqual([
      'A rationale is required when the request is not a complaint.',
    ]);
  });
  it('refuses a missing or future day 0', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const };
    expect(formErrors({ ...form, dayZero: '' }, today)).toEqual(['Enter day 0 as a date.']);
    expect(formErrors({ ...form, dayZero: '2026-12-01' }, today)).toEqual([
      'Day 0 cannot be after today.',
    ]);
  });
});

describe('toPayload', () => {
  it('builds a reviewer payload for a complaint, without empty optional fields', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const };
    expect(toPayload(form, today)).toEqual({
      path: 'reviewer',
      outcome: 'COMPLAINT',
      allegationQuote: 'the alarm went off three times',
      categories: ['performance'],
      ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
    });
  });
  it('sends no quote and no categories for not a complaint', () => {
    const form = { ...initialForm(defaults), outcome: 'NOT_COMPLAINT' as const, rationale: ' How-to only. ' };
    expect(toPayload(form, today)).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      categories: [],
      rationale: 'How-to only.',
    });
    expect(toPayload(form, today)).not.toHaveProperty('allegationQuote');
  });
  it('returns null while the form has errors', () => {
    expect(toPayload(initialForm(defaults), today)).toBeNull();
  });
});

describe('day 0 and reportability', () => {
  it('records where day 0 came from', () => {
    const form = initialForm(defaults);
    expect(withDayZero(form, '2026-11-29', MANUAL_SOURCE)).toMatchObject({
      dayZero: '2026-11-29',
      dayZeroSource: 'Entered by the reviewer',
    });
  });
  it('agrees with the contract on when reportability is needed', () => {
    const facts = ['YES', 'NO', 'UNKNOWN'] as const;
    for (const outcome of ['COMPLAINT', 'NOT_COMPLAINT'] as const) {
      for (const death of facts) {
        for (const malfunction of facts) {
          const ae = { death, seriousInjury: 'NO' as const, malfunction };
          const form = { ...initialForm(defaults), outcome, ae };
          expect(needsReportability(form)).toBe(needsReportabilityAssessment({ outcome, ae }));
        }
      }
    }
  });
  it('toggles a category', () => {
    expect(toggle(['quality'], 'safety')).toEqual(['quality', 'safety']);
    expect(toggle(['quality', 'safety'], 'quality')).toEqual(['safety']);
  });
});
```

Run: `npx vitest run apps/forge/test/ui`
Expected: FAIL, the modules under `static/app/src` do not exist.

- [ ] **Step 3: Implement the pure UI modules.** `apps/forge/static/app/src/shared/labels.ts`:

```ts
// Text helpers for the panel and the admin page. No DOM, no JSX and no run-time imports beyond
// day-zero.ts, so Vitest and the app's tsconfig check this file too.
import type { AeFacts, Category, Tri, UdiRef, Verdict } from '@nightround/contract';
import type { MirrorState, PanelState } from '../../../../src/api-types';
import { sourceLabel } from '../../../../src/domain/day-zero';

/** The README's positioning sentence, word for word (test/ui/labels.test.ts pins it). */
export const DECISION_SUPPORT =
  'Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.';

/** The appearances @atlaskit/lozenge accepts. */
export type Appearance = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success';

/** Spec §6.1 status chip: an outcome only when the record and the property agree. */
export function statusChip(state: Pick<PanelState, 'determination' | 'mirror'>): {
  text: string;
  appearance: Appearance;
} {
  if (!state.determination || state.mirror !== 'ok') {
    return { text: 'Determination required', appearance: 'moved' };
  }
  return state.determination.outcome === 'COMPLAINT'
    ? { text: 'Complaint', appearance: 'removed' }
    : { text: 'Not a complaint', appearance: 'success' };
}

const VERDICT_TEXT: Record<Verdict, string> = {
  likely: 'Likely complaint',
  possible: 'Possible complaint',
  unlikely: 'Unlikely complaint',
};
const VERDICT_APPEARANCE: Record<Verdict, Appearance> = {
  likely: 'removed',
  possible: 'moved',
  unlikely: 'default',
};
export const verdictLabel = (verdict: Verdict) => VERDICT_TEXT[verdict];
export const verdictAppearance = (verdict: Verdict) => VERDICT_APPEARANCE[verdict];

const CATEGORY_TEXT: Record<Category, string> = {
  identity: 'Identity',
  quality: 'Quality',
  durability: 'Durability',
  reliability: 'Reliability',
  usability: 'Usability',
  safety: 'Safety',
  performance: 'Performance',
};
/** The contract's CATEGORIES order; test/ui/labels.test.ts keeps the two in step. */
export const CATEGORY_ORDER = Object.keys(CATEGORY_TEXT) as Category[];
export const categoryLabel = (category: Category) => CATEGORY_TEXT[category];

const TRI_TEXT: Record<Tri, string> = { YES: 'Yes', NO: 'No', UNKNOWN: 'Unknown' };
export const TRI_ORDER = Object.keys(TRI_TEXT) as Tri[];
export const triLabel = (fact: Tri) => TRI_TEXT[fact];

export const AE_FIELDS: readonly (readonly [keyof AeFacts, string])[] = [
  ['death', 'Death'],
  ['seriousInjury', 'Serious injury'],
  ['malfunction', 'Malfunction'],
];

export const evidenceSource = (source: string) => `From ${sourceLabel(source)}`;

export function mirrorMessage(state: MirrorState): { title: string; body: string } | null {
  switch (state) {
    case 'none':
    case 'ok':
      return null;
    case 'no-property':
      return {
        title: 'Determination not on the request',
        body: 'A determination was saved, but it is not on the request, so Resolve stays blocked. A reviewer who can edit the request can record it again.',
      };
    default:
      return {
        title: 'Determination record mismatch',
        body: 'The determination stored on this request does not match a record Nightround made. A reviewer must record the determination again.',
      };
  }
}

const DAY_MS = 86_400_000;

/** Whole days from one ISO date to another; 0 for a later or unreadable start. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / DAY_MS)) : 0;
}

export function reportabilityText(days: number): string {
  return `Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, ${days} ${days === 1 ? 'day' : 'days'} since day 0`;
}

export function udiLine(udi: UdiRef): string {
  const parts = [`${udi.issuer} DI ${udi.di}`];
  if (udi.lot) parts.push(`lot ${udi.lot}`);
  if (udi.serial) parts.push(`serial ${udi.serial}`);
  if (udi.expiry) parts.push(`expires ${udi.expiry}`);
  if (!udi.valid) parts.push('check failed, low confidence');
  return parts.join(' · ');
}

export function rulesOnlyNote(llm: PanelState['llm']): string {
  if (!llm.enabled) return 'Rules only: the LLM is switched off for this site.';
  if (llm.usedToday >= llm.cap) return 'Rules only: the daily LLM limit is reached.';
  return 'Rules only: the LLM could not be used for this triage.';
}

export const shortTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
```

`apps/forge/static/app/src/panel/form-state.ts`:

```ts
import type { AeFacts, Category, Outcome } from '@nightround/contract';
import type { DeterminationForm, SubmitPayload } from '../../../../src/api-types';

/** The day-0 source shown when a reviewer types the date. */
export const MANUAL_SOURCE = 'Entered by the reviewer';

export interface FormState {
  outcome: Outcome | null;
  allegationQuote: string;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string;
}

export function initialForm(defaults: DeterminationForm): FormState {
  return {
    outcome: null,
    allegationQuote: defaults.allegationQuote,
    categories: [...defaults.categories],
    ae: { ...defaults.ae },
    dayZero: defaults.dayZero,
    dayZeroSource: defaults.dayZeroSource,
    rationale: defaults.rationale,
  };
}

export function toggle<T>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
}

export function withDayZero(form: FormState, date: string, source: string): FormState {
  return { ...form, dayZero: date, dayZeroSource: source };
}

/** DeterminationInputSchema's rules, in its words; the server checks them again. */
export function formErrors(form: FormState, today: string): string[] {
  const errors: string[] = [];
  if (!form.outcome) errors.push('Choose complaint or not a complaint.');
  if (form.outcome === 'COMPLAINT') {
    if (!form.allegationQuote.trim()) errors.push('Quote the allegation that makes this a complaint.');
    if (form.categories.length === 0) errors.push('Pick at least one deficiency category.');
    if (form.allegationQuote.length > 300) errors.push('The quote is longer than 300 characters.');
  }
  if (form.outcome === 'NOT_COMPLAINT' && !form.rationale.trim()) {
    errors.push('A rationale is required when the request is not a complaint.');
  }
  if (form.rationale.length > 2000) errors.push('The rationale is longer than 2,000 characters.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dayZero)) errors.push('Enter day 0 as a date.');
  else if (form.dayZero > today) errors.push('Day 0 cannot be after today.');
  return errors;
}

export function toPayload(form: FormState, today: string): SubmitPayload | null {
  if (!form.outcome || formErrors(form, today).length > 0) return null;
  const complaint = form.outcome === 'COMPLAINT';
  const quote = form.allegationQuote.trim();
  const rationale = form.rationale.trim();
  return {
    path: 'reviewer',
    outcome: form.outcome,
    ...(complaint && quote ? { allegationQuote: quote } : {}),
    categories: complaint ? form.categories : [],
    ae: form.ae,
    dayZero: form.dayZero,
    dayZeroSource: form.dayZeroSource.trim().slice(0, 300) || MANUAL_SOURCE,
    ...(rationale ? { rationale } : {}),
  };
}

/** The contract's needsReportabilityAssessment, without importing the contract at run time. */
export const needsReportability = (form: FormState) =>
  form.outcome === 'COMPLAINT' && Object.values(form.ae).some((fact) => fact !== 'NO');
```

`apps/forge/static/app/src/shared/api.ts`:

```ts
import { invoke } from '@forge/bridge';
import type { Result } from '../../../../src/api-types';

/** Calls a resolver and unwraps its Result; a refused call throws with the user message. */
export async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  const result = (await invoke(key, payload)) as Result<T> | undefined;
  if (!result) throw new Error('Nightround did not answer. Reload the page.');
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
```

Run: `npx vitest run apps/forge/test/ui`
Expected: PASS.

- [ ] **Step 4: Write the build setup.** `apps/forge/static/app/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["panel", "admin", "src", "vite.config.ts"]
}
```

`apps/forge/static/app/vite.config.ts`:

```ts
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const UIS = ['panel', 'admin'];

/** One build per Custom UI resource: `vite build --mode panel` writes dist/panel. */
export default defineConfig(({ mode }) => {
  if (!UIS.includes(mode)) throw new Error(`Unknown UI "${mode}". Use --mode panel or --mode admin.`);
  return {
    root: `${here}${mode}`,
    base: './',
    publicDir: `${here}public`,
    plugins: [react()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      'process.env': '{}',
    },
    build: {
      outDir: `${here}dist/${mode}`,
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
    },
  };
});
```

`apps/forge/static/app/public/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="#0C66E4" d="M12 2 4 5v6c0 5.1 3.4 9.7 8 11 4.6-1.3 8-5.9 8-11V5l-8-3Z"/><path fill="#FFFFFF" d="m10.6 15.6-3.2-3.2 1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4-6 6Z"/></svg>
```

`apps/forge/static/app/panel/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Complaint determination</title>
    <style>
      body {
        margin: 0;
        font-family: var(--ds-font-family-body, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
        color: var(--ds-text, #172b4d);
        background: var(--ds-surface, #ffffff);
      }
      /* A new triage result settles in: opacity and transform only, none with reduced motion. */
      @keyframes nr-arrive {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: none; }
      }
      .nr-arrive { animation: nr-arrive 180ms ease-out; }
      @media (prefers-reduced-motion: reduce) {
        .nr-arrive { animation: none; }
      }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>
```

`apps/forge/static/app/panel/main.tsx`:

```tsx
import { view } from '@forge/bridge';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/panel/App';

void view.theme.enable();
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
```

In `apps/forge/package.json` set the scripts to:

```json
"build": "node scripts/copy-eval.mjs && tsc -p tsconfig.json && tsc -p static/app/tsconfig.json && npm run build:ui",
"build:ui": "vite build --config static/app/vite.config.ts --mode panel"
```

- [ ] **Step 5: Write the panel components.** First invoke `design:ux-copy` and review every user-facing string below against it: the chip, the triage card, the fast path, the form labels, the error, empty and loading states, and "Gate not active". Fixed by the spec or by a test, and not to be reworded: `GATE_ERROR_MESSAGE` (the validator's message, proven in S2), `REVIEWER_REQUIRED`, `reportabilityText` (spec §6.1) and `DECISION_SUPPORT`. A string the review changes is changed in the component and in its label test in this same step. Then invoke `design-motion-principles` for the one motion on the panel, the triage card settling in when a newer result arrives (`nr-arrive` in `index.html`, keyed by `triage.at`): opacity and transform only, no motion under `prefers-reduced-motion`, nothing decorative elsewhere. Adjust its duration and easing to what the skill says; do not add other animations.

`apps/forge/static/app/src/shared/Field.tsx`:

```tsx
import { Stack, Text } from '@atlaskit/primitives';
import type { ReactNode } from 'react';

export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const text = (
    <Text size="small" weight="bold">
      {label}
    </Text>
  );
  return (
    <Stack space="space.050">
      {htmlFor ? <label htmlFor={htmlFor}>{text}</label> : text}
      {children}
    </Stack>
  );
}
```

`apps/forge/static/app/src/panel/Suggestion.tsx`:

```tsx
import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives';
import Spinner from '@atlaskit/spinner';
import TextArea from '@atlaskit/textarea';
import { useState } from 'react';
import type { PanelState, SubmitPayload } from '../../../../src/api-types';
import { FAST_PATH_RATIONALE } from '../../../../src/domain/copy';
import { Field } from '../shared/Field';
import {
  categoryLabel,
  evidenceSource,
  rulesOnlyNote,
  udiLine,
  verdictAppearance,
  verdictLabel,
} from '../shared/labels';

/** Spec §6.1: the triage suggestion is advice; the reviewer decides. */
export function SuggestionCard({
  state,
  busy,
  onRerun,
}: {
  state: PanelState;
  busy: boolean;
  onRerun: () => void;
}) {
  const triage = state.triage;
  return (
    <Box padding="space.150" backgroundColor="color.background.neutral.subtle">
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Heading size="xsmall">Triage suggestion</Heading>
          <Button
            appearance="subtle"
            spacing="compact"
            isDisabled={busy || state.pending}
            onClick={onRerun}
          >
            Re-run triage
          </Button>
        </Inline>
        {state.pending && (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text size="small">Triage is running.</Text>
          </Inline>
        )}
        {!triage && !state.pending && <Text>No triage yet.</Text>}
        {triage && (
          // keyed by the triage time, so a newer result remounts and plays nr-arrive once
          <div key={triage.at} className="nr-arrive">
            <Stack space="space.100">
            <Inline space="space.100" shouldWrap>
              <Lozenge appearance={verdictAppearance(triage.verdict)} isBold>
                {verdictLabel(triage.verdict)}
              </Lozenge>
              {triage.harmSignal && <Lozenge appearance="removed">Harm signal</Lozenge>}
              {triage.howTo && <Lozenge>Phrased as a question</Lozenge>}
              <Lozenge appearance="new">
                {triage.mode === 'rules-only' ? 'Rules only' : 'Rules + LLM'}
              </Lozenge>
              {!state.triageCurrent && <Lozenge appearance="moved">Out of date</Lozenge>}
            </Inline>
            {triage.mode === 'rules-only' && (
              <Text size="small" color="color.text.subtle">
                {rulesOnlyNote(state.llm)}
              </Text>
            )}
            {triage.rationale && <Text>{triage.rationale}</Text>}
            {triage.categories.length > 0 && (
              <Text size="small">
                Possible categories: {triage.categories.map(categoryLabel).join(', ')}
              </Text>
            )}
            {triage.evidence.map((e) => (
              <Stack key={`${e.source}:${e.quote}`} space="space.050">
                <Text as="em">“{e.quote}”</Text>
                <Text size="small" color="color.text.subtle">
                  {evidenceSource(e.source)}
                </Text>
              </Stack>
            ))}
            {triage.udis.map((u) => (
              <Text key={`${u.issuer}:${u.di}:${u.lot ?? ''}:${u.serial ?? ''}`} size="small">
                Device: {udiLine(u)}
              </Text>
            ))}
            {triage.lots.length > 0 && <Text size="small">Lot: {triage.lots.join(', ')}</Text>}
            </Stack>
          </div>
        )}
      </Stack>
    </Box>
  );
}

/**
 * Spec §6.1 fast path: one click for a routine request that triage found harmless. The template
 * rationale is prefilled and editable; an emptied box falls back to the template on the server.
 */
export function FastPath({
  state,
  busy,
  onSubmit,
}: {
  state: PanelState;
  busy: boolean;
  onSubmit: (payload: SubmitPayload) => void;
}) {
  const [rationale, setRationale] = useState(FAST_PATH_RATIONALE);
  if (state.determination) return null;
  if (!state.fastPath.eligible) {
    return state.fastPath.reason ? (
      <Text size="small" color="color.text.subtle">
        {state.fastPath.reason}
      </Text>
    ) : null;
  }
  const trimmed = rationale.trim();
  return (
    <Stack space="space.100">
      <Field label="Rationale" htmlFor="nr-fast-rationale">
        <TextArea
          id="nr-fast-rationale"
          value={rationale}
          maxLength={2000}
          minimumRows={2}
          onChange={(e) => setRationale(e.target.value)}
        />
      </Field>
      <Inline>
        <Button
          appearance="primary"
          isDisabled={busy}
          onClick={() => onSubmit({ path: 'fast', ...(trimmed ? { rationale: trimmed } : {}) })}
        >
          Not a complaint: routine request
        </Button>
      </Inline>
    </Stack>
  );
}
```

`apps/forge/static/app/src/panel/Determination.tsx`:

```tsx
import Button from '@atlaskit/button/new';
import { Checkbox } from '@atlaskit/checkbox';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives';
import { RadioGroup } from '@atlaskit/radio';
import SectionMessage from '@atlaskit/section-message';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { Outcome, Tri } from '@nightround/contract';
import { useState } from 'react';
import type { DeterminationView, PanelState, SubmitPayload } from '../../../../src/api-types';
import { REVIEWER_REQUIRED } from '../../../../src/domain/copy';
import { Field } from '../shared/Field';
import {
  AE_FIELDS,
  CATEGORY_ORDER,
  categoryLabel,
  daysBetween,
  reportabilityText,
  shortTime,
  TRI_ORDER,
  triLabel,
} from '../shared/labels';
import {
  type FormState,
  formErrors,
  initialForm,
  MANUAL_SOURCE,
  needsReportability,
  toggle,
  toPayload,
  withDayZero,
} from './form-state';

export function DeterminationSummary({ view, today }: { view: DeterminationView; today: string }) {
  return (
    <Stack space="space.100">
      <Heading size="xsmall">Determination</Heading>
      <Text>
        {view.outcome === 'COMPLAINT' ? 'Complaint' : 'Not a complaint'}, recorded by{' '}
        {view.decidedByName ?? 'a reviewer'} ({view.path === 'fast' ? 'fast path' : 'reviewer'})
        on {shortTime(view.decidedAt)}.
      </Text>
      {view.allegationQuote && <Text as="em">“{view.allegationQuote}”</Text>}
      {view.categories.length > 0 && (
        <Text size="small">Categories: {view.categories.map(categoryLabel).join(', ')}</Text>
      )}
      <Text size="small">
        Adverse event facts:{' '}
        {AE_FIELDS.map(([key, label]) => `${label} ${triLabel(view.ae[key]).toLowerCase()}`).join(
          ', ',
        )}
        .
      </Text>
      <Text size="small">
        Day 0: {view.dayZero} ({view.dayZeroSource}).
      </Text>
      {view.rationale && <Text size="small">Rationale: {view.rationale}</Text>}
      {view.reportabilityFlag && (
        <SectionMessage appearance="warning">
          <Text>{reportabilityText(daysBetween(view.dayZero, today))}</Text>
        </SectionMessage>
      )}
    </Stack>
  );
}

/** Spec §6.1: everyone else sees the prefilled form read-only, with the reviewer prompt. */
function ReadOnlyForm({ form }: { form: PanelState['form'] }) {
  return (
    <Stack space="space.100">
      <SectionMessage appearance="information">
        <Text>{REVIEWER_REQUIRED}</Text>
      </SectionMessage>
      {form.allegationQuote && <Text as="em">“{form.allegationQuote}”</Text>}
      {form.categories.length > 0 && (
        <Text size="small">
          Suggested categories: {form.categories.map(categoryLabel).join(', ')}
        </Text>
      )}
      <Text size="small">
        Day 0: {form.dayZero} ({form.dayZeroSource}).
      </Text>
    </Stack>
  );
}

/** Spec §6.1 full form. Only designated reviewers can submit it; the server checks that again. */
export function DeterminationForm({
  state,
  busy,
  onSubmit,
}: {
  state: PanelState;
  busy: boolean;
  onSubmit: (payload: SubmitPayload) => void;
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(state.form));
  const [open, setOpen] = useState(!state.determination);
  const [showErrors, setShowErrors] = useState(false);

  if (!state.canReview) {
    return state.determination ? null : <ReadOnlyForm form={state.form} />;
  }
  if (!open) {
    return (
      <Inline>
        <Button onClick={() => setOpen(true)}>Revise the determination</Button>
      </Inline>
    );
  }

  const set = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));
  const errors = formErrors(form, state.today);
  const suggestion = state.form.suggestedDayZero;
  const submit = () => {
    setShowErrors(true);
    const payload = toPayload(form, state.today);
    if (payload) onSubmit(payload);
  };

  return (
    <Stack space="space.200">
      <Heading size="xsmall">
        {state.determination ? 'Revise the determination' : 'Record the determination'}
      </Heading>
      <Field label="Outcome">
        <RadioGroup
          name="nr-outcome"
          value={form.outcome ?? undefined}
          onChange={(e) => set({ outcome: e.currentTarget.value as Outcome })}
          options={[
            { name: 'nr-outcome', value: 'COMPLAINT', label: 'Complaint' },
            { name: 'nr-outcome', value: 'NOT_COMPLAINT', label: 'Not a complaint' },
          ]}
        />
      </Field>
      {form.outcome === 'COMPLAINT' && (
        <>
          <Field label="Allegation, quoted from the request" htmlFor="nr-quote">
            <TextArea
              id="nr-quote"
              value={form.allegationQuote}
              maxLength={300}
              minimumRows={2}
              onChange={(e) => set({ allegationQuote: e.target.value })}
            />
          </Field>
          <Field label="Deficiency categories (ISO 13485 §3.4)">
            {CATEGORY_ORDER.map((category) => (
              <Checkbox
                key={category}
                name="nr-categories"
                value={category}
                label={categoryLabel(category)}
                isChecked={form.categories.includes(category)}
                onChange={() => set({ categories: toggle(form.categories, category) })}
              />
            ))}
          </Field>
        </>
      )}
      {AE_FIELDS.map(([key, label]) => (
        <Field key={key} label={label}>
          <RadioGroup
            name={`nr-ae-${key}`}
            value={form.ae[key]}
            onChange={(e) => set({ ae: { ...form.ae, [key]: e.currentTarget.value as Tri } })}
            options={TRI_ORDER.map((fact) => ({
              name: `nr-ae-${key}`,
              value: fact,
              label: triLabel(fact),
            }))}
          />
        </Field>
      ))}
      <Field label="Day 0 (the date the company became aware)" htmlFor="nr-day-zero">
        <Textfield
          id="nr-day-zero"
          type="date"
          value={form.dayZero}
          max={state.today}
          onChange={(e) => setForm(withDayZero(form, e.currentTarget.value, MANUAL_SOURCE))}
        />
        <Text size="small" color="color.text.subtle">
          {form.dayZeroSource}
        </Text>
        {suggestion && suggestion.date !== form.dayZero && (
          <Inline>
            <Button
              appearance="subtle"
              spacing="compact"
              onClick={() => setForm(withDayZero(form, suggestion.date, suggestion.source))}
            >
              Use suggested date {suggestion.date} ({suggestion.source})
            </Button>
          </Inline>
        )}
      </Field>
      <Field
        label={form.outcome === 'NOT_COMPLAINT' ? 'Rationale (required)' : 'Rationale'}
        htmlFor="nr-rationale"
      >
        <TextArea
          id="nr-rationale"
          value={form.rationale}
          maxLength={2000}
          minimumRows={3}
          onChange={(e) => set({ rationale: e.target.value })}
        />
      </Field>
      {needsReportability(form) && (
        <SectionMessage appearance="warning">
          <Text>{reportabilityText(daysBetween(form.dayZero, state.today))}</Text>
        </SectionMessage>
      )}
      {showErrors && errors.length > 0 && (
        <SectionMessage appearance="error" title="Check the form">
          {errors.map((error) => (
            <Text key={error} as="p">
              {error}
            </Text>
          ))}
        </SectionMessage>
      )}
      <Inline space="space.100">
        <Button appearance="primary" isLoading={busy} onClick={submit}>
          Record determination
        </Button>
        {state.determination && (
          <Button appearance="subtle" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
      </Inline>
    </Stack>
  );
}
```

`apps/forge/static/app/src/panel/App.tsx`:

```tsx
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { events } from '@forge/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PanelState, SubmitPayload } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { DECISION_SUPPORT, mirrorMessage, statusChip } from '../shared/labels';
import { DeterminationForm, DeterminationSummary } from './Determination';
import { FastPath, SuggestionCard } from './Suggestion';

/** While a triage is pending the panel asks again every 5 s, for at most 3 minutes. */
const POLL_MS = 5000;
const POLL_LIMIT_MS = 180_000;

export function App() {
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pollingSince = useRef<number | null>(null);
  const reported = useRef(false);

  const load = useCallback(async () => {
    try {
      setState(await call<PanelState>('getState'));
      setError(null);
      if (!reported.current) {
        reported.current = true;
        // Measured live in Task 12: time from the iframe's start to the first state.
        console.info(`nightround panel ready in ${Math.round(performance.now())} ms`);
      }
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!state?.pending) {
      pollingSince.current = null;
      return;
    }
    pollingSince.current ??= Date.now();
    if (Date.now() - pollingSince.current > POLL_LIMIT_MS) return;
    const timer = setTimeout(() => void load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [state, load]);

  useEffect(() => {
    const subscription = events.on('JIRA_ISSUE_CHANGED', () => void load());
    return () => {
      void subscription.then((s) => s.unsubscribe()).catch(() => undefined);
    };
  }, [load]);

  const act = async (key: 'rerun' | 'submit', payload?: SubmitPayload) => {
    setBusy(true);
    try {
      setState(await call<PanelState>(key, payload));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return error ? (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Spinner label="Loading" />
    );
  }
  if (!state.protectedProject) {
    return (
      <Text color="color.text.subtle">
        Nightround is not active for this project. A Jira admin can turn it on in Nightround setup.
      </Text>
    );
  }
  const chip = statusChip(state);
  const mirror = mirrorMessage(state.mirror);
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={chip.appearance} isBold>
          {chip.text}
        </Lozenge>
        <Text size="small" color="color.text.subtle">
          Nightround suggests; a reviewer decides.
        </Text>
      </Inline>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {state.gateActive === false && (
        <SectionMessage appearance="warning" title="Gate not active">
          <Text>
            Resolve is not blocked for this request type yet. A Jira admin can attach the gate in
            Nightround setup.
          </Text>
        </SectionMessage>
      )}
      {mirror && (
        <SectionMessage appearance="error" title={mirror.title}>
          <Text>{mirror.body}</Text>
        </SectionMessage>
      )}
      {state.determination && (
        <DeterminationSummary view={state.determination} today={state.today} />
      )}
      <SuggestionCard state={state} busy={busy} onRerun={() => void act('rerun')} />
      <FastPath state={state} busy={busy} onSubmit={(p) => void act('submit', p)} />
      <DeterminationForm
        key={state.determination?.recordId ?? 'new'}
        state={state}
        busy={busy}
        onSubmit={(p) => void act('submit', p)}
      />
      <Text size="small" color="color.text.subtle">
        {DECISION_SUPPORT}
      </Text>
    </Stack>
  );
}
```

- [ ] **Step 6: Build the panel**

Run: `npm run build -w @nightround/forge`
Expected: both `tsc` runs pass and Vite writes `static/app/dist/panel/index.html`, its `assets/` and `icon.svg`. If `tsc` reports that an Atlaskit prop has a different name or type in the pinned version, read the package's `dist/types` declaration and use the prop it declares; keep the behaviour described above.

Run: `grep -c "<script" apps/forge/static/app/dist/panel/index.html && grep -L "src=" apps/forge/static/app/dist/panel/index.html`
Expected: `1`, and the second command prints nothing: the only script is an external file, because Custom UI forbids inline scripts.

Measure the bundle. `apps/forge/scripts/bundle-size.mjs`:

```js
// Prints each file's raw and gzip size under a build folder, then the totals.
// Usage: node scripts/bundle-size.mjs static/app/dist/panel
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = process.argv[2];
if (!root) throw new Error('usage: node scripts/bundle-size.mjs <dist dir>');

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
let raw = 0;
let gzip = 0;
for (const file of files(root).sort()) {
  const body = readFileSync(file);
  const zipped = gzipSync(body).length;
  raw += body.length;
  gzip += zipped;
  console.log(`${relative(root, file).replaceAll('\\', '/')}  ${kb(body.length)}  gzip ${kb(zipped)}`);
}
console.log(`total  ${kb(raw)}  gzip ${kb(gzip)}`);
```

Run: `bash apps/forge/scripts/proof.sh t9-bundle node scripts/bundle-size.mjs static/app/dist/panel`
Expected: the gzip total is within the bundle budget written down in Step 0; write the budget on the line above the run in the proof file with `echo "# budget (premium-product-ui): <value>" | bash apps/forge/scripts/save-proof.sh t9-bundle "bundle budget"` before running it. If the total is over, make the bundle smaller (drop an Atlaskit package the panel barely uses, or split the form into a lazy chunk) and measure again; the budget does not move.

- [ ] **Step 7: Add the panel to the manifest.** In `apps/forge/manifest.yml` add under `permissions:` (after `scopes`):

```yaml
  content:
    styles:
      - unsafe-inline
```

as the first entry under `modules:`:

```yaml
  jira:issuePanel:
    - key: nightround-panel
      resource: panel
      resolver:
        function: panel-resolver-fn
      title: Complaint determination
      icon: resource:panel;icon.svg
```

at the end of the `function:` list:

```yaml
    - key: panel-resolver-fn
      handler: index.panelResolver
```

and at the end of the file:

```yaml
resources:
  - key: panel
    path: static/app/dist/panel
```

Run: `npm run format && npm run check`
Expected: PASS, including `manifest.test.ts`, which now also sees `panel-resolver-fn`.

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t9-lint forge lint`
Expected: exit 0 and no error lines. `forge lint` checks that `static/app/dist/panel` exists, so it runs after the build. If the login has expired, ask the user to run `forge login` in their own terminal.

- [ ] **Step 7b: Accessibility audit of the code.** Invoke `design:accessibility-review` and audit the panel's components against WCAG 2.1 AA as far as code shows it: every input has a label tied to it (`Field` with `htmlFor`, `RadioGroup` and `Checkbox` labels); the tab order follows the reading order; the harm signal, the verdict, "Out of date", "Rules only" and the record mismatch are said in words, never by colour alone; status text uses ADS tokens, not hard-coded colours (the only literals are the `index.html` fallbacks); errors name the field and how to fix it; the spinner has a label; motion respects `prefers-reduced-motion`. Fix what fails, with a test where the fix is in a pure module, and save the checklist with each item's result:
Run: `bash apps/forge/scripts/save-proof.sh t9-a11y "WCAG 2.1 AA code audit of the panel (design:accessibility-review)" < <scratch file>`
The live half of the audit (contrast in both Jira themes, keyboard use in the real page) runs in Task 12 Step 2b, before the panel is called done.

- [ ] **Step 8: Commit**

```bash
git add apps/forge/static/app/tsconfig.json apps/forge/static/app/vite.config.ts apps/forge/static/app/public/icon.svg apps/forge/static/app/panel apps/forge/static/app/src apps/forge/scripts/bundle-size.mjs apps/forge/test/ui apps/forge/package.json package-lock.json apps/forge/manifest.yml docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t9-lint.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t9-bundle.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t9-a11y.txt
git status --short
git commit -m "feat(forge): Complaint determination panel

Custom UI (React and Atlaskit, one Vite build per resource). Shows the
status chip, the triage suggestion with evidence and devices, the fast path
for routine requests, the reviewer form with the reportability banner, and
a mismatch warning when the property and the SQL record disagree. Copy,
motion and accessibility were reviewed with the design skills; the bundle
size is measured against its budget.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected from `git status --short`: nothing under `static/app/dist/`.

---

### Task 10: The "Nightround setup" admin page

**Files:**
- Create: `apps/forge/static/app/admin/index.html`, `apps/forge/static/app/admin/main.tsx`, `apps/forge/static/app/src/admin/admin-labels.ts`, `apps/forge/static/app/src/admin/App.tsx`, `apps/forge/static/app/src/admin/Settings.tsx`, `apps/forge/static/app/src/admin/Gate.tsx`, `apps/forge/static/app/src/admin/Measurement.tsx`, `apps/forge/static/app/src/admin/UsageMeter.tsx`
- Modify: `apps/forge/package.json` (`build:ui`), `apps/forge/manifest.yml` (admin module, function, resource)
- Test: `apps/forge/test/ui/admin-labels.test.ts`
- Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t10-lint.txt`, `t10-bundle.txt`, `t10-a11y.txt`

**Interfaces:**
- Consumes: `AdminState`, `ProjectGate`, `WorkflowGate`, `GateChange`, `BlockCheck`, `BlockAttempt`, `EvalReport`, `UserOption`, `GateState`, `WorkflowGateState` (types); `call`, `messageOf`, `Field`, `shortTime`, `Appearance`, `DECISION_SUPPORT` (Task 9); `scripts/bundle-size.mjs` and the budgets from Task 9 Step 0; the admin resolver keys (Task 8).
- Produces: `admin-labels.ts` (pure): `EVAL_SET_NAMES`, `GATE_STATE_TEXT`, `gateAppearance`, `canCheck(workflow)`, `parseProjectKeys(text)`, `percent(x)`, `missedIds(rows)`, `changeSummary(change)`, `attemptLine(attempt)`, `blockCheckSummary(check)`, `deletionNote(check)`, `reportLines(report)`, `llmLine(llm)`, `usageLevel(used, cap)`; `UsageMeter({used, cap})`; build output `static/app/dist/admin/`.

- [ ] **Step 1: Write the failing tests** `apps/forge/test/ui/admin-labels.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { BlockCheck, EvalReport, WorkflowGate } from '../../src/api-types';
import { EVAL_SETS } from '../../src/domain/jobs';
import {
  attemptLine,
  blockCheckSummary,
  canCheck,
  changeSummary,
  deletionNote,
  EVAL_SET_NAMES,
  gateAppearance,
  llmLine,
  missedIds,
  parseProjectKeys,
  percent,
  reportLines,
  usageLevel,
} from '../../static/app/src/admin/admin-labels';

const blocked = {
  from: 'Waiting for support',
  transition: 'Resolve',
  to: 'Resolved',
  httpStatus: 400,
  blockedByGate: true,
  message: 'A complaint determination … (ISO 13485 §8.2.2).',
};

function check(overrides: Partial<BlockCheck> = {}): BlockCheck {
  return {
    projectKey: 'NRT',
    workflowId: 'wf-1',
    workflowName: 'NRT service workflow',
    issueTypeId: '10001',
    issueKey: 'NRT-900',
    attempts: [blocked, { ...blocked, transition: 'Cancel request', to: 'Canceled' }],
    leaked: false,
    passedWithDetermination: true,
    deleted: true,
    error: null,
    ...overrides,
  };
}

const workflow = (state: WorkflowGate['state']): WorkflowGate => ({
  id: 'wf-1',
  name: 'NRT service workflow',
  state,
  doneTransitions: 2,
  gatedTransitions: 2,
  issueTypeIds: ['10001'],
});

describe('settings helpers', () => {
  it('reads project keys from free text', () => {
    expect(parseProjectKeys(' nrt, CORV  nrt\nabc ')).toEqual(['NRT', 'CORV', 'ABC']);
    expect(parseProjectKeys('  ')).toEqual([]);
  });
  it('describes the LLM state', () => {
    expect(llmLine({ enabled: true, usedToday: 4, cap: 300, model: 'claude-haiku-5-5' })).toBe(
      'LLM on · claude-haiku-5-5 · 4 of 300 calls used today (UTC)',
    );
    expect(llmLine({ enabled: false, usedToday: 0, cap: 300, model: null })).toMatch(
      /^LLM off \(NIGHTROUND_LLM_ENABLED\)/,
    );
  });
  it('grades usage against the cap, in words as well as in the bar', () => {
    expect(usageLevel(10, 300)).toEqual({ level: 'ok', ratio: 10 / 300, note: null });
    expect(usageLevel(250, 300)).toEqual({
      level: 'near',
      ratio: 250 / 300,
      note: '50 LLM calls left today.',
    });
    const reached = {
      level: 'reached',
      ratio: 1,
      note: 'Daily LLM limit reached: live triage is rules only until 00:00 UTC.',
    };
    expect(usageLevel(300, 300)).toEqual(reached);
    expect(usageLevel(310, 300)).toEqual(reached);
    expect(usageLevel(0, 0)).toEqual(reached);
  });
});

describe('gate helpers', () => {
  it('checks only a workflow that carries the gate', () => {
    expect(canCheck(workflow('gated'))).toBe(true);
    expect(canCheck(workflow('partly-gated'))).toBe(true);
    expect(canCheck(workflow('not-gated'))).toBe(false);
    expect(canCheck(workflow('shared'))).toBe(false);
    expect(gateAppearance('gated')).toBe('success');
    expect(gateAppearance('not-editable')).toBe('removed');
  });
  it('summarizes an attach', () => {
    const status = { projectKey: 'NRT', state: 'gated' as const, workflows: [], issueTypes: [], checkedAt: '2026-11-30T03:00:00.000Z' };
    expect(
      changeSummary({ projectKey: 'NRT', changed: ['A'], skipped: ['jira (not-editable)'], errors: [], status }),
    ).toBe('Changed: A. Left alone: jira (not-editable).');
    expect(changeSummary({ projectKey: 'NRT', changed: [], skipped: [], errors: [], status })).toBe(
      'Nothing to change.',
    );
  });
  it('passes a check only when every Done transition was blocked and a determination let it through', () => {
    expect(blockCheckSummary(check()).ok).toBe(true);
    expect(blockCheckSummary(check({ passedWithDetermination: false })).ok).toBe(false);
    expect(blockCheckSummary(check({ leaked: true })).text).toMatch(/does not hold/);
    expect(blockCheckSummary(check({ attempts: [] })).text).toMatch(/No Done transition/);
    expect(blockCheckSummary(check({ error: 'HTTP 500' })).text).toBe('The check stopped: HTTP 500');
  });
  it('reports each attempt and whether the test request is gone', () => {
    expect(attemptLine(blocked)).toBe(
      'Waiting for support → Resolved via "Resolve": HTTP 400, blocked by the gate',
    );
    expect(deletionNote(check())).toBe('The test request NRT-900 was deleted.');
    expect(deletionNote(check({ deleted: false }))).toBe(
      'Delete the test request NRT-900 by hand: Nightround could not.',
    );
    expect(deletionNote(check({ issueKey: null, deleted: false }))).toBe('No test request was created.');
  });
});

describe('measurement helpers', () => {
  const metrics = {
    total: 4,
    complaints: 2,
    nonComplaints: 2,
    tp: 2,
    fn: 0,
    fp: 1,
    tn: 1,
    recall: 1,
    falseAlarmRate: 0.5,
    precision: 2 / 3,
    harmRecall: null,
  };
  const report = (set: EvalReport['set'], withRows: boolean): EvalReport => ({
    runId: 'run-1',
    set,
    model: 'claude-haiku-5-5',
    startedAt: '2026-11-30T03:00:00.000Z',
    finishedAt: '2026-11-30T03:02:00.000Z',
    metrics,
    fallbacks: { 'llm-error': 1 },
    llmCalls: 4,
    inputTokens: 4000,
    outputTokens: 1200,
    p95CallMs: 5200,
    ...(withRows
      ? {
          rows: [
            { id: 'D01', label: 'complaint', harm: true, scenario: 's', verdict: 'likely', flagged: true, mode: 'hybrid', fallbackReason: null },
            { id: 'D02', label: 'not_complaint', harm: false, scenario: 's', verdict: 'possible', flagged: true, mode: 'hybrid', fallbackReason: null },
          ],
        }
      : {}),
  });

  it('offers the three eval sets', () => {
    expect(EVAL_SET_NAMES).toEqual([...EVAL_SETS]);
  });
  it('formats rates', () => {
    expect(percent(2 / 3)).toBe('66.7%');
    expect(percent(null)).toBe('n/a');
  });
  it('lists misses and false alarms for a dev set', () => {
    expect(missedIds(report('dev', true).rows)).toEqual({ missed: [], falseAlarms: ['D02'] });
    expect(reportLines(report('dev', true)).body.at(-1)).toBe('Missed: none. False alarms: D02.');
  });
  it('shows totals only for the blind set', () => {
    const lines = reportLines(report('blind', false));
    expect(lines.title).toBe('blind · claude-haiku-5-5 · 2026-11-30 03:00 UTC');
    expect(lines.body.join(' ')).not.toMatch(/Missed|False alarms:/);
    expect(lines.body[0]).toBe(
      '4 tickets (2 complaints): recall 100%, harm recall n/a, precision 66.7%, false alarm rate 50%.',
    );
    expect(lines.body[1]).toBe('LLM: 4 calls, 4000 input and 1200 output tokens, p95 5.2 s per call.');
    expect(lines.body[2]).toBe('Fallbacks: llm-error 1.');
  });
});
```

Run: `npx vitest run apps/forge/test/ui/admin-labels.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 2: Implement** `apps/forge/static/app/src/admin/admin-labels.ts`:

```ts
import type { EvalRow } from '@nightround/screening';
import type {
  AdminState,
  BlockAttempt,
  BlockCheck,
  EvalReport,
  GateChange,
  GateState,
  WorkflowGate,
  WorkflowGateState,
} from '../../../../src/api-types';
import { type Appearance, shortTime } from '../shared/labels';

/** domain/jobs.ts EVAL_SETS, without zod at run time; the test keeps them in step. */
export const EVAL_SET_NAMES = ['dev', 'dev2', 'blind'] as const;

export const GATE_STATE_TEXT: Record<WorkflowGateState, string> = {
  gated: 'Gated',
  'partly-gated': 'Partly gated',
  'not-gated': 'Not gated',
  'not-editable': 'Cannot be edited (managed by Jira)',
  shared: 'Shared with other projects',
};

export const gateAppearance = (state: WorkflowGateState | GateState): Appearance =>
  state === 'gated' ? 'success' : state === 'partly-gated' ? 'moved' : 'removed';

export const canCheck = (workflow: WorkflowGate) =>
  workflow.state === 'gated' || workflow.state === 'partly-gated';

export function parseProjectKeys(text: string): string[] {
  const keys = text
    .split(/[\s,;]+/)
    .map((key) => key.trim().toUpperCase())
    .filter((key) => key.length > 0);
  return [...new Set(keys)];
}

export const percent = (value: number | null) =>
  value === null ? 'n/a' : `${Math.round(value * 1000) / 10}%`;

export function llmLine(llm: AdminState['llm']): string {
  const state = llm.enabled ? 'LLM on' : 'LLM off (NIGHTROUND_LLM_ENABLED)';
  return `${state} · ${llm.model ?? 'model unknown'} · ${llm.usedToday} of ${llm.cap} calls used today (UTC)`;
}

/** Usage against the daily cap (spec §5.3): near from 80%, reached at the cap. */
export function usageLevel(
  used: number,
  cap: number,
): { level: 'ok' | 'near' | 'reached'; ratio: number; note: string | null } {
  if (cap <= 0 || used >= cap) {
    return {
      level: 'reached',
      ratio: 1,
      note: 'Daily LLM limit reached: live triage is rules only until 00:00 UTC.',
    };
  }
  const ratio = used / cap;
  if (ratio >= 0.8) return { level: 'near', ratio, note: `${cap - used} LLM calls left today.` };
  return { level: 'ok', ratio, note: null };
}

export function changeSummary(change: GateChange): string {
  const parts: string[] = [];
  if (change.changed.length > 0) parts.push(`Changed: ${change.changed.join(', ')}.`);
  if (change.skipped.length > 0) parts.push(`Left alone: ${change.skipped.join(', ')}.`);
  if (change.errors.length > 0) parts.push(`Jira refused: ${change.errors.join(' ')}`);
  return parts.join(' ') || 'Nothing to change.';
}

export function attemptLine(attempt: BlockAttempt): string {
  const result = attempt.blockedByGate
    ? 'blocked by the gate'
    : attempt.httpStatus < 300
      ? 'went through'
      : 'refused for another reason';
  return `${attempt.from} → ${attempt.to} via "${attempt.transition}": HTTP ${attempt.httpStatus}, ${result}`;
}

/** S2: every Done transition must be refused by the gate, and a determination must let one pass. */
export function blockCheckSummary(check: BlockCheck): { ok: boolean; text: string } {
  if (check.error) return { ok: false, text: `The check stopped: ${check.error}` };
  if (check.leaked) {
    return {
      ok: false,
      text: 'A Done transition went through without a determination. The gate does not hold on this workflow.',
    };
  }
  if (check.attempts.length === 0) {
    return { ok: false, text: 'No Done transition was reachable from the test request.' };
  }
  const allBlocked = check.attempts.every((a) => a.blockedByGate);
  const passed = check.passedWithDetermination === true;
  return {
    ok: allBlocked && passed,
    text: `${check.attempts.length} Done transitions tried: ${allBlocked ? 'all were blocked by the gate' : 'some were refused for another reason'}. With a determination the request ${passed ? 'resolved' : 'did not resolve'}.`,
  };
}

export function deletionNote(check: BlockCheck): string {
  if (!check.issueKey) return 'No test request was created.';
  return check.deleted
    ? `The test request ${check.issueKey} was deleted.`
    : `Delete the test request ${check.issueKey} by hand: Nightround could not.`;
}

export function missedIds(
  rows: EvalRow[] | undefined,
): { missed: string[]; falseAlarms: string[] } | null {
  if (!rows) return null;
  return {
    missed: rows.filter((r) => r.label === 'complaint' && !r.flagged).map((r) => r.id),
    falseAlarms: rows.filter((r) => r.label === 'not_complaint' && r.flagged).map((r) => r.id),
  };
}

export function reportLines(report: EvalReport): { title: string; body: string[] } {
  const m = report.metrics;
  const p95 = report.p95CallMs === null ? 'n/a' : `${(report.p95CallMs / 1000).toFixed(1)} s`;
  const fallbacks = Object.entries(report.fallbacks)
    .map(([reason, count]) => `${reason} ${count}`)
    .join(', ');
  const body = [
    `${m.total} tickets (${m.complaints} complaints): recall ${percent(m.recall)}, harm recall ${percent(m.harmRecall)}, precision ${percent(m.precision)}, false alarm rate ${percent(m.falseAlarmRate)}.`,
    `LLM: ${report.llmCalls} calls, ${report.inputTokens} input and ${report.outputTokens} output tokens, p95 ${p95} per call.`,
    `Fallbacks: ${fallbacks || 'none'}.`,
  ];
  const misses = missedIds(report.rows);
  if (misses) {
    body.push(
      `Missed: ${misses.missed.join(', ') || 'none'}. False alarms: ${misses.falseAlarms.join(', ') || 'none'}.`,
    );
  }
  return { title: `${report.set} · ${report.model} · ${shortTime(report.startedAt)}`, body };
}
```

Run: `npx vitest run apps/forge/test/ui/admin-labels.test.ts`
Expected: PASS.

- [ ] **Step 3: Write the admin entry.** `apps/forge/static/app/admin/index.html` is the panel's `index.html` with `<title>Nightround setup</title>`. `apps/forge/static/app/admin/main.tsx` is the panel's `main.tsx` with `import { App } from '../src/admin/App';`.

- [ ] **Step 4: Write the admin components.** Re-read the notes from Task 9 Step 0 (invoke `premium-product-ui` again if it is no longer in context). Then invoke `design:ux-copy` and review the page's strings: the intro, the settings labels and help, the gate states, the block-check confirmation (it must say plainly that a test request is created and deleted), the result and error messages, and the measurement card. `DECISION_SUPPORT` and `GATE_ERROR_MESSAGE` stay word for word. Then invoke `dataviz` for the two places that show figures: the usage meter below (usage against the daily cap, with the figures in text so the bar is never the only carrier) and the measurement report lines. Keep ADS tokens for every colour and no chart library; a change the skill asks for goes into `UsageMeter.tsx`, `admin-labels.ts` and their tests in this step.

`apps/forge/static/app/src/admin/UsageMeter.tsx`:

```tsx
import { Stack, Text } from '@atlaskit/primitives';
import { usageLevel } from './admin-labels';

const FILL = {
  ok: 'var(--ds-background-brand-bold, #0c66e4)',
  near: 'var(--ds-background-warning-bold, #f5cd47)',
  reached: 'var(--ds-background-danger-bold, #c9372c)',
} as const;

/** LLM calls today against the daily cap. The bar is decoration; the text carries the figures. */
export function UsageMeter({ used, cap }: { used: number; cap: number }) {
  const usage = usageLevel(used, cap);
  return (
    <Stack space="space.050">
      <div
        aria-hidden="true"
        style={{
          height: 6,
          maxWidth: 320,
          borderRadius: 3,
          overflow: 'hidden',
          background: 'var(--ds-background-neutral, #091e420f)',
        }}
      >
        <div
          style={{
            width: `${Math.round(usage.ratio * 100)}%`,
            height: '100%',
            background: FILL[usage.level],
          }}
        />
      </div>
      {usage.note && <Text size="small">{usage.note}</Text>}
    </Stack>
  );
}
```

`apps/forge/static/app/src/admin/Settings.tsx`:

```tsx
import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import Textfield from '@atlaskit/textfield';
import { useState } from 'react';
import type { AdminState, UserOption } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { Field } from '../shared/Field';
import { parseProjectKeys } from './admin-labels';

type Reviewer = AdminState['settings']['reviewers'][number];

/** Spec §6.3: protected projects, designated reviewers, the daily LLM cap. */
export function SettingsCard({
  admin,
  onSaved,
}: {
  admin: AdminState;
  onSaved: (next: AdminState) => void;
}) {
  const [projects, setProjects] = useState(admin.settings.protectedProjects.join(', '));
  const [reviewers, setReviewers] = useState<Reviewer[]>(admin.settings.reviewers);
  const [cap, setCap] = useState(String(admin.settings.dailyLlmCap));
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<UserOption[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async () => {
    try {
      setFound(await call<UserOption[]>('findUsers', { query }));
    } catch (error) {
      setNote({ ok: false, text: messageOf(error) });
    }
  };

  const add = (user: UserOption) => {
    if (!reviewers.some((r) => r.accountId === user.accountId)) setReviewers([...reviewers, user]);
    setFound([]);
    setQuery('');
  };

  const save = async () => {
    setBusy(true);
    try {
      const next = await call<AdminState>('saveSettings', {
        protectedProjects: parseProjectKeys(projects),
        reviewers: reviewers.map((r) => r.accountId),
        dailyLlmCap: Number(cap),
      });
      setReviewers(next.settings.reviewers);
      setNote({ ok: true, text: 'Saved.' });
      onSaved(next);
    } catch (error) {
      setNote({ ok: false, text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small">Settings</Heading>
      <Field label="Protected projects (project keys, comma separated)" htmlFor="nr-projects">
        <Textfield
          id="nr-projects"
          value={projects}
          onChange={(e) => setProjects(e.currentTarget.value)}
        />
      </Field>
      <Field label="Complaint reviewers">
        {reviewers.length === 0 && (
          <Text size="small" color="color.text.subtle">
            None yet. Saving with nobody listed makes you the reviewer.
          </Text>
        )}
        {reviewers.map((r) => (
          <Inline key={r.accountId} space="space.100" alignBlock="center">
            <Text>{r.displayName ?? r.accountId}</Text>
            <Button
              appearance="subtle"
              spacing="compact"
              onClick={() => setReviewers(reviewers.filter((x) => x.accountId !== r.accountId))}
            >
              Remove
            </Button>
          </Inline>
        ))}
        <Inline space="space.100">
          <Textfield
            aria-label="Find a person"
            placeholder="Find a person by name"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Button isDisabled={query.trim().length < 2} onClick={() => void search()}>
            Search
          </Button>
        </Inline>
        {found.map((user) => (
          <Inline key={user.accountId} space="space.100" alignBlock="center">
            <Text>{user.displayName}</Text>
            <Button spacing="compact" onClick={() => add(user)}>
              Add
            </Button>
          </Inline>
        ))}
      </Field>
      <Field label="LLM calls per day (cap)" htmlFor="nr-cap">
        <Textfield
          id="nr-cap"
          type="number"
          min={0}
          max={10000}
          value={cap}
          onChange={(e) => setCap(e.currentTarget.value)}
        />
      </Field>
      {note && (
        <SectionMessage appearance={note.ok ? 'success' : 'error'}>
          <Text>{note.text}</Text>
        </SectionMessage>
      )}
      <Inline>
        <Button appearance="primary" isLoading={busy} onClick={() => void save()}>
          Save settings
        </Button>
      </Inline>
    </Stack>
  );
}
```

`apps/forge/static/app/src/admin/Gate.tsx`:

```tsx
import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import { useState } from 'react';
import type {
  AdminState,
  BlockCheck,
  GateChange,
  ProjectGate,
  WorkflowGate,
} from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { shortTime } from '../shared/labels';
import {
  attemptLine,
  blockCheckSummary,
  canCheck,
  changeSummary,
  deletionNote,
  GATE_STATE_TEXT,
  gateAppearance,
} from './admin-labels';

function BlockCheckResult({ check }: { check: BlockCheck }) {
  const summary = blockCheckSummary(check);
  return (
    <SectionMessage
      appearance={summary.ok ? 'success' : 'error'}
      title={summary.ok ? 'The gate holds' : 'The gate did not hold'}
    >
      <Stack space="space.050">
        <Text>{summary.text}</Text>
        {check.attempts.map((attempt) => (
          <Text key={`${attempt.from}|${attempt.transition}|${attempt.to}`} size="small">
            {attemptLine(attempt)}
          </Text>
        ))}
        <Text size="small">{deletionNote(check)}</Text>
      </Stack>
    </SectionMessage>
  );
}

function WorkflowRow({
  projectKey,
  workflow,
  typeName,
}: {
  projectKey: string;
  workflow: WorkflowGate;
  typeName: (id: string) => string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BlockCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      setResult(await call<BlockCheck>('checkGate', { projectKey, workflowId: workflow.id }));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text weight="bold">{workflow.name}</Text>
        <Lozenge appearance={gateAppearance(workflow.state)}>
          {GATE_STATE_TEXT[workflow.state]}
        </Lozenge>
        <Text size="small">
          {workflow.gatedTransitions} of {workflow.doneTransitions} Done transitions gated
        </Text>
      </Inline>
      <Text size="small" color="color.text.subtle">
        Issue types: {workflow.issueTypeIds.map(typeName).join(', ') || 'none'}
      </Text>
      {canCheck(workflow) &&
        (confirming ? (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text size="small">
              This creates a test request in {projectKey}, tries every Done transition, then
              deletes it.
            </Text>
            <Button appearance="warning" spacing="compact" onClick={() => void run()}>
              Run the check
            </Button>
            <Button appearance="subtle" spacing="compact" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </Inline>
        ) : (
          <Inline>
            <Button spacing="compact" isLoading={busy} onClick={() => setConfirming(true)}>
              Run block check
            </Button>
          </Inline>
        ))}
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {result && <BlockCheckResult check={result} />}
    </Stack>
  );
}

/** Spec §6.3 step 4: attach or remove the gate per project, and prove it with the S2 check. */
export function GateCard({
  projectKey,
  record,
}: {
  projectKey: string;
  record: AdminState['gates'][string] | null;
}) {
  const [gate, setGate] = useState<ProjectGate | null>(null);
  const [change, setChange] = useState<GateChange | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run<T>(what: string, request: () => Promise<T>, done: (result: T) => void) {
    setBusy(what);
    setError(null);
    try {
      done(await request());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  const read = () => run('read', () => call<ProjectGate>('gateStatus', { projectKey }), setGate);
  const changeGate = (mode: 'attach' | 'remove') =>
    run(
      mode,
      () => call<GateChange>(mode === 'attach' ? 'attachGate' : 'removeGate', { projectKey }),
      (result) => {
        setChange(result);
        setGate(result.status);
      },
    );
  const typeName = (id: string) => gate?.issueTypes.find((t) => t.id === id)?.name ?? id;
  const shown = gate?.state ?? record?.state ?? null;

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">Resolve gate: {projectKey}</Heading>
        {shown && (
          <Lozenge appearance={gateAppearance(shown)} isBold>
            {GATE_STATE_TEXT[shown]}
          </Lozenge>
        )}
      </Inline>
      {!gate && record && (
        <Text size="small" color="color.text.subtle">
          Last read {shortTime(record.checkedAt)}.
        </Text>
      )}
      <Inline space="space.100">
        <Button isLoading={busy === 'read'} onClick={() => void read()}>
          Read gate status
        </Button>
        <Button
          appearance="primary"
          isLoading={busy === 'attach'}
          onClick={() => void changeGate('attach')}
        >
          Attach gate
        </Button>
        <Button
          appearance="subtle"
          isLoading={busy === 'remove'}
          onClick={() => void changeGate('remove')}
        >
          Remove gate
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {change && (
        <SectionMessage appearance={change.errors.length > 0 ? 'error' : 'success'}>
          <Text>{changeSummary(change)}</Text>
        </SectionMessage>
      )}
      {gate?.workflows.map((workflow) => (
        <WorkflowRow
          key={workflow.id}
          projectKey={projectKey}
          workflow={workflow}
          typeName={typeName}
        />
      ))}
    </Stack>
  );
}
```

`apps/forge/static/app/src/admin/Measurement.tsx`:

```tsx
import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives';
import { useCallback, useEffect, useState } from 'react';
import type { EvalReport } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { EVAL_SET_NAMES, reportLines } from './admin-labels';

function ReportView({ report }: { report: EvalReport }) {
  const lines = reportLines(report);
  return (
    <Stack space="space.050">
      <Text weight="bold">{lines.title}</Text>
      {lines.body.map((line) => (
        <Text key={line} size="small">
          {line}
        </Text>
      ))}
    </Stack>
  );
}

/** Ruling R9: the live LLM measurement, development only. Blind reports carry totals only. */
export function MeasurementCard() {
  const [reports, setReports] = useState<EvalReport[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setReports(await call<EvalReport[]>('evalReports'));
    } catch (error) {
      setNote(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = async (set: EvalReport['set']) => {
    setBusy(true);
    try {
      const { runId } = await call<{ runId: string }>('startEval', { set });
      setNote(`Started ${set} as run ${runId.slice(0, 8)}. It takes a few minutes; then refresh.`);
    } catch (error) {
      setNote(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small">Measurement (development only)</Heading>
      <Text size="small" color="color.text.subtle">
        Runs an eval set through the live LLM path. The blind set reports totals only.
      </Text>
      <Inline space="space.100" shouldWrap>
        {EVAL_SET_NAMES.map((set) => (
          <Button key={set} isDisabled={busy} onClick={() => void start(set)}>
            Measure {set}
          </Button>
        ))}
        <Button appearance="subtle" onClick={() => void refresh()}>
          Refresh reports
        </Button>
      </Inline>
      {note && <Text size="small">{note}</Text>}
      {reports.map((report) => (
        <ReportView key={report.runId} report={report} />
      ))}
    </Stack>
  );
}
```

`apps/forge/static/app/src/admin/App.tsx`:

```tsx
import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { useEffect, useState } from 'react';
import type { AdminState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { DECISION_SUPPORT } from '../shared/labels';
import { llmLine } from './admin-labels';
import { GateCard } from './Gate';
import { MeasurementCard } from './Measurement';
import { SettingsCard } from './Settings';
import { UsageMeter } from './UsageMeter';

export function App() {
  const [admin, setAdmin] = useState<AdminState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call<AdminState>('getAdmin').then(setAdmin, (e: unknown) => setError(messageOf(e)));
  }, []);

  if (!admin) {
    return error ? (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Spinner label="Loading" />
    );
  }
  return (
    <Box padding="space.300">
      <Stack space="space.400">
        <Stack space="space.100">
          <Heading size="large">Nightround setup</Heading>
          <Text>
            Nightround screens Jira Service Management requests for possible complaints and blocks
            Resolve until a determination is recorded.
          </Text>
          <Text size="small">{DECISION_SUPPORT}</Text>
          <Text size="small" color="color.text.subtle">
            {llmLine(admin.llm)}
          </Text>
          <UsageMeter used={admin.llm.usedToday} cap={admin.llm.cap} />
        </Stack>
        <SettingsCard admin={admin} onSaved={setAdmin} />
        {admin.settings.protectedProjects.map((key) => (
          <GateCard key={key} projectKey={key} record={admin.gates[key] ?? null} />
        ))}
        {admin.development && <MeasurementCard />}
      </Stack>
    </Box>
  );
}
```

- [ ] **Step 5: Build both UIs and add the admin page to the manifest.** In `apps/forge/package.json` set `"build:ui": "vite build --config static/app/vite.config.ts --mode panel && vite build --config static/app/vite.config.ts --mode admin"`. In `apps/forge/manifest.yml` add after the `jira:issuePanel` block:

```yaml
  jira:adminPage:
    - key: nightround-setup
      resource: admin
      resolver:
        function: admin-resolver-fn
      title: Nightround setup
```

at the end of the `function:` list:

```yaml
    - key: admin-resolver-fn
      handler: index.adminResolver
```

and under `resources:`:

```yaml
  - key: admin
    path: static/app/dist/admin
```

Run: `npm run build -w @nightround/forge && npm run format && npm run check`
Expected: PASS; `static/app/dist/admin/index.html` exists.

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t10-lint forge lint`
Expected: exit 0 and no error lines.

Run: `echo "# budget (premium-product-ui, from Task 9 Step 0): <value>" | bash apps/forge/scripts/save-proof.sh t10-bundle "bundle budget"`, with the budget written in, then `bash apps/forge/scripts/proof.sh t10-bundle node scripts/bundle-size.mjs static/app/dist/admin`
Expected: the gzip total is within the budget. If it is over, make the bundle smaller and measure again; the budget does not move.

- [ ] **Step 5b: Accessibility audit of the code.** Invoke `design:accessibility-review` and audit the admin page as Task 9 Step 7b did the panel: labelled inputs (the reviewer search field has `aria-label`), a heading order with no skipped level, the block-check confirmation reachable and cancellable by keyboard, gate states and the usage level said in words, never by colour alone, and errors that name what to do. Fix what fails, then:
Run: `bash apps/forge/scripts/save-proof.sh t10-a11y "WCAG 2.1 AA code audit of the admin page (design:accessibility-review)" < <scratch file>`
The live half (both Jira themes, keyboard use in the real page) runs in Task 11 Step 5b.

- [ ] **Step 6: Commit**

```bash
git add apps/forge/static/app/admin apps/forge/static/app/src/admin apps/forge/test/ui/admin-labels.test.ts apps/forge/package.json apps/forge/manifest.yml docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t10-lint.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t10-bundle.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t10-a11y.txt
git status --short
git commit -m "feat(forge): Nightround setup admin page

Settings (protected projects, reviewers, daily LLM cap), gate status per
project with attach, remove and the S2 block check behind a confirmation,
and the development-only measurement card. Blind reports show totals only.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Deploy, install and set up on the dev site

**Files:**
- Evidence (all under `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/`): `t11-whoami.txt`, `t11-lint.txt`, `t11-deploy.txt`, `t11-install.txt`, `t11-logs.txt`, `t11-project.txt`, `t11-setup.txt`, `t11-admin-review.txt`, `t11-gate.txt`, `t11-block-check.txt`

**Interfaces:**
- Consumes: the deployable app from Tasks 8–10; `proof.sh`, `save-proof.sh` (Task 3); the admin page (Task 10).
- Produces: the app installed on `<demo-site>` in the development environment; project `NRT` protected, with the user as reviewer, the daily cap at 300, and the gate attached to every editable workflow. Tasks 12 and 13 rely on this state.

**How live proof is taken in Tasks 11–13.** Commands go through `proof.sh`. Text from the browser pane goes into a scratch file in the session scratchpad, then through `save-proof.sh <name> "<what>" < <scratch file>`. A REST reply is read by opening its GET URL in the browser pane (the user's own session) and copying the JSON with `get_page_text`. Save only the fields the step names: never `author`, `reporter`, `assignee`, `creator`, `lead`, `displayName`, `avatarUrls` or `emailAddress`. The Custom UI panel lives in an iframe; read it with `read_page` or `get_page_text`, and if its text is not reachable, take a screenshot and type out what it shows, with the line `# transcribed from a screenshot`. Write a person's name as `<reviewer>`. Never commit a screenshot that shows a hostname, a name or an avatar.

- [ ] **Step 1: Check the Forge login**

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t11-whoami forge whoami`
Expected: exit 0 and `Logged in as <email>` (masked). If it fails, stop and ask the user to run this in their own PowerShell terminal, then run the step again:

```powershell
& "C:\Users\eric\AppData\Roaming\nvm\v24.22.2\node.exe" E:\1Hackathon2026\atlassian-hackathon\.claude\worktrees\plan-3-core-app\node_modules\@forge\cli\out\bin\cli.js login
```

- [ ] **Step 2: Build, lint and deploy**

Run: `npm run build -w @nightround/forge`
Expected: both Vite builds finish; `apps/forge/static/app/dist/panel/index.html` and `apps/forge/static/app/dist/admin/index.html` exist.

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t11-lint forge lint`
Expected: exit 0, no error lines.

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t11-deploy forge deploy -e development --non-interactive`
Expected: exit 0 and a line saying the app was deployed to the development environment. This is the app's first deploy, so no `--approve MAJOR_VERSION_RULE` is needed; if the CLI asks for one, stop and ask the user.

- [ ] **Step 3: First install (the user)**

Ask the user in chat for a yes to install the development app on `<demo-site>`; the CLI warns that it is a production site and asks to confirm the scopes, as in Plan 2 (`s9-install-user.txt`). On the yes, the user runs it in their own PowerShell terminal:

```powershell
cd E:\1Hackathon2026\atlassian-hackathon\.claude\worktrees\plan-3-core-app\apps\forge; & "C:\Users\eric\AppData\Roaming\nvm\v24.22.2\node.exe" ..\..\node_modules\@forge\cli\out\bin\cli.js install -e development --site <demo-site> --product jira
```

Save the output the user pastes into a scratch file, then:
Run: `bash apps/forge/scripts/save-proof.sh t11-install "first install, run by the user in their terminal" < <scratch file>`
Expected: the file holds `Install in Jira complete!` and no hostname.

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t11-logs forge logs -e development -n 50`
Expected: a `schema ready` line from `on-lifecycle-fn`. If the installed event has not run yet, there is no line; the SQL adapters run the migrations before their first query, so go on and look again after Step 5.

- [ ] **Step 4: Create the test project NRT (the user's yes)**

Ask the user in chat for a yes to create the company-managed Jira Service Management project "Nightround Plan 3 test" with key `NRT` from the template the S1 spike used for NRPA and NRPB (`com.atlassian.servicedesk:simplified-external-service-desk`, ruling R11). On the yes, create it in the browser pane: Projects → Create project → Service management → that template → company-managed → name and key as above. If the template picker does not make the template plain, ask the user to pick it.

Open `https://<demo-site>/rest/api/3/project/NRT` in the browser pane and save only `key`, `name`, `projectTypeKey`, `style` and `simplified`:
Run: `bash apps/forge/scripts/save-proof.sh t11-project "GET /rest/api/3/project/NRT, trimmed" < <scratch file>`
Expected: `"projectTypeKey":"service_desk"`, `"style":"classic"`, `"simplified":false`. A `next-gen` style means a team-managed project: stop and ask the user.

- [ ] **Step 5: Save the settings**

Open Jira settings → Apps → "Nightround setup" in the browser pane. Enter `NRT` under protected projects, leave the reviewer list empty, keep the cap at 300 and press **Save settings**.
Expected: "Saved.", one reviewer listed (the user), and the LLM line `LLM on · claude-haiku-… · 0 of 300 calls used today (UTC)`. Save the page text with the reviewer's name written as `<reviewer>`:
Run: `bash apps/forge/scripts/save-proof.sh t11-setup "Nightround setup after saving" < <scratch file>`

- [ ] **Step 5b: Review the live admin page (before it is called done)**

With `premium-product-ui` loaded, look at the page at three widths (`resize_window` presets `mobile`, `tablet`, `desktop`) and in both themes (`resize_window` with `colorScheme` `light`, then `dark`). Jira follows the browser's scheme only when the user's Jira theme is set to match the browser; if the page does not change, ask the user to switch their Jira theme (it is their account setting; do not change it yourself), and switch back afterwards. Apply the skill's three-lens screenshot review. Then invoke `design:accessibility-review` for the live half of the WCAG 2.1 AA audit: contrast of text, lozenges and the usage meter in both themes; the whole page by keyboard alone (Tab through settings, search and add a reviewer, Save, Read gate status, open and cancel the block-check confirmation) with a visible focus ring at each stop; nothing said by colour alone. Fix what fails in Task 10's code with tests, rebuild, redeploy through `proof.sh` (append to `t11-deploy`), and look again. Save the findings, each with its fix or "passes":
Run: `bash apps/forge/scripts/save-proof.sh t11-admin-review "admin page: 3 widths x 2 themes, three-lens review, live WCAG 2.1 AA audit" < <scratch file>`
Do not commit screenshots that show a hostname, a name or an avatar.

- [ ] **Step 6: Attach the gate**

On the same page, in the "Resolve gate: NRT" card, press **Read gate status**, then **Attach gate**, then **Read gate status** again.
Expected, as S1 recorded for this template: the two project workflows ("Service Request Fulfilment" and "Jira Service Management default workflow", with or without an `NRT:` prefix) go from "Not gated" to "Gated", and the system workflow `jira` stays "Cannot be edited (managed by Jira)". The project shows "Partly gated" and the card lists the issue types on `jira`; write them down, Task 12 needs one. If the workflows differ from these, record what is there and ask the user before going on.
Run: `bash apps/forge/scripts/save-proof.sh t11-gate "gate status before and after Attach gate" < <scratch file>`

- [ ] **Step 7: Run the block check on each gated workflow (the user's yes)**

Ask the user in chat for a yes: for each gated workflow the check creates a test request "Nightround gate check (test)" in NRT, tries every Done transition without a determination, writes a determination as the app, tries again, then deletes the request. On the yes, press **Run block check** and then **Run the check** on each gated workflow.
Expected for each: "The gate holds", every attempt line ending `blocked by the gate`, "With a determination the request resolved.", and "The test request NRT-<n> was deleted.". If a request was not deleted, tell the user its key; do not delete it another way without their word.
Run: `bash apps/forge/scripts/save-proof.sh t11-block-check "block check per gated workflow" < <scratch file>`

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t11-logs forge logs -e development -n 50`
Expected: `settings saved`, `gate attach` with `errors: 0`, and one `gate check` line per workflow with `leaked: false`. The test requests are seeded with `historical: true`, so no `triage written` line for them.

- [ ] **Step 8: Commit the evidence**

```bash
git add docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-whoami.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-lint.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-deploy.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-install.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-logs.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-project.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-setup.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-admin-review.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-gate.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t11-block-check.txt
git status --short
grep -rIlE "atlassian\.net|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}|\b[0-9a-f]{24}\b|712020:" docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence || true
git commit -m "test(forge): deploy, install and attach the gate on the dev site

Masked proof of the first deploy and install, the NRT test project, the
saved settings, the gate attach and the block check on each gated workflow.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: the `grep` prints nothing. If it prints a file, fix `mask.sed`, re-mask that file and look again before committing.

---

### Task 12: Live end-to-end checks on NRT

**Files:**
- Evidence: `t12-triage.txt`, `t12-panel.txt`, `t12-panel-perf.txt`, `t12-panel-review.txt`, `t12-retriage.txt`, `t12-resolve-blocked.txt`, `t12-determination.txt`, `t12-jql.txt`, `t12-fast-path.txt`, `t12-safety-net.txt`, `t12-forged.txt`, `t12-kill-switch.txt`, `t12-logs.txt` (same folder)

**Interfaces:**
- Consumes: Task 11's installed app, settings and gate; the panel (Task 9); the triggers, consumer and safety net (Tasks 6, 8).
- Produces: proof that each "done means" item of the brief holds on the live site. No code changes. If a check fails, stop, use superpowers:systematic-debugging, fix it in the task that owns the code (with a test), redeploy, and run the check again; record the failure and the fix in the handoff file (Task 13).

Tickets are created in the browser pane with Jira's **Create** button, in project NRT. Wait for triage by reading `forge logs`; it usually lands within 30 seconds (S7: p95 5.2 s per LLM call).

- [ ] **Step 1: A new ticket is triaged with the LLM**

Create a request of an issue type on a gated workflow (for example the one the "Service Request Fulfilment" row lists), with:
- Summary: `Glucose went up to 320 after a cartridge change`
- Description: `I changed the cartridge (01)09520000123451(17)271231(10)2406A this morning. Two hours later my glucose went up to 320 and the pump showed no alarm.`

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-logs forge logs -e development -n 30`
Expected: `on-issue-created` and `triage written` for the new key with `reason: "created"`, `mode: "hybrid"`, `fallbackReason: null`, `llmCalls: 1`.

Open `https://<demo-site>/rest/api/3/issue/<key>/properties/nightround-triage` and save the `value` object.
Run: `bash apps/forge/scripts/save-proof.sh t12-triage "nightround-triage on the UDI ticket" < <scratch file>`
Expected: `schemaVersion: 1`, `verdict` `likely` or `possible`, `harmSignal: true`, `mode: "hybrid"`, a `claude-haiku-…` model, `rulesVersion: "1.1.0"`, a 64-character `contentHash`, at most 3 evidence items with no `author`, and `udis[0]` = `{issuer: "GS1", di: "09520000123451", lot: "2406A", expiry: "2027-12-31", valid: true}`.

- [ ] **Step 2: The panel shows the suggestion**

Open the request. In the "Complaint determination" panel:
Expected: the chip "Determination required"; "Nightround suggests; a reviewer decides."; the triage card with the verdict lozenge, "Harm signal" and "Rules + LLM"; the LLM's reason; the device line `GS1 DI 09520000123451 · lot 2406A · expires 2027-12-31`; at least one quoted line with "From the description"; the fast-path reason "Triage found a harm signal. A reviewer must decide."; and the "Record the determination" form. No "Gate not active" warning.
Run: `bash apps/forge/scripts/save-proof.sh t12-panel "panel on the UDI ticket" < <scratch file>`

- [ ] **Step 2b: Measure the panel and review it live (before it is called done)**

Load time: reload the request five times and read the console line `nightround panel ready in <N> ms` each time (`read_console_messages` with pattern `nightround panel ready`). If the panel's iframe console is not reachable from the pane, say so in the proof file and ask the user to read the five lines from their browser's DevTools console instead; do not estimate. Write the budget from Task 9 Step 0 first, then the five values, the median and the max:
Run: `bash apps/forge/scripts/save-proof.sh t12-panel-perf "panel time to first state, 5 loads, against the premium-product-ui budget" < <scratch file>`
If the median is over the budget, find the cause (bundle, resolver time in `forge logs`, or the Jira page), fix it in Task 9's or Task 7's code, redeploy, and measure again. The budget does not move.

Review: with `premium-product-ui` loaded, look at this request's panel at three widths (`resize_window` presets `mobile`, `tablet`, `desktop`) and in both themes, switching themes as in Task 11 Step 5b, and apply the skill's three-lens review. Then invoke `design:accessibility-review` for the live half of the WCAG 2.1 AA audit: contrast of text and lozenges in both themes; the form by keyboard alone (Tab order, arrow keys in the radio groups, Space on checkboxes, the date field, Enter on **Record determination**) with a visible focus ring at each stop; the harm signal, verdict and mismatch said in words, not only by colour. The triage card's settle-in plays once when Re-run brings a newer result (Step 3) and not at all with reduced motion (`resize_window` cannot emulate it; check that the rule is in the built CSS with `grep -c "prefers-reduced-motion" apps/forge/static/app/dist/panel/index.html`, expected `1`). Fix what fails with tests, redeploy, and look again. Save the findings, each with its fix or "passes":
Run: `bash apps/forge/scripts/save-proof.sh t12-panel-review "panel: 3 widths x 2 themes, three-lens review, live WCAG 2.1 AA audit" < <scratch file>`

- [ ] **Step 3: Re-run and comment re-triage**

Press **Re-run triage**. Expected: "Triage is running." appears and clears within a minute without a reload (the 5-second poll); `forge logs` shows `triage written` with `reason: "rerun"`, `cached: false`, `llmCalls: 1`.

Add a comment as the user: `Update: it happened again tonight, the pump beeped twice and then went quiet.` Expected: `on-issue-commented`, then `triage written` with `reason: "commented"`; the property's `at` is newer and its `contentHash` differs from Step 1.
Run: `bash apps/forge/scripts/save-proof.sh t12-retriage "re-run and comment re-triage: log lines and the new at/contentHash" < <scratch file>`

- [ ] **Step 4: Resolve is blocked without a determination**

On the same request choose the Done transition ("Resolve this issue" or "Mark as done"), fill the screen and submit.
Expected: Jira refuses with `A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2).`; after closing the dialog and reloading, the status is unchanged.
Run: `bash apps/forge/scripts/save-proof.sh t12-resolve-blocked "Resolve without a determination" < <scratch file>`

- [ ] **Step 5: A reviewer records a complaint, then Resolve passes**

In the panel form: outcome **Complaint**; keep the quoted allegation; tick **Performance** and **Safety**; Death **No**, Serious injury **Unknown**, Malfunction **Yes**; keep day 0; press **Record determination**.
Expected: the warning `Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, 0 days since day 0` shows before and after saving; the summary reads "Complaint, recorded by <reviewer> (reviewer) on …"; the chip turns to "Complaint". Then the Done transition goes through.

Open `https://<demo-site>/rest/api/3/issue/<key>/properties/nightround-determination` and save the `value`.
Expected: `outcome: "COMPLAINT"`, `path: "reviewer"`, a `recordId`, a 64-hex `hash`, `decidedBy` masked as `<account-id>`. `forge logs` shows `determination recorded` and, after the resolve, `on-issue-updated` with a `safety net` result that did not reopen (`state: "ok"`).
Run: `bash apps/forge/scripts/save-proof.sh t12-determination "determination property, panel summary and log lines" < <scratch file>`

- [ ] **Step 6: JQL finds the indexed properties**

Open `https://<demo-site>/rest/api/3/search/jql?jql=project%20%3D%20NRT%20AND%20nightroundOutcome%20%3D%20COMPLAINT&fields=key` and then the same with `nightroundVerdict%20%3D%20<verdict from Step 1>`. Save the `issues[].key` lists.
Expected: both contain the key from Step 1 (S4 saw a write searchable within 0.6 s).
Run: `bash apps/forge/scripts/save-proof.sh t12-jql "JQL on nightroundOutcome and nightroundVerdict" < <scratch file>`

- [ ] **Step 7: The fast path closes a routine question**

Create a request on a gated issue type with summary `How do I change the time format on the pump display?` and description `I would like to see 24-hour time on the home screen. Where is that setting?`.
Expected after triage: `verdict: "unlikely"`, `howTo: true`, `harmSignal: false`; the panel shows the "Phrased as a question" lozenge and the **Not a complaint: routine request** button. Press it. Expected: the summary reads "Not a complaint, recorded by <reviewer> (fast path)", the chip turns to "Not a complaint", and the Done transition goes through.
Run: `bash apps/forge/scripts/save-proof.sh t12-fast-path "fast path on a how-to request" < <scratch file>`

- [ ] **Step 8: The safety net reopens a ticket the gate cannot stop**

Create a request of an issue type that Task 11 Step 6 listed on the system workflow `jira`, with summary `Display flickers while the pump is charging`. Expected in the panel: the "Gate not active" warning. Without recording a determination, run the workflow's Done transition ("Resolve Issue").
Expected within a minute: `on-issue-updated` and `safety net` with `reopened: true` in `forge logs`; the request is back in an open status; an internal comment reads `Nightround reopened this request because it was resolved without a valid complaint determination. …`.

Open `https://<demo-site>/rest/api/3/issue/<key>/comment?expand=properties` and save, for the Nightround comment only: `id`, `jsdPublic`, the comment text, and the `sd.public.comment` and `nightround-note` property values. Then open `https://<demo-site>/rest/api/3/issue/<key>?fields=status,resolution` and save `fields.status.name` and `fields.resolution`.
Expected: `jsdPublic: false`, `sd.public.comment` = `{internal: true}`, an open status, `resolution: null` (Review Focus 4).
Run: `bash apps/forge/scripts/save-proof.sh t12-safety-net "safety net on the jira workflow" < <scratch file>`

- [ ] **Step 9: A forged determination property is caught (the user's yes)**

Review Focus 3: anyone with Edit Issue can write a well-formed property that passes the gate expression. Ask the user in chat for a yes to write one by hand on a new gated request. On the yes, create a request on a gated issue type with summary `Forged determination check`, then run this in the browser pane on that Jira page (same origin, the user's own session; it calls nothing outside the site), with `<key>` replaced:

```js
await fetch('/rest/api/3/issue/<key>/properties/nightround-determination', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', 'X-Atlassian-Token': 'no-check' },
  body: JSON.stringify({
    schemaVersion: 1,
    outcome: 'NOT_COMPLAINT',
    path: 'reviewer',
    decidedBy: 'forged-test',
    decidedAt: '2026-11-30T00:00:00.000Z',
    recordId: 'forged-0001',
    hash: '0'.repeat(64),
  }),
}).then((r) => r.status);
```

Expected: `200` or `201`. Reload the request. Expected in the panel: the chip "Determination required" and the error "Determination record mismatch". Run the Done transition: Jira lets it through (the expression only reads the property). Then, within a minute: `safety net` with `state: "no-record"` and `reopened: true`; the request is open again; its internal comment ends with `The determination stored on this request does not match a record Nightround made.`
Run: `bash apps/forge/scripts/save-proof.sh t12-forged "forged property: panel, transition, safety net" < <scratch file>`

- [ ] **Step 10: The kill switch gives a rules-only triage**

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-kill-switch forge variables set -e development NIGHTROUND_LLM_ENABLED false`
Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-kill-switch forge deploy -e development --non-interactive`

Create a request on a gated issue type with summary `Kill switch check: the pump alarm sounds for no reason`. Expected: `triage written` with `mode: "rules-only"`, `fallbackReason: "no-llm"`, `llmCalls: 0`; the panel shows the "Rules only" lozenge and `Rules only: the LLM is switched off for this site.`; the admin page's LLM line starts with `LLM off (NIGHTROUND_LLM_ENABLED)`. Save those lines:
Run: `bash apps/forge/scripts/save-proof.sh t12-kill-switch "rules-only triage with the LLM switched off" < <scratch file>`

Then turn it back on:
Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-kill-switch forge variables unset -e development NIGHTROUND_LLM_ENABLED`
Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-kill-switch forge deploy -e development --non-interactive`
Expected: the admin page's LLM line starts with `LLM on` again.

- [ ] **Step 11: Save the logs and commit**

Run: `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh t12-logs forge logs -e development -n 200`
Expected: no `triage failed`, no `schema migration failed`, no `safety net could not comment`, and no ticket text in any line.

```bash
git add docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-triage.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-panel.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-panel-perf.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-panel-review.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-retriage.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-resolve-blocked.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-determination.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-jql.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-fast-path.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-safety-net.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-forged.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-kill-switch.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t12-logs.txt
git status --short
grep -rIlE "atlassian\.net|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}|\b[0-9a-f]{24}\b|712020:" docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence || true
git commit -m "test(forge): live triage, panel, gate, fast path and safety net on NRT

Masked proof that a new ticket is triaged with the LLM and re-triaged on a
comment, that Resolve is blocked until a reviewer records a determination,
that the fast path closes a how-to question, that the safety net reopens a
ticket on the ungated system workflow with an internal comment, that a
forged determination property is caught, and that the kill switch gives a
rules-only triage.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: the `grep` prints nothing.

---

### Task 13: Measure the live LLM path and write the results

**Files:**
- Evidence: `t13-measure-dev.txt`, `t13-measure-dev2.txt`, `t13-measure-blind.txt`, `t13-tests.txt`, `README.md` (same folder)
- Create: `docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md`
- Modify: `README.md`, `docs/superpowers/specs/2026-11-18-nightround-design.md`

**Interfaces:**
- Consumes: the Measurement card and `evalConsumer` (Tasks 7, 8, 10); all evidence from Tasks 3 and 8–12.
- Produces: the live LLM numbers for dev, dev2 and blind (blind as aggregates only); the README and spec updated; the handoff file that Plan 4 starts from.

- [ ] **Step 1: Measure the dev sets**

On the admin page, in "Measurement (development only)", press **Measure dev**. Wait about two minutes, press **Refresh reports**, and copy the report (title, metrics line, LLM line, fallbacks line, the "Missed / False alarms" line).
Run: `bash apps/forge/scripts/save-proof.sh t13-measure-dev "live LLM measurement, dev set" < <scratch file>`
Repeat with **Measure dev2** (about four minutes) into `t13-measure-dev2`.
Expected: `forge logs` shows `eval finished` for each run with `total` 18 and 40, and no `triage failed`. Recall on each is at least the rules-only figure in the README (100% and 91.7%).

- [ ] **Step 2: Measure the blind set, aggregates only**

Press **Measure blind**, wait, refresh, and copy the blind report. It has a metrics line, an LLM line and a fallbacks line, and no "Missed" line; the code drops the rows (Task 5 test). Do not open `eval/blind/*`, `apps/forge/src/eval/data/blind.json` or anything that names blind cases.
Run: `bash apps/forge/scripts/save-proof.sh t13-measure-blind "live LLM measurement, blind set, aggregates only" < <scratch file>`
Whatever the number is, it is reported as it is. No rule, prompt or threshold changes after this run.

- [ ] **Step 3: Record the test count**

Run: `npm test 2>&1 | tail -6 | bash apps/forge/scripts/save-proof.sh t13-tests "npm test summary"`
Expected: 0 failing. Note the total and the per-package counts (`npx vitest run packages/<name>` and `npx vitest run apps/forge` give them) for the README.

- [ ] **Step 4: Update the README**

In `README.md`:
- "Tested, in numbers": update the Tests row with today's counts, including `forge`. Add three rows after the S7 row: "Rules + Forge LLM, deployed app, dev set", "… dev2 set" and "… blind set", each with recall, false alarm rate, precision and harm recall exactly as the reports print them, the model, and a link to the `t13-measure-*.txt` file. Mark the blind row in bold and state its target (recall ≥ 90%, false alarm ≤ 20%) and whether it is met.
- Replace the bullet "The LLM path has not been measured on the blind set yet. …" with one that states the blind result in one sentence and says it comes from the deployed app on `<demo-site>`, 30 Nov.
- "Status": the row "Determination gate: validator, safety net, issue panel, live triage" becomes **Shipped** on the dev site, with a link to `docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md`.
- Run `grep -n "forge-probe" README.md` and point each hit that describes the current repo to `apps/forge`; leave links to Plan 2 history as they are.

- [ ] **Step 5: Amend the spec**

In `docs/superpowers/specs/2026-11-18-nightround-design.md`:
- §3, the `jira:entityProperty` row: `nightround-triage-index` and `nightround-determination-index` (one module per property; search aliases `nightroundVerdict` and `nightroundOutcome`) (§18).
- §3, the `static/app/` line: "Custom UI, one Vite build per resource (`panel`, `admin`) (§18)".
- §4.2, the `usage` row: `llm_usage` with `usage_day`, `llm_calls`, `input_tokens`, `output_tokens`; `scans` moves to Plan 4 with the `scan` table (§18).
- After §17 add:

```markdown
## 18. Amendments from Plan 3 (30 Nov)

1. **Two Vite builds.** The panel and the admin page are separate Vite builds and separate Custom UI resources, so the manifest needs no multi-entry resource (Plan 3 ruling R1).
2. **`llm_usage`.** The table §4.2 called `usage` is `llm_usage`, keyed by `usage_day`, because `USAGE` is a reserved word in MySQL (R6).
3. **Two index modules.** Forge indexes one property per `jira:entityProperty` module, so `nightround-index` became `nightround-triage-index` and `nightround-determination-index`.
4. **`nightround-triage` gains two optional fields.** `contentHash` makes "out of date" exact, and `rationale` shows the LLM's reason to the reviewer. Optional fields keep `schemaVersion: 1` (§14.5, R5).
5. **What `hash` covers.** `nightround-determination.hash` is computed over the full SQL record, not the property. A property with no matching record counts as missing, and the safety net reopens the ticket (R4).
6. **No comment author in evidence.** Evidence keeps the source and the time, never a name (§4.5, R8).
7. **Rules version 1.1.0.** The LLM reply parser changed and the app now persists triage results under a rules version (R10).
8. **Live LLM measurement.** <one line per set from Task 13: recall, false alarm rate, model; blind as aggregates only>.
```

Replace the placeholder in item 8 with the measured figures before committing.

- [ ] **Step 6: Write the evidence README** `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/README.md`:

```markdown
# Plan 3 evidence

Raw output of every live step in Plan 3, kept as proof for the handoff file (`../2026-11-30-nightround-plan-3-handoff.md`).

- `t3-register.txt`: the app registration.
- `t8-lint.txt`, `t9-lint.txt`, `t10-lint.txt`: `forge lint` after the manifest, the panel and the admin page.
- `t9-bundle.txt`, `t10-bundle.txt`: bundle sizes against the budget; `t9-a11y.txt`, `t10-a11y.txt`: the WCAG 2.1 AA code audits.
- `t11-*.txt`: login, deploy, install, the NRT project, settings, the live admin-page review, gate attach and the block check.
- `t12-*.txt`: live triage, the panel, its load time and live review, re-triage, Resolve blocked, the determination, JQL, the fast path, the safety net, the forged property and the kill switch.
- `t13-*.txt`: the live LLM measurement (blind as aggregates only) and the test count.
- `t14-design-critique.txt`: the design critique on live screenshots (added in Task 14).

Each run starts with a `===` line giving its UTC time (and, for commands, the exit code), then the command or a `#` line saying what the text is. Output passes through `apps/forge/scripts/mask.sh` before it is written: site hostnames, account IDs, cloud IDs, email addresses and web trigger URLs are replaced with placeholders such as `<demo-site>`. Text read from the panel is marked when it was transcribed from a screenshot.
```

- [ ] **Step 7: Write the handoff** `docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md`, with these sections, each filled from the evidence (no placeholder left):
  - **Summary**: what Plan 3 shipped, in five lines.
  - **Done means, item by item**: each item of the brief's "done means" with PASS or FAIL and the evidence file.
  - **Live LLM measurement**: a table with one row per set (dev, dev2, blind): cases, recall, false alarm rate, precision, harm recall, LLM calls, p95 per call, fallbacks. Blind as aggregates only, with the sentence "No rule, prompt or threshold was changed after the blind run."
  - **Rulings R1–R14**: one line each, "held" or what changed.
  - **Deviations from the plan**: every place the work differed from this plan, with the reason (empty only if there were none).
  - **Moved to Plan 4**: Night round, Realtime, Lots, `complaint_index`, `scan` and `finding`, CSV, the setup wizard (it reuses `services/admin.ts`), demo data, Assets and the device registry; and the `scans` column of `llm_usage`.
  - **Open items for the user**: NRPA, NRPB and NRPC still carry the uninstalled probe's validator (delete only on the user's word); the test requests left in NRT; any block-check request that was not deleted.
  - **How to run it again**: the build, deploy and proof commands from Tasks 11–13.

- [ ] **Step 8: Check and commit**

Run: `npm run format && npm run check`
Expected: PASS.

```bash
git add README.md docs/superpowers/specs/2026-11-18-nightround-design.md docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/README.md docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-dev.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-dev2.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-blind.txt docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-tests.txt
git status --short
grep -rIlE "atlassian\.net|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}|\b[0-9a-f]{24}\b|712020:" docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence docs/superpowers/plans/2026-11-30-nightround-plan-3-handoff.md README.md || true
git commit -m "docs: Plan 3 results, live LLM measurement and spec amendments

The deployed app measured on dev, dev2 and blind (blind as aggregates
only). README numbers and status, spec §18, the evidence index and the
Plan 3 handoff.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: the `grep` prints nothing.

---

### Task 14: Push, open the PR and review the branch

**Files:**
- Create: the PR body in the session scratchpad (not committed); a status note in the shared notes folder `C:\Users\eric\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_13291625-2842-40c2-8b23-401d6405acb9\`
- Evidence: `docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t14-design-critique.txt`

**Interfaces:**
- Consumes: the finished branch `plan-3-core-app`.
- Produces: an open PR against `main` with CI green and a whole-branch review done. Merging waits for the user's word.

- [ ] **Step 1: Check the branch**

Run: `git status --short && git log --oneline main..HEAD && npm run check`
Expected: a clean tree, one commit per task (plus fixes), and `check` passes. `git diff --stat main..HEAD -- reports research_notes external_research prompts eval/blind` prints nothing.

- [ ] **Step 2: Push (the user's word)**

The brief allows pushing this branch; the user's standing rule asks for a word per action, so ask once in chat. On the yes:
Run: `git push -u origin plan-3-core-app`

- [ ] **Step 3: Open the PR (the user's word)**

Write the body to a scratch file: a summary of what Plan 3 ships; the "done means" checklist with links to the evidence files; the live LLM numbers (blind as aggregates only); what needs the user (the merge, the open items from the handoff); and the last line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. No hostname, account ID or email. Ask in chat, and on the yes:
Run: `gh pr create --base main --head plan-3-core-app --title "Plan 3: the core Forge app" --body-file <scratch file>`

Then call `get_status` from the ccd_pr tools; if it does not report this PR, bind it with `bind_pr`. Read the CI result and offer Auto-fix; do not poll CI.

- [ ] **Step 4: Review the whole branch**

Use superpowers:requesting-code-review for one fresh review of `main..HEAD` on the most capable model, pointing the reviewer at this plan, the spec and the Review Focus list. Check each finding against the code before acting (superpowers:receiving-code-review). Fix the real ones in new commits with tests, run `npm run format && npm run check`, and push the fixes to the same branch after telling the user. If a fix touches the deployed app, redeploy through `proof.sh` and add the run to the evidence.

- [ ] **Step 4b: Design critique on live screenshots**

Take fresh screenshots on the dev site, in both themes: the panel on the UDI request (complaint recorded, reportability banner), on the fast-path request, on the forged-property request (record mismatch), and on a request on the `jira` workflow ("Gate not active"); and the admin page with the gate card and the usage meter. Then invoke `design:design-critique` and critique them as a fresh pass, apart from the reviews in Tasks 11 and 12: hierarchy, the night-round metaphor carried through the copy, honest states, consistency with Jira and ADS, and what a first-time reviewer would misread. Fix the findings that are real with tests, redeploy through `proof.sh`, push after telling the user, and save each finding with its outcome (fixed, or why not):
Run: `bash apps/forge/scripts/save-proof.sh t14-design-critique "design critique on live screenshots (design:design-critique)" < <scratch file>`

```bash
git add docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t14-design-critique.txt
git commit -m "test(forge): design critique on live screenshots

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Hand over**

Write `plan-3-status.md` in the shared notes folder: the PR link, CI state, the review outcome, what needs the user (the merge and the open items), and where the handoff file is. Do not merge.
