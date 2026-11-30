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
