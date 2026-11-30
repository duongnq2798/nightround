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
import type { MarksPort, PendingPort, ReportPort, SettingsPort } from '../ports';

/** Spec §4.4 KVS keys. */
export const KVS_KEYS = {
  settings: 'settings',
  setup: 'setup',
  gate: 'gate',
  reportIndex: 'eval-index',
  pending: (issueKey: string) => `pending:${issueKey}`,
  seed: (issueKey: string) => `seed:${issueKey}`,
  triageHash: (issueKey: string) => `triage-hash:${issueKey}`,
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
