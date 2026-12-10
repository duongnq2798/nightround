import { kvs, WhereConditions } from '@forge/kvs';
import type { EvalReport } from '../api-types';
import {
  type ErasureState,
  type LastReport,
  parseErasureState,
  parseLastReport,
  type Stored,
} from '../domain/personal-data';
import {
  type GateRecord,
  PROJECT_KEY_RE,
  parseGateRecords,
  parseSettings,
  parseSetup,
  type Settings,
  type Setup,
} from '../domain/settings';
import type {
  MarksPort,
  PendingPort,
  PersonalDataStatePort,
  ReportPort,
  SettingsPort,
} from '../ports';

/** Spec §4.4 KVS keys. */
export const KVS_KEYS = {
  settings: 'settings',
  setup: 'setup',
  gate: 'gate',
  reportIndex: 'eval-index',
  pending: (issueKey: string) => `pending:${issueKey}`,
  seed: (issueKey: string) => `seed:${issueKey}`,
  triageHash: (issueKey: string) => `triage-hash:${issueKey}`,
  demoSeed: (seedId: string) => `demo-seed:${seedId}`,
  demoDone: (seedId: string) => `demo-done:${seedId}`,
  batchPending: (batch: number) => `demo-batch-pending:${batch}`,
  batchDone: (batch: number) => `demo-batch-done:${batch}`,
  report: (runId: string) => `eval:${runId}`,
  lastReport: 'personal-data:last-report',
  pendingErasure: 'personal-data:pending-erasure',
} as const;

/** The personal data run's state (spec 2026-12-11, fix round). */
export class KvsPersonalData implements PersonalDataStatePort {
  async lastReport(): Promise<Stored<LastReport | null>> {
    return parseLastReport(await kvs.get(KVS_KEYS.lastReport));
  }
  async saveLastReport(report: LastReport): Promise<void> {
    await kvs.set(KVS_KEYS.lastReport, report);
  }
  async erasure(): Promise<Stored<ErasureState>> {
    return parseErasureState(await kvs.get(KVS_KEYS.pendingErasure));
  }
  async saveErasure(state: ErasureState): Promise<void> {
    await kvs.set(KVS_KEYS.pendingErasure, state);
  }
}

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
  async saveSetup(setup: Setup): Promise<void> {
    await kvs.set(KVS_KEYS.setup, setup);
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

/** kvs.batchSet and batchDelete take at most 25 items a call. */
const KVS_BATCH = 25;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function assertBatch(result: { failedKeys: { key: string }[] }, what: string) {
  if (result.failedKeys.length > 0) {
    throw new Error(`${what} failed for ${result.failedKeys.length} keys`);
  }
}

/** A batchGet lists a key that does not exist in failedKeys; that is absent, not a failure. */
const NOT_FOUND_CODES = new Set(['NOT_FOUND', 'KEY_NOT_FOUND']);

function isNotFound(failed: { error?: { code?: string } }): boolean {
  return NOT_FOUND_CODES.has(failed.error?.code ?? '');
}

/** Every key with the prefix, with its value (a cursor walk of kvs.query). */
async function entriesWithPrefix(prefix: string): Promise<{ key: string; value: unknown }[]> {
  const found: { key: string; value: unknown }[] = [];
  let cursor: string | undefined;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany<unknown>();
    found.push(...page.results.map((r) => ({ key: r.key, value: r.value })));
    cursor = page.nextCursor;
  } while (cursor);
  return found;
}

/** Which of the keys exist, by batchGet in groups of 25; any failure but a missing key throws. */
async function existingKeys(keys: string[], what: string): Promise<Set<string>> {
  const found = new Set<string>();
  for (const group of chunks(keys, KVS_BATCH)) {
    const result = await kvs.batchGet<unknown>(group.map((key) => ({ key })));
    const broken = result.failedKeys.filter((f) => !isNotFound(f));
    if (broken.length > 0) {
      const codes = [...new Set(broken.map((f) => f.error?.code ?? 'unknown'))].join(', ');
      throw new Error(`kvs batchGet ${what} failed: ${codes}`);
    }
    for (const r of result.successfulKeys) found.add(r.key);
  }
  return found;
}

async function deleteKeys(keys: string[]): Promise<void> {
  for (const group of chunks(keys, KVS_BATCH)) {
    assertBatch(await kvs.batchDelete(group.map((key) => ({ key }))), 'kvs batchDelete');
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

export class KvsMarks implements MarksPort {
  async isSeed(issueKey: string): Promise<boolean> {
    return (await kvs.get<unknown>(KVS_KEYS.seed(issueKey))) === true;
  }
  async markSeed(issueKey: string): Promise<void> {
    await kvs.set(KVS_KEYS.seed(issueKey), true);
  }
  async clearSeed(issueKey: string): Promise<void> {
    await kvs.delete(KVS_KEYS.seed(issueKey));
  }
  async triageHash(issueKey: string): Promise<string | null> {
    const value = await kvs.get<unknown>(KVS_KEYS.triageHash(issueKey));
    return typeof value === 'string' ? value : null;
  }
  async setTriageHash(issueKey: string, hash: string): Promise<void> {
    await kvs.set(KVS_KEYS.triageHash(issueKey), hash);
  }
  async demoSeed(seedId: string): Promise<string | null> {
    const value = await kvs.get<unknown>(KVS_KEYS.demoSeed(seedId));
    return typeof value === 'string' ? value : null;
  }
  async setDemoSeeds(entries: [seedId: string, issueKey: string][]): Promise<void> {
    for (const group of chunks(entries, KVS_BATCH)) {
      assertBatch(
        await kvs.batchSet(
          group.map(([seedId, issueKey]) => ({ key: KVS_KEYS.demoSeed(seedId), value: issueKey })),
        ),
        'kvs batchSet demo-seed',
      );
    }
  }
  async demoDone(seedIds: string[]): Promise<Set<string>> {
    const found = await existingKeys(seedIds.map(KVS_KEYS.demoDone), 'demo-done');
    return new Set(seedIds.filter((seedId) => found.has(KVS_KEYS.demoDone(seedId))));
  }
  async markDemoDone(seedIds: string[]): Promise<void> {
    for (const group of chunks(seedIds, KVS_BATCH)) {
      assertBatch(
        await kvs.batchSet(
          group.map((seedId) => ({ key: KVS_KEYS.demoDone(seedId), value: true })),
        ),
        'kvs batchSet demo-done',
      );
    }
  }
  async batchPending(batch: number): Promise<boolean> {
    return (await kvs.get<unknown>(KVS_KEYS.batchPending(batch))) === true;
  }
  async setBatchPending(batch: number, pending: boolean): Promise<void> {
    if (pending) await kvs.set(KVS_KEYS.batchPending(batch), true);
    else await kvs.delete(KVS_KEYS.batchPending(batch));
  }
  async batchesDone(batches: number): Promise<Set<number>> {
    const numbers = Array.from({ length: batches }, (_, i) => i + 1);
    const found = await existingKeys(numbers.map(KVS_KEYS.batchDone), 'demo-batch-done');
    return new Set(numbers.filter((n) => found.has(KVS_KEYS.batchDone(n))));
  }
  async setBatchDone(batch: number): Promise<void> {
    await kvs.set(KVS_KEYS.batchDone(batch), true);
  }
  async markSeeds(keys: string[]): Promise<void> {
    for (const group of chunks(keys, KVS_BATCH)) {
      assertBatch(
        await kvs.batchSet(group.map((key) => ({ key: KVS_KEYS.seed(key), value: true }))),
        'kvs batchSet seed',
      );
    }
  }
  async clearProject(projectKey: string): Promise<number> {
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Invalid project key.');
    const prefix = `${projectKey}-`;
    const doomed = [
      ...(await entriesWithPrefix(KVS_KEYS.seed(prefix))),
      ...(await entriesWithPrefix(KVS_KEYS.triageHash(prefix))),
      // demo-seed keys are named by seed ID; their value is the issue key.
      ...(await entriesWithPrefix(KVS_KEYS.demoSeed(''))).filter(
        (e) => typeof e.value === 'string' && e.value.startsWith(prefix),
      ),
    ].map((e) => e.key);
    // A demo-done mark is named by the seed ID, like the demo-seed entry it belongs to.
    const seedPrefix = KVS_KEYS.demoSeed('');
    const marks = doomed
      .filter((key) => key.startsWith(seedPrefix))
      .map((key) => KVS_KEYS.demoDone(key.slice(seedPrefix.length)));
    doomed.push(...marks);
    // Pending and done markers are named by batch number, not by project; the demo project is the
    // only user.
    for (const named of [KVS_KEYS.batchPending, KVS_KEYS.batchDone]) {
      doomed.push(...(await entriesWithPrefix(named(0).replace(/0$/, ''))).map((e) => e.key));
    }
    await deleteKeys(doomed);
    return doomed.length;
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
