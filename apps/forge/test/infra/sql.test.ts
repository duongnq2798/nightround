import { describe, expect, it } from 'vitest';
import { DETERMINATION_COLUMNS, toRow } from '../../src/domain/determination-row';
import {
  MIGRATIONS,
  SqlDeterminations,
  SqlDeviceRegistry,
  SqlFindings,
  SqlHealth,
  SqlLotIndex,
  SqlReportability,
  type SqlRunner,
  SqlScans,
  SqlTriageCache,
  SqlUsage,
  type SqlValue,
} from '../../src/infra/sql';
import type { FindingRow, LotIndexRow, ScanRow } from '../../src/ports';
import { record, triageResult } from '../factories';

class FakeSql implements SqlRunner {
  readonly statements: { statement: string; params: SqlValue[] }[] = [];
  /** Errors thrown by the next calls of run(), in order; undefined lets a call through. */
  failRuns: (Error | undefined)[] = [];
  /** What the next write reports as the number of rows it changed. */
  changed = 1;
  constructor(readonly answer: (statement: string) => Record<string, unknown>[] = () => []) {}
  async rows(statement: string, params: SqlValue[] = []) {
    this.statements.push({ statement, params });
    return this.answer(statement);
  }
  async run(statement: string, params: SqlValue[] = []) {
    this.statements.push({ statement, params });
    const failure = this.failRuns.shift();
    if (failure) throw failure;
    return this.changed;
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
      'v004_create_scan',
      'v005_create_finding',
      'v006_create_complaint_index',
      'v007_create_device_product',
      'v008_create_device_lot',
      'v009_create_scan_usage',
      'v010_add_finding_content_hash',
      'v011_add_finding_carried_from',
      'v012_add_scan_skipped',
      'v013_create_health_count',
      'v014_create_app_error',
      'v015_create_reportability_decision',
      'v016_index_determination_decided_by',
      'v017_index_scan_started_by',
      'v018_index_finding_closed_by',
      'v019_index_finding_actor',
      'v020_index_reportability_decided_by',
    ]);
  });
  it('add one CREATE TABLE IF NOT EXISTS statement per Plan 4 table', () => {
    const tables = [
      'scan',
      'finding',
      'complaint_index',
      'device_product',
      'device_lot',
      'scan_usage',
    ];
    expect(MIGRATIONS[3]?.[1]).toContain('held INT NOT NULL DEFAULT 0');
    expect(MIGRATIONS[4]?.[1]).toContain('held BOOLEAN NOT NULL DEFAULT FALSE');
    for (const [index, table] of tables.entries()) {
      const ddl = MIGRATIONS[3 + index]?.[1] ?? '';
      expect(ddl.startsWith(`CREATE TABLE IF NOT EXISTS ${table} (`)).toBe(true);
      expect(ddl).not.toContain(';');
    }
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

  it('reads the hash stored with a record, or null', async () => {
    const { db, ready } = setup((s) => (s.includes('rec-1') ? [] : [{ hash }]));
    expect(await new SqlDeterminations(db, ready).hashOf('rec-1')).toBe(hash);
    expect(db.statements[0]).toEqual({
      statement: 'SELECT hash FROM determination WHERE id = ?',
      params: ['rec-1'],
    });
    const empty = setup();
    expect(await new SqlDeterminations(empty.db, empty.ready).hashOf('rec-9')).toBeNull();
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

  it('misses a hybrid result written before llmVerdict existed', async () => {
    const { llmVerdict: _gone, ...old } = triageResult({ mode: 'hybrid' });
    const { db, ready } = setup(() => [{ llm_policy: 'always', result: JSON.stringify(old) }]);
    expect(await new SqlTriageCache(db, ready).get(hash, ['always'], '1.1.0')).toBeNull();
  });

  it('reads an old rules-only result as having no model verdict', async () => {
    const { llmVerdict: _gone, ...old } = triageResult({ mode: 'rules-only', model: null });
    const { db, ready } = setup(() => [{ llm_policy: 'always', result: JSON.stringify(old) }]);
    expect(await new SqlTriageCache(db, ready).get(hash, ['always'], '1.1.0')).toEqual({
      ...old,
      llmVerdict: null,
    });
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
    await new SqlUsage(db, ready).add('2026-11-30', {
      calls: 2,
      inputTokens: 900,
      outputTokens: 300,
    });
    expect(db.statements[0]?.statement).toContain('ON DUPLICATE KEY UPDATE');
    expect(db.statements[0]?.params).toEqual(['2026-11-30', 2, 900, 300, 2, 900, 300]);
  });

  it('writes nothing for an empty add', async () => {
    const { db, ready } = setup();
    await new SqlUsage(db, ready).add('2026-11-30', { calls: 0, inputTokens: 0, outputTokens: 0 });
    expect(db.statements).toHaveLength(0);
  });

  it('reads the day’s calls, 0 when there is no row', async () => {
    expect(
      await new SqlUsage(setup(() => [{ llm_calls: '7' }]).db, async () => {}).callsOn(
        '2026-11-30',
      ),
    ).toBe(7);
    expect(await new SqlUsage(setup().db, async () => {}).callsOn('2026-11-30')).toBe(0);
  });
});

const hex = (n: string) => n.repeat(64).slice(0, 64);

describe('SqlDeterminations.latestForKeys', () => {
  it('makes no query for no keys', async () => {
    const { db, ready } = setup();
    expect((await new SqlDeterminations(db, ready).latestForKeys([])).size).toBe(0);
    expect(db.statements).toHaveLength(0);
  });

  it('keeps the newest record per key by decided_at, then id', async () => {
    const row = (id: string, issueKey: string, decidedAt: string) => ({
      ...toRow(record({ id, issueKey, decidedAt }), hex('c')),
      reportability_flag: '1',
    });
    const { db, ready } = setup(() => [
      row('rec-1', 'CORV-1', '2026-12-01T09:00:00.000Z'),
      row('rec-3', 'CORV-1', '2026-12-01T10:00:00.000Z'),
      row('rec-2', 'CORV-1', '2026-12-01T10:00:00.000Z'),
      row('rec-4', 'CORV-2', '2026-12-01T08:00:00.000Z'),
    ]);
    const latest = await new SqlDeterminations(db, ready).latestForKeys([
      'CORV-1',
      'CORV-2',
      'CORV-3',
    ]);
    expect([...latest.keys()].sort()).toEqual(['CORV-1', 'CORV-2']);
    expect(latest.get('CORV-1')?.id).toBe('rec-3');
    expect(latest.get('CORV-2')?.id).toBe('rec-4');
    expect(db.statements[0]?.statement).toContain('issue_key IN (?, ?, ?)');
    expect(db.statements[0]?.params).toEqual(['CORV-1', 'CORV-2', 'CORV-3']);
  });
});

describe('SqlUsage scans', () => {
  it('counts a scan in scan_usage in one statement', async () => {
    const { db, ready } = setup();
    await new SqlUsage(db, ready).addScan('2026-12-01');
    expect(db.statements[0]?.statement).toContain('INSERT INTO scan_usage');
    expect(db.statements[0]?.statement).toContain('ON DUPLICATE KEY UPDATE scans = scans + 1');
    expect(db.statements[0]?.params).toEqual(['2026-12-01']);
  });
  it('reads the day’s scans, 0 when there is no row', async () => {
    expect(
      await new SqlUsage(setup(() => [{ scans: '2' }]).db, async () => {}).scansOn('2026-12-01'),
    ).toBe(2);
    expect(await new SqlUsage(setup().db, async () => {}).scansOn('2026-12-01')).toBe(0);
  });
});

const scanRow: ScanRow = {
  id: 'scan-1',
  seq: 12,
  projectKey: 'CORV',
  windowDays: 90,
  startedBy: 'acc-1',
  startedAt: '2026-12-01T09:00:00.000Z',
  finishedAt: null,
  status: 'running',
  issueIds: ['10001', '10002'],
  cursor: 0,
  total: 2,
  capped: true,
  reviewed: 0,
  evaluated: 0,
  candidates: 0,
  held: 0,
  skipped: 2,
  llmCalls: 0,
  error: null,
  updatedAt: '2026-12-01T09:00:00.000Z',
};

/** What MySQL hands back for scanRow. */
const scanRaw = {
  id: 'scan-1',
  seq: 12,
  project_key: 'CORV',
  window_days: 90,
  started_by: 'acc-1',
  started_at: '2026-12-01T09:00:00.000Z',
  finished_at: null,
  status: 'running',
  issue_ids: '["10001","10002"]',
  cursor_pos: 0,
  total: 2,
  capped: 1,
  reviewed: 0,
  evaluated: 0,
  candidates: 0,
  held: 0,
  skipped: 2,
  llm_calls: 0,
  error: null,
  updated_at: '2026-12-01T09:00:00.000Z',
};

const withoutSeq = (row: ScanRow): Omit<ScanRow, 'seq'> => {
  const { seq: _seq, ...rest } = row;
  return rest;
};

describe('SqlScans', () => {
  it('numbers a new scan one past the highest seq and stores issue ids as JSON', async () => {
    const { db, ready } = setup((statement) =>
      statement.includes('MAX(seq)') ? [{ next: 12 }] : [],
    );
    const created = await new SqlScans(db, ready).create(withoutSeq(scanRow));
    expect(created).toEqual(scanRow);
    expect(db.statements[0]?.statement).toContain('COALESCE(MAX(seq), 0) + 1');
    const insert = db.statements[1];
    expect(insert?.statement).toMatch(/^INSERT INTO scan \(/);
    expect(insert?.params).toContain('["10001","10002"]');
    expect(insert?.params).toContain(12);
    expect(insert?.params).toContain(1);
  });

  it('retries once with a fresh seq when two scans start at once', async () => {
    let next = 12;
    const { db, ready } = setup((statement) =>
      statement.includes('MAX(seq)') ? [{ next: next++ }] : [],
    );
    db.failRuns = [new Error("Duplicate entry '12' for key 'uq_scan_seq'")];
    const created = await new SqlScans(db, ready).create(withoutSeq(scanRow));
    expect(created.seq).toBe(13);
    expect(db.statements.filter((s) => s.statement.startsWith('INSERT'))).toHaveLength(2);
  });

  it('gives up after the second duplicate, and does not retry another error', async () => {
    const dup = () => new Error('Duplicate entry for key uq_scan_seq');
    const twice = setup(() => [{ next: 1 }]);
    twice.db.failRuns = [dup(), dup()];
    await expect(new SqlScans(twice.db, twice.ready).create(withoutSeq(scanRow))).rejects.toThrow(
      'Duplicate',
    );
    const other = setup(() => [{ next: 1 }]);
    other.db.failRuns = [new Error('connection lost')];
    await expect(new SqlScans(other.db, other.ready).create(withoutSeq(scanRow))).rejects.toThrow(
      'connection',
    );
    expect(other.db.statements.filter((s) => s.statement.startsWith('INSERT'))).toHaveLength(1);
  });

  it('reads a row back with its JSON column and flags as values', async () => {
    const { db, ready } = setup(() => [scanRaw]);
    const store = new SqlScans(db, ready);
    expect(await store.get('scan-1')).toEqual(scanRow);
    expect(await store.latest('CORV')).toEqual(scanRow);
    expect(db.statements[1]?.statement).toContain('ORDER BY started_at DESC, seq DESC LIMIT 1');
  });

  it('reads null for a missing scan and for an unreadable issue_ids column', async () => {
    expect(await new SqlScans(setup().db, async () => {}).get('nope')).toBeNull();
    const broken = setup(() => [{ ...scanRaw, issue_ids: '{oops', capped: '0' }]);
    const row = await new SqlScans(broken.db, broken.ready).get('scan-1');
    expect(row?.issueIds).toBeNull();
    expect(row?.capped).toBe(false);
  });

  it('updates only the fields in the patch', async () => {
    const { db, ready } = setup();
    await new SqlScans(db, ready).update('scan-1', {
      status: 'done',
      cursor: 2,
      issueIds: null,
      capped: false,
      finishedAt: '2026-12-01T09:01:00.000Z',
    });
    expect(db.statements[0]?.statement).toBe(
      'UPDATE scan SET status = ?, cursor_pos = ?, issue_ids = ?, capped = ?, finished_at = ? WHERE id = ?',
    );
    expect(db.statements[0]?.params).toEqual([
      'done',
      2,
      null,
      0,
      '2026-12-01T09:01:00.000Z',
      'scan-1',
    ]);
  });

  it('writes nothing for an empty patch', async () => {
    const { db, ready } = setup();
    await new SqlScans(db, ready).update('scan-1', {});
    expect(db.statements).toHaveLength(0);
  });
});

const findingRow: FindingRow = {
  scanId: 'scan-1',
  issueKey: 'CORV-7',
  position: 3,
  score: 82,
  verdict: 'likely',
  harmSignal: true,
  held: true,
  evidence: [{ quote: 'the cartridge leaked', source: 'comment:10001', author: 'acc-9' }],
  categories: ['reliability'],
  lots: ['LOT-4471'],
  mode: 'hybrid',
  resolvedAt: '2026-11-18T09:00:00.000Z',
  closedBy: 'acc-2',
  status: 'open',
  actor: null,
  reason: null,
  updatedAt: '2026-12-01T09:00:00.000Z',
  contentHash: 'c'.repeat(64),
  carriedFrom: 11,
};

/** What MySQL hands back for findingRow. */
const findingRaw = {
  scan_id: 'scan-1',
  issue_key: 'CORV-7',
  position: 3,
  score: 82,
  verdict: 'likely',
  harm_signal: '1',
  held: '1',
  evidence: JSON.stringify(findingRow.evidence),
  categories: '["reliability"]',
  lots: '["LOT-4471"]',
  mode: 'hybrid',
  resolved_at: '2026-11-18T09:00:00.000Z',
  closed_by: 'acc-2',
  status: 'open',
  actor: null,
  reason: null,
  updated_at: '2026-12-01T09:00:00.000Z',
  content_hash: 'c'.repeat(64),
  carried_from: 11,
};

describe('SqlFindings', () => {
  it('inserts with INSERT IGNORE and the JSON columns as text', async () => {
    const { db, ready } = setup();
    await new SqlFindings(db, ready).insert(findingRow);
    expect(db.statements[0]?.statement).toMatch(/^INSERT IGNORE INTO finding \(/);
    expect(db.statements[0]?.params).toContain(JSON.stringify(findingRow.evidence));
    expect(db.statements[0]?.params).toContain(JSON.stringify(findingRow.categories));
    expect(db.statements[0]?.params).toContain(JSON.stringify(findingRow.lots));
    expect(db.statements[0]?.params).toContain(1);
  });

  it('lists a scan’s findings in position order and reads the JSON back', async () => {
    const { db, ready } = setup(() => [findingRaw]);
    expect(await new SqlFindings(db, ready).list('scan-1')).toEqual([findingRow]);
    expect(db.statements[0]?.statement).toContain('ORDER BY position, issue_key');
    expect(db.statements[0]?.params).toEqual(['scan-1']);
  });

  it('sets the status, actor, reason and time of one finding', async () => {
    const { db, ready } = setup();
    const moved = await new SqlFindings(db, ready).setStatus('scan-1', 'CORV-7', {
      status: 'dismissed',
      actor: 'acc-1',
      reason: 'a how-to question',
      at: '2026-12-01T10:00:00.000Z',
    });
    expect(moved).toBe(true);
    expect(db.statements[0]?.statement).toBe(
      "UPDATE finding SET status = ?, actor = ?, reason = ?, updated_at = ? WHERE scan_id = ? AND issue_key = ? AND status = 'open'",
    );
    expect(db.statements[0]?.params).toEqual([
      'dismissed',
      'acc-1',
      'a how-to question',
      '2026-12-01T10:00:00.000Z',
      'scan-1',
      'CORV-7',
    ]);
  });
});

describe('SqlFindings.setStatus', () => {
  it('reports false when the finding was no longer open', async () => {
    const { db, ready } = setup();
    db.changed = 0;
    const moved = await new SqlFindings(db, ready).setStatus('scan-1', 'CORV-7', {
      status: 'reopened',
      actor: 'acc-1',
      reason: null,
      at: '2026-12-01T10:00:00.000Z',
    });
    expect(moved).toBe(false);
  });
});

const lotRow = (issueKey: string, lot: string): LotIndexRow => ({
  issueKey,
  lot,
  udiDi: '00850000000012',
  categories: ['reliability'],
  receivedAt: '2026-11-18',
  outcome: 'COMPLAINT',
});

describe('SqlLotIndex', () => {
  it('deletes the issue’s rows before it inserts the new ones', async () => {
    const { db, ready } = setup();
    await new SqlLotIndex(db, ready).replace('CORV-7', [
      lotRow('CORV-7', 'A1'),
      lotRow('CORV-7', 'B2'),
    ]);
    expect(db.statements.map((s) => s.statement.split(' ')[0])).toEqual([
      'DELETE',
      'INSERT',
      'INSERT',
    ]);
    expect(db.statements[0]?.params).toEqual(['CORV-7']);
    // A retried write, or a lot twice in one record, cannot fail on the (issue_key, lot) key.
    expect(db.statements[1]?.statement).toMatch(/^INSERT IGNORE INTO complaint_index/);
    expect(db.statements[1]?.params).toEqual([
      'CORV-7',
      'A1',
      '00850000000012',
      '["reliability"]',
      '2026-11-18',
      'COMPLAINT',
    ]);
  });

  it('only deletes when the issue has no lots any more', async () => {
    const { db, ready } = setup();
    await new SqlLotIndex(db, ready).replace('CORV-7', []);
    expect(db.statements.map((s) => s.statement.split(' ')[0])).toEqual(['DELETE']);
  });

  it('reads complaints since a day, optionally for some lots', async () => {
    const stored = {
      issue_key: 'CORV-7',
      lot: 'A1',
      udi_di: null,
      categories: '["reliability"]',
      received_at: '2026-11-18',
      outcome: 'COMPLAINT',
    };
    const { db, ready } = setup(() => [stored]);
    const index = new SqlLotIndex(db, ready);
    expect(await index.complaintsSince('2026-09-01')).toEqual([
      { ...lotRow('CORV-7', 'A1'), udiDi: null },
    ]);
    expect(db.statements[0]?.statement).toContain("outcome = 'COMPLAINT' AND received_at >= ?");
    expect(db.statements[0]?.params).toEqual(['2026-09-01']);
    await index.complaintsSince('2026-09-01', ['A1', 'B2']);
    expect(db.statements[1]?.statement).toContain('lot IN (?, ?)');
    expect(db.statements[1]?.params).toEqual(['2026-09-01', 'A1', 'B2']);
  });

  it('makes no query when asked for an empty list of lots', async () => {
    const { db, ready } = setup();
    expect(await new SqlLotIndex(db, ready).complaintsSince('2026-09-01', [])).toEqual([]);
    expect(db.statements).toHaveLength(0);
  });
});

describe('SqlDeviceRegistry', () => {
  it('returns empty lists without a query for an empty request', async () => {
    const { db, ready } = setup();
    expect(await new SqlDeviceRegistry(db, ready).lookup({ lots: [], udiDis: [] })).toEqual({
      products: [],
      lots: [],
    });
    expect(db.statements).toHaveLength(0);
  });

  it('joins lots to their product and lists the products of the lots and of the UDI-DIs asked', async () => {
    const { db, ready } = setup((statement) =>
      statement.includes('FROM device_lot')
        ? [{ lot: 'A1', udi_di: '0085-1', product_name: 'Corvane Pen', expiry: '2027-06-30' }]
        : [
            { udi_di: '0085-1', name: 'Corvane Pen', model: 'CP-1' },
            { udi_di: '0085-2', name: 'Corvane Pump', model: 'CP-2' },
          ],
    );
    const info = await new SqlDeviceRegistry(db, ready).lookup({
      lots: ['A1'],
      udiDis: ['0085-2'],
    });
    expect(info.lots).toEqual([
      { lot: 'A1', udiDi: '0085-1', productName: 'Corvane Pen', expiry: '2027-06-30' },
    ]);
    expect(info.products.map((p) => p.udiDi)).toEqual(['0085-1', '0085-2']);
    expect(db.statements[0]?.statement).toContain('LEFT JOIN device_product');
    expect(db.statements[0]?.params).toEqual(['A1']);
    expect(db.statements[1]?.params).toEqual(['0085-2', '0085-1']);
  });
});

describe('Remove demo data: deleteProject', () => {
  it('binds the project key as a LIKE parameter, never in the statement', async () => {
    const { db, ready } = setup();
    db.changed = 7;
    expect(await new SqlDeterminations(db, ready).deleteProject('CORV')).toBe(7);
    await new SqlFindings(db, ready).deleteProject('CORV');
    await new SqlLotIndex(db, ready).deleteProject('CORV');
    await new SqlScans(db, ready).deleteProject('CORV');
    expect(db.statements.map((s) => s.statement)).toEqual([
      'DELETE FROM determination WHERE issue_key LIKE ?',
      'DELETE FROM finding WHERE issue_key LIKE ?',
      'DELETE FROM complaint_index WHERE issue_key LIKE ?',
      'DELETE FROM scan WHERE project_key = ?',
    ]);
    expect(db.statements.map((s) => s.params)).toEqual([
      ['CORV-%'],
      ['CORV-%'],
      ['CORV-%'],
      ['CORV'],
    ]);
  });

  it('escapes the underscore wildcard of a key', async () => {
    const { db, ready } = setup();
    await new SqlLotIndex(db, ready).deleteProject('NR_T');
    expect(db.statements[0]?.params).toEqual(['NR\\_T-%']);
  });

  it('refuses a key that is not a project key, before any statement', async () => {
    const { db, ready } = setup();
    const bad = "CORV' OR '1'='1";
    await expect(new SqlDeterminations(db, ready).deleteProject(bad)).rejects.toThrow(
      'Invalid project key',
    );
    await expect(new SqlFindings(db, ready).deleteProject('corv')).rejects.toThrow();
    await expect(new SqlLotIndex(db, ready).deleteProject('%')).rejects.toThrow();
    await expect(new SqlScans(db, ready).deleteProject(bad)).rejects.toThrow();
    expect(db.statements).toHaveLength(0);
  });
});

describe('SqlDeviceRegistry install and clear', () => {
  const devices = {
    products: [
      { udiDi: '00850000000012', name: 'Pump', model: 'P1', fdaCode: 'QFG', markets: 'US' },
    ],
    lots: [
      {
        lot: '2406A',
        udiDi: '00850000000012',
        manufactured: '2026-06-01',
        expiry: '2028-06-01',
        quantity: 500,
      },
    ],
  };

  it('upserts every product and lot, so a second run changes nothing', async () => {
    const { db, ready } = setup();
    await new SqlDeviceRegistry(db, ready).install(devices);
    expect(db.statements).toHaveLength(2);
    expect(db.statements[0]?.statement).toMatch(
      /^INSERT INTO device_product .* ON DUPLICATE KEY UPDATE/,
    );
    expect(db.statements[0]?.params).toEqual(['00850000000012', 'Pump', 'P1', 'QFG', 'US']);
    expect(db.statements[1]?.params).toEqual([
      '2406A',
      '00850000000012',
      '2026-06-01',
      '2028-06-01',
      500,
    ]);
  });

  it('clear deletes exactly the demo lots and products', async () => {
    const { db, ready } = setup();
    await new SqlDeviceRegistry(db, ready).clear(devices);
    expect(db.statements.map((s) => [s.statement, s.params])).toEqual([
      ['DELETE FROM device_lot WHERE lot IN (?)', ['2406A']],
      ['DELETE FROM device_product WHERE udi_di IN (?)', ['00850000000012']],
    ]);
  });
});

describe('Plan 5 migrations (R22)', () => {
  it('add each column with one nullable ALTER TABLE, after the Plan 4 tables', () => {
    expect(MIGRATIONS.slice(9, 12)).toEqual([
      [
        'v010_add_finding_content_hash',
        'ALTER TABLE finding ADD COLUMN content_hash CHAR(64) NULL',
      ],
      ['v011_add_finding_carried_from', 'ALTER TABLE finding ADD COLUMN carried_from INT NULL'],
      ['v012_add_scan_skipped', 'ALTER TABLE scan ADD COLUMN skipped INT NULL'],
    ]);
  });
});

describe('Plan 5 columns', () => {
  it('writes the content hash and the carried round with a finding', async () => {
    const { db, ready } = setup();
    await new SqlFindings(db, ready).insert(findingRow);
    expect(db.statements[0]?.statement).toContain('content_hash, carried_from)');
    expect(db.statements[0]?.params.slice(-2)).toEqual(['c'.repeat(64), 11]);
  });

  it('reads a Plan 4 finding with no hash and a Plan 4 scan with no skipped count', async () => {
    const { db, ready } = setup((statement) =>
      statement.includes('FROM scan')
        ? [{ ...scanRaw, skipped: null }]
        : [{ ...findingRaw, content_hash: null, carried_from: null }],
    );
    expect((await new SqlScans(db, ready).get('scan-1'))?.skipped).toBe(0);
    const [row] = await new SqlFindings(db, ready).list('scan-1');
    expect(row).toMatchObject({ contentHash: null, carriedFrom: null });
  });

  it('saves skipped with the other counters', async () => {
    const { db, ready } = setup();
    await new SqlScans(db, ready).update('scan-1', { cursor: 50, reviewed: 48, skipped: 2 });
    expect(db.statements[0]?.statement).toBe(
      'UPDATE scan SET cursor_pos = ?, reviewed = ?, skipped = ? WHERE id = ?',
    );
    expect(db.statements[0]?.params).toEqual([50, 48, 2, 'scan-1']);
  });
});

describe('SqlFindings.forIssue', () => {
  it('reads every round’s finding of one request with its round number, newest first', async () => {
    const { db, ready } = setup(() => [
      { ...findingRaw, scan_id: 'scan-2', scan_seq: 2, status: 'dismissed' },
      { ...findingRaw, scan_id: 'scan-1', scan_seq: 1, status: 'open' },
    ]);
    const rows = await new SqlFindings(db, ready).forIssue('CORV-7');
    expect(rows.map((r) => [r.seq, r.row.scanId, r.row.status])).toEqual([
      [2, 'scan-2', 'dismissed'],
      [1, 'scan-1', 'open'],
    ]);
    expect(db.statements[0]?.statement).toBe(
      'SELECT f.*, s.seq AS scan_seq FROM finding f JOIN scan s ON s.id = f.scan_id WHERE f.issue_key = ? ORDER BY s.seq DESC',
    );
    expect(db.statements[0]?.params).toEqual(['CORV-7']);
  });
});

describe('SqlDeterminations history and project reads', () => {
  const row = (id: string, issueKey: string, decidedAt: string) => ({
    ...toRow(record({ id, issueKey, decidedAt }), hex('c')),
    reportability_flag: '1',
  });

  it('reads an issue’s records oldest first', async () => {
    const { db, ready } = setup(() => [
      row('rec-1', 'CORV-1', '2026-12-01T09:00:00.000Z'),
      row('rec-2', 'CORV-1', '2026-12-01T10:00:00.000Z'),
    ]);
    const history = await new SqlDeterminations(db, ready).historyFor('CORV-1');
    expect(history.map((r) => r.id)).toEqual(['rec-1', 'rec-2']);
    expect(db.statements[0]?.statement).toBe(
      'SELECT * FROM determination WHERE issue_key = ? ORDER BY decided_at, id',
    );
  });

  it('reads the flagged complaints of one project by their newest record, binding the key as a LIKE value (fix round 1, I2)', async () => {
    const { db, ready } = setup(() => [
      row('rec-3', 'MY_P-1', '2026-12-01T10:00:00.000Z'),
      row('rec-2', 'MY_P-2', '2026-12-01T08:00:00.000Z'),
    ]);
    const read = await new SqlDeterminations(db, ready).flaggedComplaints('MY_P', [
      'FDA',
      'EU_MDR',
    ]);
    expect(read.records.map((r) => r.id)).toEqual(['rec-3', 'rec-2']);
    expect(read.truncated).toBe(false);
    // Fix round 2, N2: complaints decided for every tracked regime on their newest determination
    // do not count toward the cap, and the oldest day 0 (the most urgent) comes first.
    expect(db.statements[0]?.statement).toBe(
      "SELECT id, issue_key, outcome, allegation_quote, categories, ae_death, ae_serious_injury, ae_malfunction, day_zero, day_zero_source, rationale, reportability_flag, path, triage_mode, decided_by, decided_at, supersedes_id, hash FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY issue_key ORDER BY decided_at DESC, id DESC) AS rn FROM determination WHERE issue_key LIKE ?) newest WHERE rn = 1 AND outcome = 'COMPLAINT' AND reportability_flag = 1 AND NOT (EXISTS (SELECT 1 FROM reportability_decision decided WHERE decided.issue_key = newest.issue_key AND decided.determination_id = newest.id AND decided.regime = ?) AND EXISTS (SELECT 1 FROM reportability_decision decided WHERE decided.issue_key = newest.issue_key AND decided.determination_id = newest.id AND decided.regime = ?)) ORDER BY day_zero, issue_key LIMIT 5001",
    );
    expect(db.statements[0]?.params).toEqual(['MY\\_P-%', 'FDA', 'EU_MDR']);
  });

  it('leaves out complaints decided for the one tracked regime', async () => {
    const { db, ready } = setup(() => []);
    await new SqlDeterminations(db, ready).flaggedComplaints('MY_P', ['EU_MDR']);
    expect(db.statements[0]?.statement).toBe(
      "SELECT id, issue_key, outcome, allegation_quote, categories, ae_death, ae_serious_injury, ae_malfunction, day_zero, day_zero_source, rationale, reportability_flag, path, triage_mode, decided_by, decided_at, supersedes_id, hash FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY issue_key ORDER BY decided_at DESC, id DESC) AS rn FROM determination WHERE issue_key LIKE ?) newest WHERE rn = 1 AND outcome = 'COMPLAINT' AND reportability_flag = 1 AND NOT (EXISTS (SELECT 1 FROM reportability_decision decided WHERE decided.issue_key = newest.issue_key AND decided.determination_id = newest.id AND decided.regime = ?)) ORDER BY day_zero, issue_key LIMIT 5001",
    );
    expect(db.statements[0]?.params).toEqual(['MY\\_P-%', 'EU_MDR']);
  });

  it('says when more flagged complaints exist than it read', async () => {
    const rows = Array.from({ length: 5001 }, (_, i) =>
      row(`rec-${i}`, `MY_P-${i}`, '2026-12-01T10:00:00.000Z'),
    );
    const { db, ready } = setup(() => rows);
    const read = await new SqlDeterminations(db, ready).flaggedComplaints('MY_P', ['FDA']);
    expect(read.records).toHaveLength(5000);
    expect(read.truncated).toBe(true);
  });

  it('refuses a key that is not a project key, before any statement', async () => {
    const { db, ready } = setup();
    await expect(
      new SqlDeterminations(db, ready).flaggedComplaints("X' OR 1=1", ['FDA']),
    ).rejects.toThrow('Invalid project key.');
    expect(db.statements).toHaveLength(0);
  });
});

describe('Plan 6 migrations and SqlHealth', () => {
  it('Plan 6 adds two tables, append only', () => {
    expect(MIGRATIONS.slice(12, 14).map(([name]) => name)).toEqual([
      'v013_create_health_count',
      'v014_create_app_error',
    ]);
    for (const [index, table] of ['health_count', 'app_error'].entries()) {
      const ddl = MIGRATIONS[12 + index]?.[1] ?? '';
      expect(ddl.startsWith(`CREATE TABLE IF NOT EXISTS ${table} (`)).toBe(true);
      expect(ddl).not.toContain(';');
    }
  });

  it('upserts all the increments in one multi-row statement', async () => {
    const { db, ready } = setup();
    await new SqlHealth(db, ready).count('2026-12-03', {
      'triage.live': 1,
      'triage.live.cached': 3,
    });
    expect(db.statements.map((s) => [s.statement, s.params])).toEqual([
      [
        'INSERT INTO health_count (usage_day, metric, n) VALUES (?, ?, ?), (?, ?, ?) ON DUPLICATE KEY UPDATE n = n + VALUES(n)',
        ['2026-12-03', 'triage.live', 1, '2026-12-03', 'triage.live.cached', 3],
      ],
    ]);
  });

  it('writes nothing for an empty list', async () => {
    const { db, ready } = setup();
    await new SqlHealth(db, ready).count('2026-12-03', {});
    expect(db.statements).toEqual([]);
  });

  it('reads counts and errors back as plain rows, and bounds the limit', async () => {
    const { db, ready } = setup((statement) =>
      statement.includes('health_count')
        ? [{ usage_day: '2026-12-03', metric: 'triage.live', n: '2' }]
        : [{ at: 'a', source: 's', kind: 'k' }],
    );
    const health = new SqlHealth(db, ready);
    expect(await health.countsSince('2026-12-01')).toEqual([
      { day: '2026-12-03', metric: 'triage.live', n: 2 },
    ]);
    expect(await health.recentErrors(1000)).toEqual([{ at: 'a', source: 's', kind: 'k' }]);
    expect(db.statements[1]?.statement).toContain('LIMIT 100');
    await health.recentErrors(Number.NaN);
    expect(db.statements[2]?.statement).toContain('LIMIT 20');
  });

  it('cuts source and kind to 64 characters, and prunes by time', async () => {
    const { db, ready } = setup();
    const health = new SqlHealth(db, ready);
    await health.recordError({ id: 'e1', at: 't', source: 's'.repeat(80), kind: 'k'.repeat(80) });
    expect(db.statements[0]?.params).toEqual(['e1', 't', 's'.repeat(64), 'k'.repeat(64)]);
    expect(await health.pruneErrors('2026-11-03T00:00:00.000Z')).toBe(1);
    expect(db.statements[1]).toEqual({
      statement: 'DELETE FROM app_error WHERE at < ?',
      params: ['2026-11-03T00:00:00.000Z'],
    });
  });
});

describe('reporting clocks migration and SqlReportability (spec 2026-12-11)', () => {
  const decision = {
    id: 'rd-1',
    issueKey: 'CORV-7',
    determinationId: 'rec-1',
    regime: 'FDA' as const,
    outcome: 'REPORTED' as const,
    reportedOn: '2026-12-01',
    reference: 'MDR 3001234567-2026-00042',
    rationale: null,
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-12-01T09:00:00.000Z',
  };

  it('adds one table with every column of the spec, after the Plan 6 tables', () => {
    expect(MIGRATIONS.slice(14, 15)).toHaveLength(1);
    const [name, ddl] = MIGRATIONS[14] ?? ['', ''];
    expect(name).toBe('v015_create_reportability_decision');
    expect(ddl.startsWith('CREATE TABLE IF NOT EXISTS reportability_decision (')).toBe(true);
    expect(ddl).not.toContain(';');
    for (const column of [
      'id VARCHAR(64) NOT NULL PRIMARY KEY',
      'issue_key VARCHAR(32) NOT NULL',
      'determination_id VARCHAR(64) NOT NULL',
      'regime VARCHAR(8) NOT NULL',
      'outcome VARCHAR(16) NOT NULL',
      'reported_on VARCHAR(10) NULL',
      'reference VARCHAR(100) NULL',
      'rationale TEXT NULL',
      'decided_by VARCHAR(128) NOT NULL',
      'decided_at VARCHAR(32) NOT NULL',
      'KEY idx_reportability_issue (issue_key, decided_at)',
    ]) {
      expect(ddl).toContain(column);
    }
  });

  it('only ever inserts: append only, every value bound', async () => {
    const { db, ready, readyCalls } = setup();
    await new SqlReportability(db, ready).insert(decision);
    expect(readyCalls()).toBe(1);
    expect(db.statements).toEqual([
      {
        statement:
          'INSERT INTO reportability_decision (id, issue_key, determination_id, regime, outcome, reported_on, reference, rationale, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        params: [
          'rd-1',
          'CORV-7',
          'rec-1',
          'FDA',
          'REPORTED',
          '2026-12-01',
          'MDR 3001234567-2026-00042',
          null,
          'acc-reviewer',
          '2026-12-01T09:00:00.000Z',
        ],
      },
    ]);
    const store = new SqlReportability(db, ready) as unknown as Record<string, unknown>;
    expect(store.update).toBeUndefined();
    expect(store.delete).toBeUndefined();
  });

  it('reads one issue oldest first, and many issues in bound IN lists of 100, with no cap', async () => {
    const row = {
      id: 'rd-1',
      issue_key: 'CORV-7',
      determination_id: 'rec-1',
      regime: 'FDA',
      outcome: 'REPORTED',
      reported_on: '2026-12-01',
      reference: 'MDR 3001234567-2026-00042',
      rationale: null,
      decided_by: 'acc-reviewer',
      decided_at: '2026-12-01T09:00:00.000Z',
    };
    const { db, ready } = setup(() => [row]);
    const store = new SqlReportability(db, ready);
    expect(await store.forIssue('CORV-7')).toEqual([decision]);
    expect(db.statements).toEqual([
      {
        statement:
          'SELECT * FROM reportability_decision WHERE issue_key = ? ORDER BY decided_at, id',
        params: ['CORV-7'],
      },
    ]);
    db.statements.length = 0;
    const keys = Array.from({ length: 205 }, (_, i) => `CORV-${i + 1}`);
    expect(await store.forIssues([...keys, 'CORV-1'])).toEqual([decision, decision, decision]);
    expect(db.statements.map((s) => s.params.length)).toEqual([100, 100, 5]);
    expect(db.statements[2]).toEqual({
      statement:
        'SELECT * FROM reportability_decision WHERE issue_key IN (?, ?, ?, ?, ?) ORDER BY decided_at, id',
      params: ['CORV-201', 'CORV-202', 'CORV-203', 'CORV-204', 'CORV-205'],
    });
    db.statements.length = 0;
    expect(await store.forIssues([])).toEqual([]);
    expect(db.statements).toHaveLength(0);
  });

  it('deletes a demo project by a bound LIKE, and refuses a bad key before any statement', async () => {
    const { db, ready } = setup();
    db.changed = 2;
    const store = new SqlReportability(db, ready);
    expect(await store.deleteProject('CORV')).toBe(2);
    expect(db.statements).toEqual([
      {
        statement: 'DELETE FROM reportability_decision WHERE issue_key LIKE ?',
        params: ['CORV-%'],
      },
    ]);
    await expect(store.deleteProject("CORV' OR '1'='1")).rejects.toThrow('Invalid project key');
    expect(db.statements).toHaveLength(1);
  });
});
