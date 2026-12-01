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
