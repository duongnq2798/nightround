import type { Category, DeterminationRecord, Evidence, Outcome } from '@nightround/contract';
import type { LlmPolicy, TriageResult } from '@nightround/screening';
import type { DemoDevices } from '../domain/demo/dataset';
import { DETERMINATION_COLUMNS, fromRow, toRow } from '../domain/determination-row';
import { ERASED_ACCOUNT, isReportableAccount } from '../domain/personal-data';
import {
  fromRow as decisionFromRow,
  toRow as decisionToRow,
  REPORTABILITY_COLUMNS,
} from '../domain/reportability-row';
import { normalizeRegimes, type Regime, type ReportabilityDecision } from '../domain/reporting';
import { PROJECT_KEY_RE } from '../domain/settings';
import type {
  AccountStore,
  DeterminationStore,
  DeviceInfo,
  DeviceRegistry,
  FindingRow,
  FindingStatus,
  FindingStore,
  HealthPort,
  LotIndexPort,
  LotIndexRow,
  ReportabilityStore,
  ScanRow,
  ScanStatus,
  ScanStore,
  TriageCachePort,
  UsagePort,
} from '../ports';

export type SqlValue = string | number | null;

/** The two calls Nightround makes on Forge SQL; forge-sql.ts binds them to @forge/sql. */
export interface SqlRunner {
  rows(statement: string, params?: SqlValue[]): Promise<Record<string, unknown>[]>;
  /** Runs a write; resolves to the number of rows it changed. */
  run(statement: string, params?: SqlValue[]): Promise<number>;
}

type Ready = () => Promise<void>;

/**
 * Spec §4.2. Append only: a migration is never edited or renamed once deployed; a change is a new
 * migration. Times are ISO text, so a record and its hash survive the round trip unchanged.
 */
// v004 and v005 were amended in place before any Plan 4 deploy, when neither had run anywhere.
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
  [
    'v004_create_scan',
    `CREATE TABLE IF NOT EXISTS scan (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      seq INT NOT NULL,
      project_key VARCHAR(16) NOT NULL,
      window_days INT NOT NULL,
      started_by VARCHAR(128) NOT NULL,
      started_at VARCHAR(32) NOT NULL,
      finished_at VARCHAR(32) NULL,
      status VARCHAR(16) NOT NULL,
      issue_ids TEXT NULL,
      cursor_pos INT NOT NULL DEFAULT 0,
      total INT NULL,
      capped TINYINT(1) NOT NULL DEFAULT 0,
      reviewed INT NOT NULL DEFAULT 0,
      evaluated INT NOT NULL DEFAULT 0,
      candidates INT NOT NULL DEFAULT 0,
      held INT NOT NULL DEFAULT 0,
      llm_calls INT NOT NULL DEFAULT 0,
      error VARCHAR(300) NULL,
      updated_at VARCHAR(32) NOT NULL,
      UNIQUE KEY uq_scan_seq (seq),
      KEY idx_scan_project (project_key, started_at)
    )`,
  ],
  [
    'v005_create_finding',
    `CREATE TABLE IF NOT EXISTS finding (
      scan_id VARCHAR(64) NOT NULL,
      issue_key VARCHAR(32) NOT NULL,
      position INT NOT NULL,
      score INT NOT NULL,
      verdict VARCHAR(16) NOT NULL,
      harm_signal TINYINT(1) NOT NULL,
      held BOOLEAN NOT NULL DEFAULT FALSE,
      evidence TEXT NOT NULL,
      categories TEXT NOT NULL,
      lots TEXT NOT NULL,
      mode VARCHAR(16) NOT NULL,
      resolved_at VARCHAR(32) NULL,
      closed_by VARCHAR(128) NULL,
      status VARCHAR(16) NOT NULL,
      actor VARCHAR(128) NULL,
      reason VARCHAR(300) NULL,
      updated_at VARCHAR(32) NOT NULL,
      PRIMARY KEY (scan_id, issue_key)
    )`,
  ],
  [
    'v006_create_complaint_index',
    `CREATE TABLE IF NOT EXISTS complaint_index (
      issue_key VARCHAR(32) NOT NULL,
      lot VARCHAR(40) NOT NULL,
      udi_di VARCHAR(40) NULL,
      categories TEXT NOT NULL,
      received_at VARCHAR(10) NOT NULL,
      outcome VARCHAR(16) NOT NULL,
      PRIMARY KEY (issue_key, lot),
      KEY idx_complaint_lot (lot, received_at)
    )`,
  ],
  [
    'v007_create_device_product',
    `CREATE TABLE IF NOT EXISTS device_product (
      udi_di VARCHAR(40) NOT NULL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      model VARCHAR(100) NOT NULL,
      fda_code VARCHAR(10) NULL,
      markets VARCHAR(100) NULL
    )`,
  ],
  [
    'v008_create_device_lot',
    `CREATE TABLE IF NOT EXISTS device_lot (
      lot VARCHAR(40) NOT NULL PRIMARY KEY,
      udi_di VARCHAR(40) NOT NULL,
      manufactured VARCHAR(10) NULL,
      expiry VARCHAR(10) NULL,
      quantity INT NULL
    )`,
  ],
  [
    'v009_create_scan_usage',
    `CREATE TABLE IF NOT EXISTS scan_usage (
      usage_day VARCHAR(10) NOT NULL PRIMARY KEY,
      scans INT NOT NULL DEFAULT 0
    )`,
  ],
  // Plan 5 (R22): the first ALTER TABLE migrations, one statement each.
  ['v010_add_finding_content_hash', 'ALTER TABLE finding ADD COLUMN content_hash CHAR(64) NULL'],
  ['v011_add_finding_carried_from', 'ALTER TABLE finding ADD COLUMN carried_from INT NULL'],
  ['v012_add_scan_skipped', 'ALTER TABLE scan ADD COLUMN skipped INT NULL'],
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
  // Reporting clocks (spec 2026-12-11): the reportability record, append only.
  [
    'v015_create_reportability_decision',
    `CREATE TABLE IF NOT EXISTS reportability_decision (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      issue_key VARCHAR(32) NOT NULL,
      determination_id VARCHAR(64) NOT NULL,
      regime VARCHAR(8) NOT NULL,
      outcome VARCHAR(16) NOT NULL,
      reported_on VARCHAR(10) NULL,
      reference VARCHAR(100) NULL,
      rationale TEXT NULL,
      decided_by VARCHAR(128) NOT NULL,
      decided_at VARCHAR(32) NOT NULL,
      KEY idx_reportability_issue (issue_key, decided_at)
    )`,
  ],
  // Personal data reporting (spec 2026-12-11, fix round M3): the account columns the weekly report
  // groups by and the erasure updates, one index each; none had one.
  [
    'v016_index_determination_decided_by',
    'CREATE INDEX IF NOT EXISTS idx_determination_decided_by ON determination (decided_by)',
  ],
  [
    'v017_index_scan_started_by',
    'CREATE INDEX IF NOT EXISTS idx_scan_started_by ON scan (started_by)',
  ],
  [
    'v018_index_finding_closed_by',
    'CREATE INDEX IF NOT EXISTS idx_finding_closed_by ON finding (closed_by)',
  ],
  ['v019_index_finding_actor', 'CREATE INDEX IF NOT EXISTS idx_finding_actor ON finding (actor)'],
  [
    'v020_index_reportability_decided_by',
    'CREATE INDEX IF NOT EXISTS idx_reportability_decided_by ON reportability_decision (decided_by)',
  ],
];

/** At most this many records are read for one project (R7); the newest come first. */
export const MAX_PROJECT_RECORDS = 5000;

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

  async hashOf(id: string): Promise<string | null> {
    await this.ready();
    const [row] = await this.db.rows('SELECT hash FROM determination WHERE id = ?', [id]);
    return row ? String(row.hash) : null;
  }

  async latestFor(issueKey: string): Promise<DeterminationRecord | null> {
    await this.ready();
    const [row] = await this.db.rows(
      'SELECT * FROM determination WHERE issue_key = ? ORDER BY decided_at DESC, id DESC LIMIT 1',
      [issueKey],
    );
    return row ? fromRow(row) : null;
  }

  async latestForKeys(keys: string[]): Promise<Map<string, DeterminationRecord>> {
    const latest = new Map<string, DeterminationRecord>();
    if (keys.length === 0) return latest;
    await this.ready();
    const rows = await this.db.rows(
      `SELECT * FROM determination WHERE issue_key IN (${marks(keys)}) ORDER BY decided_at DESC, id DESC`,
      keys,
    );
    for (const row of rows) {
      const record = fromRow(row);
      const best = latest.get(record.issueKey);
      if (!best || isNewer(record, best)) latest.set(record.issueKey, record);
    }
    return latest;
  }

  async historyFor(issueKey: string): Promise<DeterminationRecord[]> {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT * FROM determination WHERE issue_key = ? ORDER BY decided_at, id',
      [issueKey],
    );
    return rows.map(fromRow);
  }

  async flaggedComplaints(
    projectKey: string,
    regimes: readonly Regime[],
  ): Promise<{ records: DeterminationRecord[]; truncated: boolean }> {
    const like = projectLike(projectKey);
    const tracked = normalizeRegimes(regimes);
    await this.ready();
    // The newest record per issue first, then the filter: an issue whose newest record is not a
    // flagged complaint is left out even when an older one was. Fix round 2, N2: a complaint
    // decided for every tracked regime on that record has no open clock, so it does not count
    // toward the cap, and the oldest day 0 (the most urgent) comes first. One row past the cap
    // tells whether the read was cut.
    const rows = await this.db.rows(flaggedComplaintsSql(tracked.length), [like, ...tracked]);
    return {
      records: rows.slice(0, MAX_PROJECT_RECORDS).map(fromRow),
      truncated: rows.length > MAX_PROJECT_RECORDS,
    };
  }

  async deleteProject(projectKey: string): Promise<number> {
    const like = projectLike(projectKey);
    await this.ready();
    return this.db.run('DELETE FROM determination WHERE issue_key LIKE ?', [like]);
  }
}

const marks = (values: unknown[]) => values.map(() => '?').join(', ');

const DECIDED_FOR_REGIME =
  'EXISTS (SELECT 1 FROM reportability_decision decided WHERE decided.issue_key = newest.issue_key AND decided.determination_id = newest.id AND decided.regime = ?)';

/** The flagged complaints read, with one bound regime per tracked regime. */
function flaggedComplaintsSql(regimeCount: number): string {
  const decided =
    regimeCount > 0
      ? ` AND NOT (${Array.from({ length: regimeCount }, () => DECIDED_FOR_REGIME).join(' AND ')})`
      : '';
  return `SELECT ${DETERMINATION_COLUMNS.join(', ')} FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY issue_key ORDER BY decided_at DESC, id DESC) AS rn FROM determination WHERE issue_key LIKE ?) newest WHERE rn = 1 AND outcome = 'COMPLAINT' AND reportability_flag = 1${decided} ORDER BY day_zero, issue_key LIMIT ${MAX_PROJECT_RECORDS + 1}`;
}

/** Keys per `IN (...)` list when reading decisions for many requests. */
export const DECISION_KEY_CHUNK = 100;

const INSERT_DECISION = `INSERT INTO reportability_decision (${REPORTABILITY_COLUMNS.join(', ')}) VALUES (${marks([...REPORTABILITY_COLUMNS])})`;

/** Forge SQL `reportability_decision` (spec 2026-12-11): append only, so it has no update. */
export class SqlReportability implements ReportabilityStore {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async insert(decision: ReportabilityDecision): Promise<void> {
    await this.ready();
    const row = decisionToRow(decision);
    await this.db.run(
      INSERT_DECISION,
      REPORTABILITY_COLUMNS.map((column) => row[column]),
    );
  }

  async forIssue(issueKey: string): Promise<ReportabilityDecision[]> {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT * FROM reportability_decision WHERE issue_key = ? ORDER BY decided_at, id',
      [issueKey],
    );
    return rows.map(decisionFromRow);
  }

  async forIssues(issueKeys: string[]): Promise<ReportabilityDecision[]> {
    const keys = [...new Set(issueKeys)];
    if (keys.length === 0) return [];
    await this.ready();
    const decisions: ReportabilityDecision[] = [];
    for (let at = 0; at < keys.length; at += DECISION_KEY_CHUNK) {
      const chunk = keys.slice(at, at + DECISION_KEY_CHUNK);
      const rows = await this.db.rows(
        `SELECT * FROM reportability_decision WHERE issue_key IN (${marks(chunk)}) ORDER BY decided_at, id`,
        chunk,
      );
      decisions.push(...rows.map(decisionFromRow));
    }
    return decisions;
  }

  async deleteProject(projectKey: string): Promise<number> {
    const like = projectLike(projectKey);
    await this.ready();
    return this.db.run('DELETE FROM reportability_decision WHERE issue_key LIKE ?', [like]);
  }
}

/**
 * The bound value of `issue_key LIKE ?` for one project (Remove demo data). The key is checked
 * against PROJECT_KEY_RE first and is only ever bound, never put in the statement; an underscore
 * is a LIKE wildcard, so it is escaped.
 */
export function projectLike(projectKey: string): string {
  if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Invalid project key.');
  return `${projectKey.replaceAll('_', '\\_')}-%`;
}

const isNewer = (a: DeterminationRecord, b: DeterminationRecord) =>
  a.decidedAt === b.decidedAt ? a.id > b.id : a.decidedAt > b.decidedAt;

function parseResult(value: unknown): TriageResult | null {
  try {
    const parsed = JSON.parse(String(value)) as TriageResult | null;
    if (!parsed || typeof parsed.verdict !== 'string') return null;
    if (parsed.llmVerdict !== undefined) return parsed;
    // Written before llmVerdict existed: a hybrid result cannot say what the model judged, so it is a miss.
    return parsed.mode === 'hybrid' ? null : { ...parsed, llmVerdict: null };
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

export class SqlHealth implements HealthPort {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async count(day: string, increments: Record<string, number>): Promise<void> {
    const entries = Object.entries(increments).filter(([, n]) => n > 0);
    if (entries.length === 0) return;
    await this.ready();
    await this.db.run(
      `INSERT INTO health_count (usage_day, metric, n) VALUES ${entries.map(() => '(?, ?, ?)').join(', ')} ON DUPLICATE KEY UPDATE n = n + VALUES(n)`,
      entries.flatMap(([metric, n]) => [day, metric, n]),
    );
  }

  async countsSince(day: string) {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT usage_day, metric, n FROM health_count WHERE usage_day >= ? ORDER BY usage_day, metric',
      [day],
    );
    return rows.map((r) => ({
      day: String(r.usage_day),
      metric: String(r.metric),
      n: Number(r.n) || 0,
    }));
  }

  async recordError(row: { id: string; at: string; source: string; kind: string }) {
    await this.ready();
    await this.db.run('INSERT INTO app_error (id, at, source, kind) VALUES (?, ?, ?, ?)', [
      row.id,
      row.at,
      row.source.slice(0, 64),
      row.kind.slice(0, 64),
    ]);
  }

  async recentErrors(limit: number) {
    await this.ready();
    const rows = await this.db.rows(
      `SELECT at, source, kind FROM app_error ORDER BY at DESC LIMIT ${Math.max(1, Math.min(100, Math.floor(Number.isFinite(limit) ? limit : 20)))}`,
    );
    return rows.map((r) => ({ at: String(r.at), source: String(r.source), kind: String(r.kind) }));
  }

  async pruneErrors(before: string) {
    await this.ready();
    return this.db.run('DELETE FROM app_error WHERE at < ?', [before]);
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

  async daysSince(day: string) {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT usage_day, llm_calls, input_tokens, output_tokens FROM llm_usage WHERE usage_day >= ?',
      [day],
    );
    return rows.map((r) => ({
      day: String(r.usage_day).slice(0, 10),
      llmCalls: Number(r.llm_calls) || 0,
      inputTokens: Number(r.input_tokens) || 0,
      outputTokens: Number(r.output_tokens) || 0,
    }));
  }

  async addScan(day: string): Promise<void> {
    await this.ready();
    await this.db.run(
      'INSERT INTO scan_usage (usage_day, scans) VALUES (?, 1) ON DUPLICATE KEY UPDATE scans = scans + 1',
      [day],
    );
  }

  async scansOn(day: string): Promise<number> {
    await this.ready();
    const [row] = await this.db.rows('SELECT scans FROM scan_usage WHERE usage_day = ?', [day]);
    return row ? Number(row.scans) || 0 : 0;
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

function jsonList<T>(value: unknown): T[] | null {
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

const textOrNull = (value: unknown) =>
  value === null || value === undefined ? null : String(value);
const numberOrNull = (value: unknown) =>
  value === null || value === undefined ? null : Number(value);
const flag = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true';
const isDuplicateKey = (error: unknown) => /duplicate/i.test(String((error as Error)?.message));

/** ScanRow field to column, in insert order. */
const SCAN_COLUMNS = {
  id: 'id',
  seq: 'seq',
  projectKey: 'project_key',
  windowDays: 'window_days',
  startedBy: 'started_by',
  startedAt: 'started_at',
  finishedAt: 'finished_at',
  status: 'status',
  issueIds: 'issue_ids',
  cursor: 'cursor_pos',
  total: 'total',
  capped: 'capped',
  reviewed: 'reviewed',
  evaluated: 'evaluated',
  candidates: 'candidates',
  held: 'held',
  skipped: 'skipped',
  llmCalls: 'llm_calls',
  error: 'error',
  updatedAt: 'updated_at',
} as const satisfies Record<keyof ScanRow, string>;

function scanValue(field: keyof ScanRow, row: Partial<ScanRow>): SqlValue {
  const value = row[field];
  if (field === 'issueIds') return value ? JSON.stringify(value) : null;
  if (field === 'capped') return value ? 1 : 0;
  if (field === 'error') return typeof value === 'string' ? value.slice(0, 300) : null;
  return (value ?? null) as SqlValue;
}

function scanFromRow(row: Record<string, unknown>): ScanRow {
  return {
    id: String(row.id),
    seq: Number(row.seq),
    projectKey: String(row.project_key),
    windowDays: Number(row.window_days),
    startedBy: String(row.started_by),
    startedAt: String(row.started_at),
    finishedAt: textOrNull(row.finished_at),
    status: String(row.status) as ScanStatus,
    issueIds: row.issue_ids === null ? null : jsonList<string>(row.issue_ids),
    cursor: Number(row.cursor_pos),
    total: numberOrNull(row.total),
    capped: flag(row.capped),
    reviewed: Number(row.reviewed),
    evaluated: Number(row.evaluated),
    candidates: Number(row.candidates),
    held: Number(row.held),
    skipped: Number(row.skipped ?? 0),
    llmCalls: Number(row.llm_calls),
    error: textOrNull(row.error),
    updatedAt: String(row.updated_at),
  };
}

/** Forge SQL `scan` (spec §6.2). */
export class SqlScans implements ScanStore {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async create(input: Omit<ScanRow, 'seq'>): Promise<ScanRow> {
    await this.ready();
    const fields = Object.keys(SCAN_COLUMNS) as (keyof ScanRow)[];
    // Two starts at once can read the same MAX(seq); the unique key refuses the second, which retries once.
    for (let attempt = 0; ; attempt += 1) {
      const [next] = await this.db.rows('SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM scan');
      const row: ScanRow = { ...input, seq: Number(next?.next) || 1 };
      try {
        await this.db.run(
          `INSERT INTO scan (${fields.map((f) => SCAN_COLUMNS[f]).join(', ')}) VALUES (${marks(fields)})`,
          fields.map((f) => scanValue(f, row)),
        );
        return row;
      } catch (error) {
        if (attempt > 0 || !isDuplicateKey(error)) throw error;
      }
    }
  }

  async get(id: string): Promise<ScanRow | null> {
    await this.ready();
    const [row] = await this.db.rows('SELECT * FROM scan WHERE id = ?', [id]);
    return row ? scanFromRow(row) : null;
  }

  async latest(projectKey: string): Promise<ScanRow | null> {
    await this.ready();
    const [row] = await this.db.rows(
      'SELECT * FROM scan WHERE project_key = ? ORDER BY started_at DESC, seq DESC LIMIT 1',
      [projectKey],
    );
    return row ? scanFromRow(row) : null;
  }

  async recent(limit: number): Promise<ScanRow[]> {
    await this.ready();
    const rows = await this.db.rows(
      `SELECT * FROM scan ORDER BY started_at DESC, seq DESC LIMIT ${Math.max(1, Math.min(100, Math.floor(Number.isFinite(limit) ? limit : 10)))}`,
    );
    return rows.map(scanFromRow);
  }

  async update(id: string, patch: Partial<Omit<ScanRow, 'id' | 'seq'>>): Promise<void> {
    const fields = (Object.keys(patch) as (keyof ScanRow)[]).filter(
      (f) => f !== 'id' && f !== 'seq' && patch[f] !== undefined,
    );
    if (fields.length === 0) return;
    await this.ready();
    await this.db.run(
      `UPDATE scan SET ${fields.map((f) => `${SCAN_COLUMNS[f]} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map((f) => scanValue(f, patch)), id],
    );
  }

  async deleteProject(projectKey: string): Promise<number> {
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Invalid project key.');
    await this.ready();
    return this.db.run('DELETE FROM scan WHERE project_key = ?', [projectKey]);
  }
}

function findingFromRow(row: Record<string, unknown>): FindingRow {
  return {
    scanId: String(row.scan_id),
    issueKey: String(row.issue_key),
    position: Number(row.position),
    score: Number(row.score),
    verdict: String(row.verdict) as FindingRow['verdict'],
    harmSignal: flag(row.harm_signal),
    held: flag(row.held),
    evidence: jsonList<Evidence>(row.evidence) ?? [],
    categories: jsonList<Category>(row.categories) ?? [],
    lots: jsonList<string>(row.lots) ?? [],
    mode: String(row.mode) as FindingRow['mode'],
    resolvedAt: textOrNull(row.resolved_at),
    closedBy: textOrNull(row.closed_by),
    status: String(row.status) as FindingStatus,
    actor: textOrNull(row.actor),
    reason: textOrNull(row.reason),
    updatedAt: String(row.updated_at),
    contentHash: textOrNull(row.content_hash),
    carriedFrom: numberOrNull(row.carried_from),
  };
}

/** Forge SQL `finding`: one row per (scan, request). */
export class SqlFindings implements FindingStore {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async insert(row: FindingRow): Promise<void> {
    await this.ready();
    await this.db.run(
      'INSERT IGNORE INTO finding (scan_id, issue_key, position, score, verdict, harm_signal, held, evidence, categories, lots, mode, resolved_at, closed_by, status, actor, reason, updated_at, content_hash, carried_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        row.scanId,
        row.issueKey,
        row.position,
        row.score,
        row.verdict,
        row.harmSignal ? 1 : 0,
        row.held ? 1 : 0,
        JSON.stringify(row.evidence),
        JSON.stringify(row.categories),
        JSON.stringify(row.lots),
        row.mode,
        row.resolvedAt,
        row.closedBy,
        row.status,
        row.actor,
        row.reason?.slice(0, 300) ?? null,
        row.updatedAt,
        row.contentHash,
        row.carriedFrom,
      ],
    );
  }

  async list(scanId: string): Promise<FindingRow[]> {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT * FROM finding WHERE scan_id = ? ORDER BY position, issue_key',
      [scanId],
    );
    return rows.map(findingFromRow);
  }

  async forIssue(issueKey: string): Promise<{ row: FindingRow; seq: number }[]> {
    await this.ready();
    const rows = await this.db.rows(
      'SELECT f.*, s.seq AS scan_seq FROM finding f JOIN scan s ON s.id = f.scan_id WHERE f.issue_key = ? ORDER BY s.seq DESC',
      [issueKey],
    );
    return rows.map((row) => ({ row: findingFromRow(row), seq: Number(row.scan_seq) }));
  }

  async setStatus(
    scanId: string,
    issueKey: string,
    change: { status: FindingStatus; actor: string; reason: string | null; at: string },
  ): Promise<boolean> {
    await this.ready();
    const changed = await this.db.run(
      "UPDATE finding SET status = ?, actor = ?, reason = ?, updated_at = ? WHERE scan_id = ? AND issue_key = ? AND status = 'open'",
      [
        change.status,
        change.actor,
        change.reason?.slice(0, 300) ?? null,
        change.at,
        scanId,
        issueKey,
      ],
    );
    return changed > 0;
  }

  async deleteProject(projectKey: string): Promise<number> {
    const like = projectLike(projectKey);
    await this.ready();
    return this.db.run('DELETE FROM finding WHERE issue_key LIKE ?', [like]);
  }
}

/** Forge SQL `complaint_index`: the Lots tab reads it. */
export class SqlLotIndex implements LotIndexPort {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async replace(issueKey: string, rows: LotIndexRow[]): Promise<void> {
    await this.ready();
    await this.db.run('DELETE FROM complaint_index WHERE issue_key = ?', [issueKey]);
    for (const row of rows) {
      await this.db.run(
        'INSERT IGNORE INTO complaint_index (issue_key, lot, udi_di, categories, received_at, outcome) VALUES (?, ?, ?, ?, ?, ?)',
        [
          row.issueKey,
          row.lot,
          row.udiDi,
          JSON.stringify(row.categories),
          row.receivedAt,
          row.outcome,
        ],
      );
    }
  }

  async complaintsSince(sinceDay: string, lots?: string[]): Promise<LotIndexRow[]> {
    if (lots && lots.length === 0) return [];
    await this.ready();
    const rows = await this.db.rows(
      `SELECT issue_key, lot, udi_di, categories, received_at, outcome FROM complaint_index WHERE outcome = 'COMPLAINT' AND received_at >= ?${lots ? ` AND lot IN (${marks(lots)})` : ''} ORDER BY received_at, issue_key, lot`,
      [sinceDay, ...(lots ?? [])],
    );
    return rows.map((row) => ({
      issueKey: String(row.issue_key),
      lot: String(row.lot),
      udiDi: textOrNull(row.udi_di),
      categories: jsonList<Category>(row.categories) ?? [],
      receivedAt: String(row.received_at),
      outcome: String(row.outcome) as Outcome,
    }));
  }

  async deleteProject(projectKey: string): Promise<number> {
    const like = projectLike(projectKey);
    await this.ready();
    return this.db.run('DELETE FROM complaint_index WHERE issue_key LIKE ?', [like]);
  }
}

/**
 * Every SQL column that holds an Atlassian account ID, with the column that says when the row was
 * written (spec 2026-12-11, personal data reporting). A test checks that it lists every
 * VARCHAR(128) column of MIGRATIONS, so a new account column cannot be missed.
 */
export const ACCOUNT_COLUMNS = [
  { table: 'determination', column: 'decided_by', writtenAt: 'decided_at' },
  { table: 'scan', column: 'started_by', writtenAt: 'started_at' },
  { table: 'finding', column: 'closed_by', writtenAt: 'updated_at' },
  { table: 'finding', column: 'actor', writtenAt: 'updated_at' },
  { table: 'reportability_decision', column: 'decided_by', writtenAt: 'decided_at' },
] as const;

/**
 * The account IDs in Forge SQL, for the personal data report cycle. Erasure is the only update
 * ever made to the append-only tables, and it changes only the account column.
 */
export class SqlAccounts implements AccountStore {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async accounts(): Promise<{ accountId: string; updatedAt: string }[]> {
    await this.ready();
    const found: { accountId: string; updatedAt: string }[] = [];
    for (const { table, column, writtenAt } of ACCOUNT_COLUMNS) {
      const rows = await this.db.rows(
        `SELECT ${column} AS account_id, MAX(${writtenAt}) AS updated_at FROM ${table} WHERE ${column} IS NOT NULL GROUP BY ${column}`,
      );
      for (const row of rows) {
        found.push({ accountId: String(row.account_id), updatedAt: String(row.updated_at) });
      }
    }
    return found;
  }

  async determinationRows(accountId: string): Promise<{ issueKey: string; id: string }[]> {
    if (!isReportableAccount(accountId)) return [];
    await this.ready();
    const rows = await this.db.rows(
      'SELECT issue_key, id FROM determination WHERE decided_by = ? ORDER BY issue_key, id',
      [accountId],
    );
    return rows.map((row) => ({ issueKey: String(row.issue_key), id: String(row.id) }));
  }

  async eraseDetermination(accountId: string, issueKey: string): Promise<number> {
    if (!isReportableAccount(accountId)) return 0;
    await this.ready();
    return this.db.run(
      'UPDATE determination SET decided_by = ? WHERE decided_by = ? AND issue_key = ?',
      [ERASED_ACCOUNT, accountId, issueKey],
    );
  }

  async eraseOthers(accountId: string): Promise<number> {
    if (!isReportableAccount(accountId)) return 0;
    await this.ready();
    let changed = 0;
    for (const { table, column } of ACCOUNT_COLUMNS) {
      // Erased request by request, after that request's issue property (eraseDetermination).
      if (table === 'determination') continue;
      changed += await this.db.run(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [
        ERASED_ACCOUNT,
        accountId,
      ]);
    }
    return changed;
  }
}

/** The SQL device registry: the wizard's fallback when Assets is not available. */
export class SqlDeviceRegistry implements DeviceRegistry {
  constructor(
    private readonly db: SqlRunner,
    private readonly ready: Ready,
  ) {}

  async lookup(query: { lots: string[]; udiDis: string[] }): Promise<DeviceInfo> {
    if (query.lots.length === 0 && query.udiDis.length === 0) return { products: [], lots: [] };
    await this.ready();
    const lotRows =
      query.lots.length === 0
        ? []
        : await this.db.rows(
            `SELECT l.lot, l.udi_di, l.expiry, p.name AS product_name FROM device_lot l LEFT JOIN device_product p ON p.udi_di = l.udi_di WHERE l.lot IN (${marks(query.lots)})`,
            query.lots,
          );
    const lots = lotRows.map((row) => ({
      lot: String(row.lot),
      udiDi: textOrNull(row.udi_di),
      productName: textOrNull(row.product_name),
      expiry: textOrNull(row.expiry),
    }));
    const udiDis = [
      ...new Set([...query.udiDis, ...lots.flatMap((l) => (l.udiDi ? [l.udiDi] : []))]),
    ];
    const productRows =
      udiDis.length === 0
        ? []
        : await this.db.rows(
            `SELECT udi_di, name, model FROM device_product WHERE udi_di IN (${marks(udiDis)})`,
            udiDis,
          );
    return {
      products: productRows.map((row) => ({
        udiDi: String(row.udi_di),
        name: String(row.name),
        model: String(row.model),
      })),
      lots,
    };
  }

  async install(devices: DemoDevices): Promise<void> {
    await this.ready();
    for (const p of devices.products) {
      await this.db.run(
        'INSERT INTO device_product (udi_di, name, model, fda_code, markets) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), model = VALUES(model), fda_code = VALUES(fda_code), markets = VALUES(markets)',
        [p.udiDi, p.name, p.model, p.fdaCode, p.markets],
      );
    }
    for (const l of devices.lots) {
      await this.db.run(
        'INSERT INTO device_lot (lot, udi_di, manufactured, expiry, quantity) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE udi_di = VALUES(udi_di), manufactured = VALUES(manufactured), expiry = VALUES(expiry), quantity = VALUES(quantity)',
        [l.lot, l.udiDi, l.manufactured, l.expiry, l.quantity],
      );
    }
  }

  async clear(devices: DemoDevices): Promise<void> {
    await this.ready();
    const lots = devices.lots.map((l) => l.lot);
    const udiDis = devices.products.map((p) => p.udiDi);
    if (lots.length > 0) {
      await this.db.run(`DELETE FROM device_lot WHERE lot IN (${marks(lots)})`, lots);
    }
    if (udiDis.length > 0) {
      await this.db.run(`DELETE FROM device_product WHERE udi_di IN (${marks(udiDis)})`, udiDis);
    }
  }
}
