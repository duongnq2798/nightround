# Nightround Plan 6: the Health tab, the judge path, Runs on Atlassian and the Plan 5 Minors

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give admins and judges the app's own figures on a Health tab, take a judge from an empty site to the full demo in under 5 minutes, prove the app is eligible for Runs on Atlassian, close the six Plan 5 Minors, then ship the production deploy and the Devpost entry.

**Architecture:** Two new append-only Forge SQL tables (`health_count`, `app_error`) behind one new port, `HealthPort`, written at the places that already log (the triage paths and the error funnels) and read by one admin resolver, `getHealth`. The admin page gains two ARIA tabs, Setup and Health, reusing the Night round page's tab pattern. The judge path is a "Set up the demo" button that runs the existing wizard steps 1 to 4 in order, a demo load that runs batches in parallel with per-batch done marks, and a short guide card that links to the Night round page. Runs on Atlassian is a manifest test plus `forge eligibility` proof.

**Tech Stack:** Forge (Node 24 runtime), TypeScript, zod, Forge SQL, Forge KVS, Custom UI with React 18.3.1 and Atlaskit, Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-11-18-nightround-design.md` (§1 success measure 1, §6.3, §14.2 Observability and Security rows, §20). Plan 5's handoff, `docs/superpowers/plans/2026-12-02-nightround-plan-5-handoff.md`, lists what moved here.

## Global Constraints

- Every committed file is in English only. Never write the site hostname, any `*.atlassian.net` URL, cloud IDs, account IDs, emails or the user's name into the repo; write `<demo-site>` and "the demo user".
- Every live step leaves masked proof in `docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/`, written with `PROOF_DIR=<that folder> bash apps/forge/scripts/proof.sh <name> <command>` or `save-proof.sh`.
- Run Atlassian's CLI as `FORGE_NODE=/c/Users/eric/AppData/Roaming/nvm/v24.22.2/node bash apps/forge/scripts/proof.sh <name> forge <args>`; the `forge` on PATH is Foundry's.
- Never tune data, rules or thresholds, and never loosen a budget or cap: `MAX_SCANS_PER_DAY = 3` site-wide, the daily LLM cap, 10 s and 60,000 characters per action, 200 KB gzip per Custom UI build, 1,800 ms median page load, 120 s and 30 LLM calls for a full scan.
- Health data carries no ticket text: counts, mode and fallback names, error class names, HTTP status codes and handler names only (spec §4.5, §14.2 "no patient data").
- No new scope and no new egress. Every development deploy is a minor version of major 3 (3.12.0 onwards); `install --upgrade` is not needed and is not run.
- Production is deployed once, at the code freeze (after this plan's PR merges), and is **never installed on the development site**: two installs would attach two gates to one workflow.
- Never type credentials. Ask the user in chat before: a permanent deletion (the Jira trash), accepting terms or submitting a form in the developer console, entering anything into the Devpost form, or making anything public. The video upload and the final Devpost Submit are the user's.
- Never read `reports/`, `research_notes/`, `external_research/`, `prompts/`, `eval/blind/cases.json` or `eval/blind/scenarios.md`.
- Stage by explicit path. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; the PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- UI work invokes `premium-product-ui` first, then the design review and accessibility passes on real screenshots (Plan 5 practice); the Health tables follow `dataviz` for any meter or figure.

## Review Focus

1. **Two batches finish at once.** With parallel batches, two `loadDemoBatch` calls write setup state at the same moment; `loaded` must never go down or skip, and `finishDemoLoad` must refuse until every batch is really done. Pinned in Task 7 by interleaving two batches on the fakes.
2. **The Health store fails.** A failed `health_count` or `app_error` write must never fail a triage, a scan part, an action or a resolver call; it is logged and dropped. Pinned in Task 5 with a throwing `HealthPort`.
3. **An error message carries ticket text.** A Jira error body can quote a summary. The Health store records the error's class name and status code only, never `error.message`. Pinned in Task 5 by recording an `Error('patient fell, CORV-1 summary')` and asserting the stored row has no part of the message.
4. **"Set up the demo" meets a half-done site.** A judge who pressed step 1 by hand, or whose load stopped, presses the one button: each step must be skipped when its state says done, and a failure must stop the chain on that step with that step's own message. Pinned in Task 8.
5. **The parse-udi caller sees a cut list without knowing.** A text with 60 UDIs returns 50 and `udisMore: 10`; 0 more reads as 0, never absent. Pinned in Task 1.

---

## Rulings

| ID | Ruling | Reason | Cost if wrong |
|---|---|---|---|
| P1 | Health stores counters and error kinds, never text | Spec §14.2: no patient data in observability | A future debug needs `forge logs` for the message |
| P2 | `health_count` is keyed `(usage_day, metric)`, `metric` from a closed list | Same pattern as `llm_usage`; one upsert per event | New metrics need a code change, which is fine |
| P3 | `app_error` keeps 30 days; the tab shows the newest 20 | Bounded table on a judge's site until Feb 2027 | An old error is gone; logs still have it |
| P4 | A Health write is best effort: awaited inside `try`, logged on failure, never thrown | Review Focus 2 | One missing count |
| P5 | Demo batches load up to 3 at a time, finished batches are marked per batch (`demo-batch-done:<n>`), and `loaded` is the sum of done batches | Plan 5 measured 6.8 min for the load, which alone breaks the 5-minute path | Jira answers 429 more often; the existing slow-down path handles it, and Task 11 measures it |
| P6 | Parallelism stays only if Task 11 measures it faster with every request loaded; otherwise `DEMO_PARALLEL` returns to 1 and the measured figure is published | Never claim a speed-up that was not measured | The judge path stays over 5 minutes, said plainly |
| P7 | "Set up the demo" runs the existing steps 1 to 4 through the same resolver calls; it adds no server path | One code path to test and to trust | None beyond the steps' own |
| P8 | The judge guide states measured times only | Spec §1 success measure 1 is measured, not claimed | |
| P9 | M5: visibility searches run at most 4 chunks at a time, in order of the input | Within the 10 s action budget for 500 keys | A 429 earlier under load; the search already retries per call |
| P10 | M2: a refusal that lists protected projects lists only those where a search as the caller finds a request | Plan 5 M2: the keys of projects the caller cannot view leak | One search per protected project on a refusal only |
| P11 | Production deploy at the freeze, not installed on the development site; the installation link comes from the developer console | Two installs on one site attach two gates | |

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/forge/src/services/actions/text.ts` | `udisMore`, `lotsMore` | 1 |
| `apps/forge/src/services/actions/types.ts` | answer types | 1, 2 |
| `apps/forge/src/services/actions/requests.ts` | rationale cut to 300 | 1 |
| `apps/forge/src/services/actions/input.ts` | `projectForCaller` (M2) | 2 |
| `apps/forge/src/infra/search.ts` | parallel chunks (M5) | 3 |
| `apps/forge/skills/night-round-review/SKILL.md` | M4 text | 4 |
| `apps/forge/src/frontend/automation-config.jsx` | M6 | 4 |
| `apps/forge/src/domain/health.ts` (new) | metric names, `errorKind`, `HealthView` building | 5, 6 |
| `apps/forge/src/infra/sql.ts` | `v013`, `v014`, `SqlHealth` | 5 |
| `apps/forge/src/ports.ts` | `HealthPort`, `ScanStore.recent` | 5, 6 |
| `apps/forge/src/services/health.ts` (new) | `noteTriage`, `noteError`, `getHealth` | 5, 6 |
| `apps/forge/src/handlers/admin-resolver.ts` | `getHealth` | 6 |
| `apps/forge/static/app/src/shared/Tabs.tsx` (new) | the ARIA tabs, moved out of the queue page | 6 |
| `apps/forge/static/app/src/admin/Health.tsx` (new), `health-labels.ts` (new) | the Health tab | 6 |
| `apps/forge/src/services/wizard.ts`, `src/infra/kvs.ts` | per-batch marks, no in-order rule | 7 |
| `apps/forge/static/app/src/admin/demo-loader.ts` | pool of 3 | 7 |
| `apps/forge/static/app/src/admin/setup-demo.ts` (new), `JudgePath.tsx` (new) | "Set up the demo", the guide card | 8 |
| `docs/judges.md` (new), `README.md` | the judge path | 8, 11 |
| `apps/forge/test/runs-on-atlassian.test.ts` (new) | Runs on Atlassian check | 9 |

---

### Task 1: M1 and M3, the action answers (`parse-udi` counts, the rationale cut)

**Files:**
- Modify: `apps/forge/src/services/actions/text.ts`, `apps/forge/src/services/actions/types.ts`, `apps/forge/src/services/actions/requests.ts`
- Test: `apps/forge/test/services/actions/text.test.ts`, `apps/forge/test/services/actions/requests.test.ts` (use the existing files; create `text.test.ts` if absent)

**Interfaces:**
- Produces: `UdiAnswer` gains `udisMore: number` and `lotsMore: number`; `MAX_RATIONALE_CHARS = 300` exported from `requests.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// text.test.ts
it('M1: says how many UDIs and lots a cut list left out', () => {
  const udis = Array.from({ length: 60 }, (_, i) => `(01)00850012345673(10)L${String(i).padStart(3, '0')}`);
  const answer = parseUdiText({ text: udis.join('\n') }, { clock: () => new Date('2026-12-03T00:00:00Z') });
  expect(answer.udis).toHaveLength(50);
  expect(answer.udisMore).toBe(10);
  expect(answer.lotsMore).toBe(answer.lots.length === 50 ? 10 : 0);
});
it('M1: 0 more reads as 0, never absent', () => {
  const answer = parseUdiText({ text: 'lot 2406A' }, { clock: () => new Date('2026-12-03T00:00:00Z') });
  expect(answer.udisMore).toBe(0);
  expect(answer.lotsMore).toBe(0);
});

// requests.test.ts, in the complaint file block, with a determination whose rationale is 2,000 characters
it('M3: cuts the rationale to 300 characters, like a quote', async () => {
  // arrange a COMPLAINT record with rationale 'x'.repeat(2000) through the existing factory
  const file = await complaintFile({ issueKey: 'CORV-1' }, deps);
  expect(file.determination?.rationale).toHaveLength(MAX_RATIONALE_CHARS);
});
```

Use the GS1 string the existing UDI tests use with a valid check digit; if it differs, copy it from `packages/udi/test`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run apps/forge/test/services/actions/text.test.ts apps/forge/test/services/actions/requests.test.ts`
Expected: FAIL (`udisMore` undefined; rationale length 2000).

- [ ] **Step 3: Implement**

```ts
// text.ts, in parseUdiText
const udis = found.udis.slice(0, MAX_ACTION_ITEMS).map(/* unchanged */);
return {
  udis,
  udisMore: Math.max(0, found.udis.length - MAX_ACTION_ITEMS),
  lots: found.lots.slice(0, MAX_ACTION_ITEMS),
  lotsMore: Math.max(0, found.lots.length - MAX_ACTION_ITEMS),
  note: `${UDI_NOTE} ${ACTION_NOTE}`,
};
// types.ts UdiAnswer: add `udisMore: number;` after udis and `lotsMore: number;` after lots.

// requests.ts
/** M3: the reviewer's rationale can carry ticket text, so it is cut like a quote. */
export const MAX_RATIONALE_CHARS = 300;
// in complaintFile:
rationale: current.rationale === null ? null : current.rationale.slice(0, MAX_RATIONALE_CHARS),
```

- [ ] **Step 4: Run the tests and see them pass**, then `npm run check -w @nightround/forge` if that script exists, otherwise `npm run check` at the root.
- [ ] **Step 5: Commit** `fix(actions): parse-udi says how many more, the rationale is cut to 300 (M1, M3)`.

### Task 2: M2, a refusal lists only projects the caller can view

**Files:**
- Modify: `apps/forge/src/services/actions/input.ts` and every caller of `projectFor` in `apps/forge/src/services/actions/*.ts`
- Test: `apps/forge/test/services/actions/input.test.ts` (or the file that tests `projectFor` today; find it with `grep -rn "projectFor" apps/forge/test`)

**Interfaces:**
- Produces: `projectForCaller(requested: string | undefined, settings: Settings, deps: Pick<Deps, 'search'>): Promise<string>`. `projectFor` stays for the named-project check and the single-project case.

- [ ] **Step 1: Write the failing tests**

```ts
it('M2: with several protected projects, the refusal names only those the caller can view', async () => {
  const deps = fakeDeps();
  deps.search.closedAsUserResults = { 'project = "CORV"': [{ key: 'CORV-1', summary: '', resolved: null, status: 'Done' }] };
  // AAA is protected but the caller finds nothing there
  await expect(projectForCaller(undefined, settingsWith(['AAA', 'CORV']), deps)).rejects.toThrow(
    'Name the project: Nightround protects CORV.',
  );
});
it('M2: when the caller can view none of them, the refusal names none', async () => {
  await expect(projectForCaller(undefined, settingsWith(['AAA', 'BBB']), fakeDeps())).rejects.toThrow(
    'Name the project. Nightround protects no project you can view.',
  );
});
it('keeps the single-project and named-project answers', async () => {
  expect(await projectForCaller(undefined, settingsWith(['CORV']), fakeDeps())).toBe('CORV');
  expect(await projectForCaller('CORV', settingsWith(['AAA', 'CORV']), fakeDeps())).toBe('CORV');
});
```

Shape the fake to how `FakeSearch.closedAsUser` stores results today (read `test/fakes.ts:549`); add a per-JQL map if it has none.

- [ ] **Step 2: Run, expect FAIL** (`projectForCaller` is not exported).
- [ ] **Step 3: Implement**

```ts
/** M2: the protected projects where a search as the caller finds a request. */
async function viewableProjects(keys: string[], deps: Pick<Deps, 'search'>): Promise<string[]> {
  const seen = await Promise.all(
    keys.map(async (key) => ((await deps.search.closedAsUser(`project = "${key}"`, 1)).length > 0 ? key : null)),
  );
  return seen.filter((key): key is string => key !== null);
}

export async function projectForCaller(
  requested: string | undefined,
  settings: Settings,
  deps: Pick<Deps, 'search'>,
): Promise<string> {
  if (requested || settings.protectedProjects.length <= 1) return projectFor(requested, settings);
  const viewable = await viewableProjects(settings.protectedProjects, deps);
  throw new UserError(
    viewable.length > 0
      ? `Name the project: Nightround protects ${viewable.join(', ')}.`
      : 'Name the project. Nightround protects no project you can view.',
  );
}
```

`closedAsUser`'s JQL already matches R4a's `requireBrowse`, so the R4a fake set-up works for both. Replace each `projectFor(input.projectKey, settings)` in the action services with `await projectForCaller(input.projectKey, settings, deps)`.

- [ ] **Step 4: Run the action tests, expect PASS;** the existing refusal tests that expect every key change only where the fake caller cannot view a project: update those expectations, and say so in the commit body.
- [ ] **Step 5: Commit** `fix(actions): a refusal lists only the protected projects the caller can view (M2)`.

### Task 3: M5, visibility checks run in parallel chunks

**Files:**
- Modify: `apps/forge/src/infra/search.ts:177-216`
- Test: `apps/forge/test/infra/search-map.test.ts`

**Interfaces:**
- Produces: `export const VISIBLE_PARALLEL = 4;` in `search.ts`. `searchKeys` keeps its signature and its output order (chunk order).

- [ ] **Step 1: Write the failing test.** Drive `ForgeSearch.visible` with 450 keys through the fake Jira of `test/infra/fake-jira.ts`, delaying each search reply by 20 ms with a counter of searches in flight. Assert: 5 searches made, at most 4 in flight at once, at least 2 in flight at some point, and the returned map holds all 450 keys. A second test: a 400 refusal that drops one key still retries only that chunk (the existing behaviour) while the others proceed.
- [ ] **Step 2: Run, expect FAIL** (max in flight is 1).
- [ ] **Step 3: Implement.** Move the `while (left.length > 0)` loop into `async function searchChunk(chunk): Promise<unknown[]>` and run `const parts = await mapLimit(chunks(wanted, size), VISIBLE_PARALLEL, searchChunk); return parts.flat();`. Import `mapLimit` from where `night-round-view.ts` imports it (`grep -rn "export async function mapLimit" apps/forge/src`); it keeps input order.
- [ ] **Step 4: Run `search-map.test.ts` and the night-round-view and action tests, expect PASS.**
- [ ] **Step 5: Commit** `perf(search): visibility checks run four chunks at a time (M5)`.

### Task 4: M4 and M6, the skill text and the Automation form

**Files:**
- Modify: `apps/forge/skills/night-round-review/SKILL.md:18`, `apps/forge/src/frontend/automation-config.jsx`
- Test: `apps/forge/test/skills.test.ts`, `apps/forge/test/ui/automation-form.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// skills.test.ts
it('M4: night-round-review sends a person to the page and the CSV for a cut list, not to a narrower question', () => {
  const body = readSkill('night-round-review');
  expect(body).not.toContain('narrower question');
  expect(body).toContain('the full list is on the Night round page and in its CSV export');
});

// automation-form.test.ts
it('M6: a cleared field saves nothing; only a trimmed, non-empty value is submitted', () => {
  expect(form).toContain('const value = event.target.value.trim();');
  expect(form).toContain('if (value) view.submit({ issueKey: value });');
  expect(form).not.toContain('view.submit({ issueKey: event.target.value })');
});
```

Use the helper `skills.test.ts` already has for reading a SKILL.md; if it has none, read the file with `readFileSync`.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** In the SKILL.md line 18 replace "and that the person can ask for a narrower question" with "and that the full list is on the Night round page and in its CSV export". In the form's `onChange`:

```jsx
onChange={(event) => {
  onKeyChange(event);
  // M6: a cleared field keeps the last saved key; the Form's required rule shows the message.
  const value = event.target.value.trim();
  if (value) view.submit({ issueKey: value });
}}
```

Update the existing F13-4 test line that expected `view.submit({ issueKey: event.target.value })`.

- [ ] **Step 4: Run both test files, expect PASS;** run the skills length rules (`skills.test.ts` whole file).
- [ ] **Step 5: Commit** `fix(skills,automation): the review skill points at the page and CSV; the form never saves an empty key (M4, M6)`.

### Task 5: The Health store and its writes

**Files:**
- Create: `apps/forge/src/domain/health.ts`, `apps/forge/src/services/health.ts`
- Modify: `apps/forge/src/infra/sql.ts` (migrations `v013`, `v014`, class `SqlHealth`), `apps/forge/src/ports.ts` (`HealthPort`, `Deps.health`), `apps/forge/src/infra/deps.ts`, `apps/forge/test/fakes.ts` (`FakeHealth`), `apps/forge/src/services/triage-job.ts`, `apps/forge/src/services/night-round.ts`, `apps/forge/src/services/errors.ts` (`respond`), `apps/forge/src/handlers/actions.ts` (`runAction`), `apps/forge/src/handlers/consumers.ts`, `apps/forge/src/handlers/triggers.ts`
- Test: `apps/forge/test/domain/health.test.ts`, `apps/forge/test/services/health.test.ts`, `apps/forge/test/infra/sql.test.ts`, plus one assertion each in `triage-job.test.ts`, `night-round.test.ts`, `errors.test.ts`, `handlers/actions.test.ts`

**Interfaces:**
- Produces (`domain/health.ts`):

```ts
export const TRIAGE_SOURCES = ['live', 'night-round'] as const;
export type TriageSource = (typeof TRIAGE_SOURCES)[number];
/** P2: the closed list of metric names. */
export function triageMetrics(source: TriageSource, r: { mode: 'hybrid' | 'rules-only'; fallbackReason: string | null; cached: boolean }): string[] {
  const out = [`triage.${source}`, `triage.${source}.mode.${r.mode}`];
  if (r.fallbackReason !== null) out.push(`triage.${source}.fallback.${r.fallbackReason}`);
  if (r.cached) out.push(`triage.${source}.cached`);
  return out;
}
/** P1, Review Focus 3: a class name and an HTTP status, never the message. */
export function errorKind(error: unknown): string {
  const name = error instanceof Error ? error.constructor.name || error.name : typeof error;
  const status = (error as { status?: unknown; reply?: { status?: unknown } })?.reply?.status ?? (error as { status?: unknown })?.status;
  return (typeof status === 'number' ? `${name} ${status}` : name).slice(0, 64);
}
```

- Produces (`ports.ts`):

```ts
export interface HealthPort {
  count(day: string, metrics: string[]): Promise<void>;
  countsSince(day: string): Promise<{ day: string; metric: string; n: number }[]>;
  recordError(row: { id: string; at: string; source: string; kind: string }): Promise<void>;
  recentErrors(limit: number): Promise<{ at: string; source: string; kind: string }[]>;
  /** P3: deletes errors older than `before` (ISO). */
  pruneErrors(before: string): Promise<number>;
}
```

- Produces (`services/health.ts`): `noteTriage(deps, source, result)`, `noteError(deps, source, error)`, both `Promise<void>` that never throw (P4).

- [ ] **Step 1: Write the failing tests**

```ts
// domain/health.test.ts
it('names the triage metrics of a fallback', () => {
  expect(triageMetrics('live', { mode: 'rules-only', fallbackReason: 'cap', cached: false })).toEqual([
    'triage.live', 'triage.live.mode.rules-only', 'triage.live.fallback.cap',
  ]);
});
it('Review Focus 3: an error kind never carries the message', () => {
  const kind = errorKind(new Error('patient fell, CORV-1 summary'));
  expect(kind).toBe('Error');
  expect(errorKind(Object.assign(new Error('x'), { reply: { status: 429 } }))).toBe('Error 429');
});

// services/health.test.ts
it('Review Focus 2: a failing store never fails the caller', async () => {
  const deps = fakeDeps();
  deps.health.count = async () => { throw new Error('sql down'); };
  await expect(noteTriage(deps, 'live', { mode: 'hybrid', fallbackReason: null, cached: false })).resolves.toBeUndefined();
  expect(deps.log.warnings.map((w) => w.message)).toContain('health not recorded');
});
it('records an error with its source and kind only, and prunes errors over 30 days old', async () => {
  const deps = fakeDeps();
  await noteError(deps, 'getAdmin', new Error('summary text'));
  expect(deps.fakes.health.errors).toEqual([{ id: expect.any(String), at: expect.any(String), source: 'getAdmin', kind: 'Error' }]);
  expect(deps.fakes.health.prunedBefore).toBe(new Date(deps.clock().getTime() - 30 * 86_400_000).toISOString());
});

// sql.test.ts
it('Plan 6 adds two tables, append only', () => {
  expect(MIGRATIONS.slice(12).map(([name]) => name)).toEqual(['v013_create_health_count', 'v014_create_app_error']);
});
it('SqlHealth upserts one row per metric', async () => {
  // with the recording SqlRunner the file already uses
  await new SqlHealth(db, ready).count('2026-12-03', ['triage.live', 'triage.live.cached']);
  expect(db.statements).toEqual([
    ['INSERT INTO health_count (usage_day, metric, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', ['2026-12-03', 'triage.live']],
    ['INSERT INTO health_count (usage_day, metric, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', ['2026-12-03', 'triage.live.cached']],
  ]);
});
```

In `triage-job.test.ts` add: a written triage counts `triage.live` and its mode; a `current` or `skipped` outcome counts nothing. In `night-round.test.ts`: a triaged candidate counts `triage.night-round`. In `errors.test.ts`: `respond` with an unexpected error records `{ source: what, kind }`, and a `UserError` records nothing. In `handlers/actions.test.ts`: an unexpected error records `source` = the action key.

Match the names (`deps.log.warnings`, `deps.fakes`, the recording runner) to what `test/fakes.ts` and `test/infra/sql.test.ts` use today; read both first.

- [ ] **Step 2: Run, expect FAIL** (modules missing).
- [ ] **Step 3: Implement**

```ts
// sql.ts, appended to MIGRATIONS (P2, P3)
[
  'v013_create_health_count',
  `CREATE TABLE IF NOT EXISTS health_count (
    usage_day VARCHAR(10) NOT NULL,
    metric VARCHAR(64) NOT NULL,
    n INT NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_day, metric)
  )`,
],
[
  'v014_create_app_error',
  `CREATE TABLE IF NOT EXISTS app_error (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    at VARCHAR(32) NOT NULL,
    source VARCHAR(64) NOT NULL,
    kind VARCHAR(64) NOT NULL,
    KEY idx_app_error_at (at)
  )`,
],

export class SqlHealth implements HealthPort {
  constructor(private readonly db: SqlRunner, private readonly ready: Ready) {}
  async count(day: string, metrics: string[]) {
    if (metrics.length === 0) return;
    await this.ready();
    for (const metric of metrics) {
      await this.db.run(
        'INSERT INTO health_count (usage_day, metric, n) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1',
        [day, metric],
      );
    }
  }
  async countsSince(day: string) {
    await this.ready();
    const rows = await this.db.rows('SELECT usage_day, metric, n FROM health_count WHERE usage_day >= ? ORDER BY usage_day, metric', [day]);
    return rows.map((r) => ({ day: String(r.usage_day), metric: String(r.metric), n: Number(r.n) || 0 }));
  }
  async recordError(row: { id: string; at: string; source: string; kind: string }) {
    await this.ready();
    await this.db.run('INSERT INTO app_error (id, at, source, kind) VALUES (?, ?, ?, ?)', [row.id, row.at, row.source.slice(0, 64), row.kind.slice(0, 64)]);
  }
  async recentErrors(limit: number) {
    await this.ready();
    const rows = await this.db.rows(`SELECT at, source, kind FROM app_error ORDER BY at DESC LIMIT ${Math.max(1, Math.min(100, Math.floor(limit)))}`);
    return rows.map((r) => ({ at: String(r.at), source: String(r.source), kind: String(r.kind) }));
  }
  async pruneErrors(before: string) {
    await this.ready();
    return this.db.run('DELETE FROM app_error WHERE at < ?', [before]);
  }
}

// services/health.ts
export const ERROR_DAYS = 30;
export async function noteTriage(deps: Pick<Deps, 'health' | 'clock' | 'log'>, source: TriageSource, result: { mode: 'hybrid' | 'rules-only'; fallbackReason: string | null; cached: boolean }) {
  try { await deps.health.count(utcDay(deps.clock()), triageMetrics(source, result)); }
  catch (error) { deps.log.warn('health not recorded', { what: 'triage', kind: errorKind(error) }); }
}
export async function noteError(deps: Pick<Deps, 'health' | 'clock' | 'log' | 'ids'>, source: string, error: unknown) {
  try {
    const now = deps.clock();
    await deps.health.recordError({ id: deps.ids(), at: now.toISOString(), source, kind: errorKind(error) });
    await deps.health.pruneErrors(new Date(now.getTime() - ERROR_DAYS * 86_400_000).toISOString());
  } catch (failure) { deps.log.warn('health not recorded', { what: 'error', kind: errorKind(failure) }); }
}
```

Call sites: `runTriageJob` after `deps.issues.setTriage` → `await noteTriage(deps, 'live', { mode: result.mode, fallbackReason: result.fallbackReason, cached })`. `night-round.ts` after each candidate's `triage(...)` (line ~238) or cache hit → `noteTriage(deps, 'night-round', …)`. `respond` gains an optional 4th parameter `onError?: (error: unknown) => Promise<void>`; the three resolvers pass `(error) => noteError(deps, what, error)`. `runAction`'s unexpected branch → `if (deps) await noteError(deps, what, error)`. `triageConsumer`, `scanConsumer` catches and the trigger catch in `triggers.ts:33` → `await noteError(deps, '<handler name>', error)`. A `UserError` or `RateLimitError` is not an error of the app and is not recorded.

- [ ] **Step 4: Run the whole forge suite** (`npx vitest run apps/forge`), expect PASS.
- [ ] **Step 5: Commit** `feat(health): count triage modes and fallbacks, record error kinds (P1-P4)`.

### Task 6: The Health tab

**Files:**
- Create: `apps/forge/static/app/src/shared/Tabs.tsx`, `apps/forge/static/app/src/admin/Health.tsx`, `apps/forge/static/app/src/admin/health-labels.ts`
- Modify: `apps/forge/src/ports.ts` (`ScanStore.recent`), `apps/forge/src/infra/sql.ts` (`SqlScans.recent`), `apps/forge/test/fakes.ts`, `apps/forge/src/services/health.ts` (`getHealth`), `apps/forge/src/api-types.ts` (`HealthState`), `apps/forge/src/handlers/admin-resolver.ts`, `apps/forge/static/app/src/admin/App.tsx`, `apps/forge/static/app/src/queue/App.tsx` (use the shared Tabs)
- Test: `apps/forge/test/services/health.test.ts`, `apps/forge/test/handlers/admin-resolver.test.ts`, `apps/forge/test/ui/health-labels.test.ts`, `apps/forge/test/ui/a11y-source.test.ts`, `apps/forge/test/ui/bundle-budget.test.ts` (unchanged budget)

**Interfaces:**
- Consumes: `HealthPort` (Task 5), `UsagePort.callsOn`, `scansOn`.
- Produces:

```ts
// api-types.ts
export interface HealthState {
  today: { day: string; llmCalls: number; llmCap: number; rounds: number; roundCap: number };
  /** The last 7 UTC days, oldest first, every day present. */
  days: { day: string; llmCalls: number; inputTokens: number; outputTokens: number; triage: number; rulesOnly: number }[];
  /** Fallback reason → count over the 7 days, live and night round together; 'none' is not listed. */
  fallbacks: { reason: string; live: number; nightRound: number }[];
  /** The 10 newest scans over every project. */
  scans: { seq: number; projectKey: string; status: string; startedAt: string; seconds: number | null; reviewed: number; skipped: number; candidates: number; held: number; llmCalls: number }[];
  errors: { at: string; source: string; kind: string }[];
}
```

`UsagePort` gains `daysSince(day: string): Promise<{ day: string; llmCalls: number; inputTokens: number; outputTokens: number }[]>` (one `SELECT … FROM llm_usage WHERE usage_day >= ?`). `ScanStore.recent(limit: number): Promise<ScanRow[]>` (`ORDER BY started_at DESC LIMIT ?`, numeric literal like `recentErrors`). `MAX_SCANS_PER_DAY` is imported from where the scan service defines it (`grep -rn "MAX_SCANS_PER_DAY" apps/forge/src`).

- [ ] **Step 1: Write the failing tests**

```ts
// services/health.test.ts
it('getHealth is for admins only', async () => {
  const deps = fakeDeps(); deps.fakes.app.admin = false; // use the flag requireAdmin reads in the fakes
  await expect(getHealth(deps)).rejects.toThrow(UserError);
});
it('fills the 7 days, oldest first, with zeros where nothing ran', async () => {
  const deps = fakeDeps(); // clock 2026-12-03
  await deps.usage.add('2026-12-01', { calls: 4, inputTokens: 100, outputTokens: 10 });
  await deps.health.count('2026-12-01', ['triage.live', 'triage.live.mode.rules-only', 'triage.live.fallback.cap']);
  const health = await getHealth(deps);
  expect(health.days.map((d) => d.day)).toEqual(['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
  expect(health.days[4]).toEqual({ day: '2026-12-01', llmCalls: 4, inputTokens: 100, outputTokens: 10, triage: 1, rulesOnly: 1 });
  expect(health.fallbacks).toEqual([{ reason: 'cap', live: 1, nightRound: 0 }]);
});
it('lists the 10 newest scans with their seconds, and 20 newest errors', async () => { /* 12 scans → 10, finished-started in s, running → null */ });

// health-labels.test.ts: every heading and empty line, e.g.
expect(HEALTH.empty.errors).toBe('No errors in the last 30 days.');
expect(HEALTH.empty.scans).toBe('No night round yet.');
expect(fallbackLabel('cap')).toBe('Daily LLM cap reached');
expect(fallbackLabel('kill-switch')).toBe('LLM turned off');
expect(fallbackLabel('llm-error')).toBe('LLM error');
expect(fallbackLabel('no-llm')).toBe('No LLM available');
expect(fallbackLabel('something-new')).toBe('something-new');
```

In `a11y-source.test.ts`, assert the admin page renders `role="tablist"` through the shared `Tabs`, and that each Health table has a `<caption>` (visually hidden) and `scope="col"` headers.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**
  1. `getHealth(deps)`: `requireAdmin`; `from = utcDay(clock - 6 days)`; read `usage.daysSince(from)`, `health.countsSince(from)`, `scans.recent(10)`, `health.recentErrors(20)`, `usage.callsOn(today)`, `usage.scansOn(today)`, settings for the LLM cap, in one `Promise.all`; build the 7 days; `triage` = `triage.live` + `triage.night-round`; `rulesOnly` = both `.mode.rules-only`; fallbacks from `triage.<source>.fallback.<reason>`, sorted by total descending then name; `seconds` = `(finishedAt - startedAt)/1000` rounded to 0.1, null while running.
  2. Resolver: `resolver.define('getHealth', () => run('getHealth', (deps) => getHealth(deps)));`.
  3. `shared/Tabs.tsx`: move the queue page's `Tabs` function as `Tabs<T extends string>({ tabs, labels, label, tab, onSelect, idPrefix })`, keeping its arrow/Home/End handling and class names `nr-tabs`, `nr-tab`; the queue page imports it with `idPrefix="nr-tab"` so its ids stay `nr-tab-findings`, `nr-tab-lots` (existing tests pin them).
  4. `admin/App.tsx`: under the intro stack, `Tabs` with `setup` and `health` ("Setup", "Health"). The Setup panel holds everything the page shows today. The Health panel mounts `<Health />` only once first selected, and it loads `getHealth` then; a **Refresh** button reloads it.
  5. `Health.tsx`, invoking `premium-product-ui` and `dataviz` first: four sections, each a heading (`h2`) and one table or line:
     - **Today:** "LLM calls 12 of 500" with the existing `UsageMeter`, and "Night rounds 1 of 3".
     - **Last 7 days:** a table Day · LLM calls · Tokens in · Tokens out · Triage runs · Rules only; numbers right-aligned, tabular figures.
     - **Why triage ran on the rules alone:** a table Reason · Live triage · Night round; empty → "Every triage in the last 7 days used the LLM, or needed none."
     - **Night rounds:** a table # · Project · Status · Started (UTC) · Time · Reviewed · Could not read · Possible · Held · LLM calls.
     - **Latest errors:** a table Time (UTC) · Where · Kind; empty → "No errors in the last 30 days." A one-line note under the heading: "Kinds only. Messages stay in the app logs (forge logs), because they can quote a ticket."
     All copy lives in `health-labels.ts`; no colour carries meaning on its own; status words come from the existing scan status labels in `queue-labels.ts` where they exist.
- [ ] **Step 4: Run the forge suite and `npm run build -w @nightround/forge`;** the admin bundle stays within the 200 KB gzip budget test.
- [ ] **Step 5: Commit** `feat(admin): the Health tab with the app's own figures`.

### Task 7: The demo load runs batches in parallel (P5, P6)

**Files:**
- Modify: `apps/forge/src/ports.ts` (`MarksPort.batchDone`, `setBatchDone`, `batchesDone`), `apps/forge/src/infra/kvs.ts`, `apps/forge/test/fakes.ts`, `apps/forge/src/services/wizard.ts` (`loadDemoBatch`, `finishDemoLoad`, `readState`, Remove demo data's mark list), `apps/forge/static/app/src/admin/demo-loader.ts`, `apps/forge/static/app/src/admin/wizard-labels.ts` (`DEMO_PARALLEL = 3`)
- Test: `apps/forge/test/services/wizard.test.ts`, `apps/forge/test/ui/demo-loader.test.ts`, `apps/forge/test/infra/kvs.test.ts`

**Interfaces:**
- Produces: KVS key `demo-batch-done:<n>` (boolean); `MarksPort.batchesDone(batches: number): Promise<Set<number>>` (one `batchGet`); `MarksPort.setBatchDone(batch: number): Promise<void>`. `setup.demo.loaded` stays in the state shape and is computed as the requests in done batches.

- [ ] **Step 1: Write the failing tests**

```ts
// wizard.test.ts
it('P5: loads batch 3 before batch 2 without refusing', async () => {
  await loadDemoBatch(ctx, { batch: 1 }, deps);
  await expect(loadDemoBatch(ctx, { batch: 3 }, deps)).resolves.toMatchObject({ batch: 3, retryAfter: null });
  expect((await wizardState(deps)).demo.loaded).toBe(40);
});
it('Review Focus 1: two batches that finish together both count', async () => {
  await Promise.all([loadDemoBatch(ctx, { batch: 1 }, deps), loadDemoBatch(ctx, { batch: 2 }, deps)]);
  expect((await wizardState(deps)).demo.loaded).toBe(40);
});
it('finishDemoLoad refuses until every batch is marked done, and names how many are loaded', async () => {
  for (const batch of [1, 2, 3]) await loadDemoBatch(ctx, { batch }, deps);
  await expect(finishDemoLoad(ctx, deps)).rejects.toThrow('Only 60 of 418 requests are loaded. Load every batch first.');
});
it('a batch that fails is not marked done', async () => { /* make deps.demo.bulkCreate throw; batchesDone lacks it */ });
it('Remove demo data deletes the batch-done marks too', async () => { /* ... */ });

// demo-loader.test.ts
it('P5: runs at most 3 batches at once and reports progress as batches finish', async () => {
  // fake loadBatch that resolves after a tick and tracks in-flight; 21 batches
  expect(maxInFlight).toBe(3);
  expect(events.at(-1)).toEqual({ kind: 'finishing' });
});
it('a slow-down on one batch waits and retries that batch while the others go on', async () => { /* ... */ });
it('the first error stops new batches and is thrown after the ones in flight settle', async () => { /* ... */ });
```

Read `wizard.test.ts` for how `ctx`, `deps` and the dataset are set up, and copy that set-up.

- [ ] **Step 2: Run, expect FAIL** (batch 3 is refused with "Load the batches in order").
- [ ] **Step 3: Implement**
  - Service: drop the in-order refusal. After the batch's tickets are all finished (where it now saves `loaded`), `await deps.marks.setBatchDone(batch)`, then recompute `loaded` as the sum of `batchSlice(all, n).length` over `batchesDone(batches)` and save it. `readState` and `finishDemoLoad` compute `loaded` the same way (one helper `loadedCount(deps)`), so a lost write of `setup.demo.loaded` cannot undercount. The seeding lease renewal stays per call.
  - Remove demo data adds `demo-batch-done:` to the prefixes it deletes.
  - Client: `runDemoLoad` keeps its signature; it computes the batches still to do from `wizardState` (`from.doneBatches`, add `doneBatches: number[]` to `WizardState.demo`) and runs them through a pool of `DEMO_PARALLEL` workers. Each worker loops: take the next batch; call `loadBatch`; on `retryAfter`, count the slow-down (the `MAX_SLOWDOWNS` budget is per batch, unchanged), emit the countdown, and retry that batch; on success emit `progress` with `loaded = done batches' sizes`. The first error sets a stop flag; workers finish their current call and stop; the error is thrown. `DEMO_PARALLEL = 3` sits in `wizard-labels.ts` next to `DEMO_BATCH_SIZE`.
- [ ] **Step 4: Run the wizard and demo-loader tests, then the forge suite, expect PASS.**
- [ ] **Step 5: Commit** `perf(wizard): load demo batches three at a time with per-batch done marks (P5)`.

### Task 8: The judge path: "Set up the demo", the guide card, `docs/judges.md`

**Files:**
- Create: `apps/forge/static/app/src/admin/setup-demo.ts`, `apps/forge/static/app/src/admin/JudgePath.tsx`, `docs/judges.md`
- Modify: `apps/forge/static/app/src/admin/Wizard.tsx`, `apps/forge/static/app/src/admin/wizard-labels.ts`, `README.md` (a "For judges" section linking `docs/judges.md`)
- Test: `apps/forge/test/ui/setup-demo.test.ts`, `apps/forge/test/ui/wizard-labels.test.ts`, `apps/forge/test/services/wizard.test.ts`

**Interfaces:**
- Consumes: the resolver calls `createDemoProject`, `runDemoLoad` (Task 7), `setupDevices`, `attachGate` with `{ projectKey: 'CORV' }`, `wizardState`.
- Produces:

```ts
export type SetupStep = 'project' | 'load' | 'devices' | 'gate';
export interface SetupPorts {
  state(): Promise<WizardState>;
  createProject(): Promise<WizardState>;
  load(from: WizardState): Promise<WizardState>; // runDemoLoad bound to the page's ports
  devices(): Promise<WizardState>;
  gate(): Promise<WizardState>;
  now(): number;
  onStep(step: SetupStep, status: 'skipped' | 'running' | 'done' | 'failed', ms: number): void;
}
export async function setupDemo(ports: SetupPorts): Promise<{ state: WizardState; ms: number }>;
```

No stored URL for the Night round page exists in the repo, and a guessed Jira path breaks silently. The card therefore gives the path in words: "In Corvane Support, open Queues, then Night round." Task 11 reads the page's real address live; only if it is a stable relative path built from the project key and the app's IDs (no site name) does a follow-up commit add it as a link through `@forge/bridge` `router.navigate`, with its own test.

- [ ] **Step 1: Write the failing tests**

```ts
it('runs the four steps in order on an empty site and times each', async () => { /* fake ports, order = project, load, devices, gate */ });
it('Review Focus 4: skips a step whose state is done', async () => {
  // state: project exists, demo finished, devices null, gate null → onStep('project','skipped'), ('load','skipped'), devices runs, gate runs
});
it('Review Focus 4: stops at the first failure with that step’s message', async () => {
  // devices throws Error('Assets is not available.') → gate never called; rejects with the same message; onStep('devices','failed')
});
it('resumes a stopped load from what is loaded', async () => { /* demo.loaded 60, finishedAt null → load runs with from = that state */ });
```

Labels test: the button "Set up the demo", its help line "Runs steps 1 to 4 in a row. It takes about N minutes" where N comes from `JUDGE_PATH_MINUTES` (filled from Task 11's measurement; until then the line reads "Runs steps 1 to 4 in a row."), the step lines "Step 2 of 4: Loading demo data, 120 of 418", the done line "Demo ready in 3 min 12 s." and the guide card's four items.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** (invoke `premium-product-ui` and the UX copy skill first)
  - `setup-demo.ts` as above: a step is skipped when `project`: `demoProject.exists`; `load`: `demo.finishedAt !== null`; `devices`: `devices.registry !== null`; `gate`: `gate === 'gated' || gate === 'partly-gated'` (use the `GateState` values the wizard shows as Done or Incomplete today).
  - `Wizard.tsx`: the button sits above step 1, primary appearance, disabled while any step runs; a polite live region announces each step change; the four step cards still update from the returned states.
  - `JudgePath.tsx`: shown when all four steps are done: "Your demo is ready" and an ordered list: 1. In Corvane Support, open Queues, then Night round, and start a round over 365 days: it reviews 412 closed requests. 2. Open the first finding: the quote is the sentence behind it. 3. Open CORV-418 (the panel shows the determination and the lot). 4. Open the Lots tab: lot 2406A says "Consider CAPA". Each count in this card is read from the state or stated as what the demo data was written to show ("written to hide 7 complaints"), never as a promised scan result.
  - `docs/judges.md`: the path from the installation link to the Lots tab, one numbered step per screen, each with its measured time from Task 11, and what to do if a step says "Jira is busy".
- [ ] **Step 4: Run the UI and wizard tests and build, expect PASS.**
- [ ] **Step 5: Commit** `feat(wizard): one button sets up the demo, and a guide card shows the path`.

### Task 9: The Runs on Atlassian check

**Files:**
- Create: `apps/forge/test/runs-on-atlassian.test.ts`
- Modify: `README.md` (one line in the security section)

- [ ] **Step 1: Write the test** (it should pass at once; it is a guard, so prove it can fail by running it once against a temporary copy of the manifest with `permissions.external.fetch.backend: ['https://example.com']` and see it fail, then delete the copy).

```ts
import { readFileSync } from 'node:fs';
import { parse } from 'yaml'; // use the YAML parser manifest.test.ts already uses
const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
describe('Runs on Atlassian (spec §14.1)', () => {
  it('declares no egress', () => expect(manifest.permissions?.external).toBeUndefined());
  it('declares no remote and no endpoint', () => {
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.endpoint).toBeUndefined();
    expect(manifest.services).toBeUndefined();
  });
  it('has no web trigger', () => expect(manifest.modules.webtrigger).toBeUndefined());
  it('uses only Atlassian-hosted storage and LLM modules', () => {
    expect(Object.keys(manifest.modules)).not.toContain('containers');
  });
});
```

- [ ] **Step 2: Run, expect PASS; run the failing copy, expect FAIL; delete the copy.**
- [ ] **Step 3: Live proof** (after Task 11's deploy): `PROOF_DIR=… FORGE_NODE=… bash apps/forge/scripts/proof.sh t9-eligibility forge eligibility -e development --non-interactive`. Expected: eligible. If it reports not eligible, stop and record the reason; do not change the manifest to pass without the user.
- [ ] **Step 4: Commit** `test(manifest): guard the Runs on Atlassian conditions`.

### Task 10: The design and accessibility passes

**Files:** whatever the passes change, in `apps/forge/static/app/src/admin/`. Proof: `t10-design-critique`, `t10-a11y`.

- [ ] **Step 1:** After Task 11's first deploy, take real screenshots (browser `zoom`, not full screenshots: the full capture paints Forge frames grey) of the Setup tab with the button, a running setup, the guide card, and the Health tab with data and empty.
- [ ] **Step 2:** Invoke `design:design-critique` and `design:accessibility-review` (or `premium-product-ui`'s three-lens review if those are absent) on them; fix each finding test first where it is behaviour or copy; record "no finding" rows too.
- [ ] **Step 3:** Keyboard pass: tabs by arrows, the button, the live region text; record it.
- [ ] **Step 4:** Commit the fixes and proof.

### Task 11: Live: deploy, Health check, the judge dry run

**Files:** proof only (`docs/superpowers/plans/2026-12-03-nightround-plan-6-evidence/`), plus `JUDGE_PATH_MINUTES` and `docs/judges.md` times.

- [ ] **Step 1:** `npm run check` green; `FORGE_NODE=… proof.sh t11-deploy forge deploy -e development --non-interactive`. Expected: 3.12.0 or later, minor, migrations `v013`, `v014` named in `forge logs` on first use (`t11-migrations`).
- [ ] **Step 2: Health live.** Open Apps, Nightround setup, Health. Record (masked) today's line, the 7 days, the scans (Plan 5's rounds appear) and errors. Trigger one known error kind safely only if one exists without side effects; otherwise record "No errors" as read.
- [ ] **Step 3: The judge dry run from an empty demo.** This needs CORV gone. Ask the user in chat (one question): "Remove demo data on CORV again, and delete Corvane Support from the Jira trash for good, to time the judge path from empty?" Only on a yes: Remove demo data, Delete now in the trash, wait for the key to free, then time with a stopwatch from the page load: Set up the demo (each step's time from the page and `forge logs`), Night round over 365 days (one of today's 3 rounds), first finding, CORV-418 panel, Lots tab. Record every time (`t11-judge-path`). Install time on a judge's site is not measurable here; state it as not measured.
- [ ] **Step 4: P6.** Compare the load to Plan 5's 6.8 min. If not faster, or any request is missing (JQL counts 418 / 412 / 6 as the user), set `DEMO_PARALLEL = 1`, redeploy and say so.
- [ ] **Step 5:** Put the measured times into `docs/judges.md` and `JUDGE_PATH_MINUTES` (rounded up to the whole minute), test, deploy, commit with the proof.

### Task 12: Docs, final review, PR, merge

**Files:** `docs/superpowers/specs/2026-11-18-nightround-design.md` (§21 Amendments from Plan 6), `README.md` (counts, Health, judge path, Runs on Atlassian), `docs/superpowers/plans/2026-12-03-nightround-plan-6-handoff.md`, the evidence README.

- [ ] **Step 1:** Write §21 (rulings P1 to P11 as built and what the live run found), the README updates and the handoff (done means item by item, deviations, open items).
- [ ] **Step 2:** `npm run check` and save `t12-tests`, `t12-bundle`.
- [ ] **Step 3:** One whole-branch review on the most capable model (`superpowers:requesting-code-review`); fix Critical and Important findings test first; list Minors in the handoff.
- [ ] **Step 4:** Push, open the PR against `main`, wait for CI green, merge (the task brief makes the merge part of done; if the merge is refused by a permission check, ask the user).

### Task 13: The freeze: production deploy and the installation link

- [ ] **Step 1:** From `main` after the merge: `proof.sh t13-prod-deploy forge deploy -e production --non-interactive`. Do **not** run `forge install` for production on the development site.
- [ ] **Step 2:** `proof.sh t13-prod-eligibility forge eligibility -e production --non-interactive`.
- [ ] **Step 3:** `proof.sh t13-console forge console` names the developer console page. In the console, the Distribution page gives the installation link once sharing is on. Turning sharing on fills a form and may accept terms: ask the user in chat first, then do it or let the user do it. Record the link's presence masked (the link itself goes in the Devpost draft, which the user publishes; it holds the app ID only, no site data).

### Task 14: The Devpost entry

- [ ] **Step 1:** Update `docs/submission/devpost-draft.md`: the figures from Plans 5 and 6 with links to proof, the installation link, the judge path, Health, Runs on Atlassian, the "What's next" section rewritten for after the hackathon; leave **Needs: video** only.
- [ ] **Step 2:** Ask the user before entering anything into the Devpost form. On a yes, fill every field from the draft in the browser and save the draft without submitting. The video upload and the Submit click are the user's.
- [ ] **Step 3:** Commit the draft, push, and update the TAKEOVER file's status section (local, not committed).
