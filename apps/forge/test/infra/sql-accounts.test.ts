import { describe, expect, it } from 'vitest';
import { ERASED_ACCOUNT } from '../../src/domain/personal-data';
import {
  ACCOUNT_COLUMNS,
  MIGRATIONS,
  SqlAccounts,
  type SqlRunner,
  type SqlValue,
} from '../../src/infra/sql';

type Row = Record<string, unknown>;

/**
 * A tiny in-memory database that understands only the two statement shapes SqlAccounts sends, so
 * a test sees the rows themselves change, and any other statement fails the test.
 */
class TableSql implements SqlRunner {
  readonly statements: string[] = [];
  constructor(readonly tables: Record<string, Row[]>) {}

  async rows(statement: string, params: SqlValue[] = []) {
    this.statements.push(statement);
    if (
      statement ===
      'SELECT issue_key, id FROM determination WHERE decided_by = ? ORDER BY issue_key, id'
    ) {
      return (this.tables.determination ?? [])
        .filter((row) => row.decided_by === params[0])
        .map((row) => ({ issue_key: row.issue_key, id: row.id }))
        .sort((a, b) => (`${a.issue_key}|${a.id}` < `${b.issue_key}|${b.id}` ? -1 : 1));
    }
    const read =
      /^SELECT (\w+) AS account_id, MAX\((\w+)\) AS updated_at FROM (\w+) WHERE \1 IS NOT NULL GROUP BY \1$/.exec(
        statement,
      );
    if (!read) throw new Error(`unexpected read: ${statement}`);
    const [, column = '', at = '', table = ''] = read;
    const newest = new Map<string, string>();
    for (const row of this.tables[table] ?? []) {
      const id = row[column];
      if (id === null || id === undefined) continue;
      const time = String(row[at]);
      const seen = newest.get(String(id));
      if (seen === undefined || time > seen) newest.set(String(id), time);
    }
    return [...newest].map(([account_id, updated_at]) => ({ account_id, updated_at }));
  }

  async run(statement: string, params: SqlValue[] = []) {
    this.statements.push(statement);
    const write = /^UPDATE (\w+) SET (\w+) = \? WHERE \2 = \?( AND issue_key = \?)?$/.exec(
      statement,
    );
    if (!write) throw new Error(`unexpected write: ${statement}`);
    const [, table = '', column = '', oneIssue] = write;
    const [value, match, issueKey] = params;
    let changed = 0;
    for (const row of this.tables[table] ?? []) {
      if (row[column] === match && (!oneIssue || row.issue_key === issueKey)) {
        row[column] = value;
        changed += 1;
      }
    }
    return changed;
  }
}

function tables(): Record<string, Row[]> {
  return {
    determination: [
      { id: 'd1', issue_key: 'NRT-1', decided_by: 'acc-a', decided_at: '2026-11-01T00:00:00.000Z' },
      { id: 'd2', issue_key: 'NRT-2', decided_by: 'acc-a', decided_at: '2026-11-20T00:00:00.000Z' },
      { id: 'd3', issue_key: 'NRT-3', decided_by: 'acc-b', decided_at: '2026-11-05T00:00:00.000Z' },
    ],
    scan: [
      { id: 's1', started_by: 'acc-b', started_at: '2026-11-25T00:00:00.000Z' },
      { id: 's2', started_by: 'acc-c', started_at: '2026-10-01T00:00:00.000Z' },
    ],
    finding: [
      {
        scan_id: 's1',
        issue_key: 'NRT-4',
        closed_by: 'acc-a',
        actor: 'acc-c',
        reason: 'Duplicate.',
        updated_at: '2026-11-26T00:00:00.000Z',
      },
      {
        scan_id: 's1',
        issue_key: 'NRT-5',
        closed_by: null,
        actor: null,
        reason: null,
        updated_at: '2026-11-25T00:00:00.000Z',
      },
      {
        scan_id: 's2',
        issue_key: 'NRT-6',
        closed_by: 'unknown',
        actor: 'acc-a',
        reason: 'Handled.',
        updated_at: '2026-10-02T00:00:00.000Z',
      },
    ],
    reportability_decision: [
      { id: 'r1', issue_key: 'NRT-1', decided_by: 'acc-d', decided_at: '2026-12-01T00:00:00.000Z' },
      { id: 'r2', issue_key: 'NRT-1', decided_by: 'acc-a', decided_at: '2026-11-02T00:00:00.000Z' },
    ],
  };
}

const noReady = async () => {};

describe('ACCOUNT_COLUMNS', () => {
  it('lists every account ID column of the migrations, with a time column of the same table', () => {
    const created = new Map<string, string>();
    for (const [, statement] of MIGRATIONS) {
      const table = /CREATE TABLE IF NOT EXISTS (\w+)/.exec(statement)?.[1];
      if (table) created.set(table, statement);
    }
    // Account IDs are VARCHAR(128) columns, and no other column has that type.
    const accountColumns = [...created].flatMap(([table, statement]) =>
      [...statement.matchAll(/^\s*(\w+) VARCHAR\(128\)/gm)].map((m) => `${table}.${m[1]}`),
    );
    const added = MIGRATIONS.filter(([, s]) => /VARCHAR\(128\)/.test(s) && s.startsWith('ALTER'));
    expect(added).toEqual([]);
    expect(ACCOUNT_COLUMNS.map((c) => `${c.table}.${c.column}`).sort()).toEqual(
      accountColumns.sort(),
    );
    expect(accountColumns.sort()).toEqual([
      'determination.decided_by',
      'finding.actor',
      'finding.closed_by',
      'reportability_decision.decided_by',
      'scan.started_by',
    ]);
    for (const c of ACCOUNT_COLUMNS) {
      expect(created.get(c.table), `${c.table}.${c.writtenAt}`).toMatch(
        new RegExp(`^\\s*${c.writtenAt} VARCHAR\\(32\\)`, 'm'),
      );
    }
  });
});

describe('SqlAccounts.accounts', () => {
  it('reads every account column with the newest time per account and per source', async () => {
    const db = new TableSql(tables());
    let readyCalls = 0;
    const store = new SqlAccounts(db, async () => {
      readyCalls += 1;
    });
    const found = await store.accounts();
    expect(readyCalls).toBe(1);
    expect(db.statements).toHaveLength(ACCOUNT_COLUMNS.length);
    expect(found).toEqual(
      expect.arrayContaining([
        { accountId: 'acc-a', updatedAt: '2026-11-20T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-11-05T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-11-25T00:00:00.000Z' },
        { accountId: 'acc-c', updatedAt: '2026-10-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-11-26T00:00:00.000Z' },
        { accountId: 'acc-c', updatedAt: '2026-11-26T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-10-02T00:00:00.000Z' },
        { accountId: 'acc-d', updatedAt: '2026-12-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-11-02T00:00:00.000Z' },
      ]),
    );
  });
});

describe('account column indexes (fix round M3)', () => {
  it('every index migration can run again: a run that built the index but did not record it must not fail forever', () => {
    // @forge/sql runs a migration's DDL, then records it; a call that times out in between leaves
    // the index built and the migration unrecorded. Seen live on development 4.0.0 (11 Dec 2026).
    for (const [, s] of MIGRATIONS) {
      if (/^CREATE (UNIQUE )?INDEX/.test(s))
        expect(s).toMatch(/^CREATE (UNIQUE )?INDEX IF NOT EXISTS /);
    }
  });

  it('index every account column, once, in an appended migration', () => {
    const indexed = MIGRATIONS.flatMap(([, s]) => {
      const m = /^CREATE INDEX IF NOT EXISTS (\w+) ON (\w+) \((\w+)\)$/.exec(s);
      return m ? [`${m[2]}.${m[3]}`] : [];
    });
    expect(indexed.sort()).toEqual(ACCOUNT_COLUMNS.map((c) => `${c.table}.${c.column}`).sort());
    // No account column had an index before.
    for (const c of ACCOUNT_COLUMNS) {
      const created = MIGRATIONS.find(([, s]) =>
        s.includes(`CREATE TABLE IF NOT EXISTS ${c.table}`),
      );
      expect(created?.[1]).not.toMatch(new RegExp(`KEY \\w+ \\(${c.column}`));
    }
  });
});

describe('SqlAccounts.determinationRows', () => {
  it('lists the determination rows that still name the account, by request', async () => {
    const data = tables();
    data.determination?.push({
      id: 'd4',
      issue_key: 'NRT-1',
      decided_by: 'acc-a',
      decided_at: '2026-11-21T00:00:00.000Z',
    });
    const db = new TableSql(data);
    const store = new SqlAccounts(db, noReady);
    expect(await store.determinationRows('acc-a')).toEqual([
      { issueKey: 'NRT-1', id: 'd1' },
      { issueKey: 'NRT-1', id: 'd4' },
      { issueKey: 'NRT-2', id: 'd2' },
    ]);
    expect(await store.determinationRows('acc-c')).toEqual([]);
    expect(await store.determinationRows(ERASED_ACCOUNT)).toEqual([]);
    expect(await store.determinationRows('unknown')).toEqual([]);
  });
});

describe('SqlAccounts.eraseDetermination', () => {
  it('erases only that request’s determination rows for that account', async () => {
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);
    expect(await store.eraseDetermination('acc-a', 'NRT-1')).toBe(1);
    expect(db.tables.determination?.map((r) => r.decided_by)).toEqual([
      ERASED_ACCOUNT,
      'acc-a',
      'acc-b',
    ]);
    // The other columns wait for the account's final erase.
    expect(db.tables.finding?.[0]?.closed_by).toBe('acc-a');
    expect(await store.eraseDetermination('acc-a', 'NRT-1')).toBe(0);
    expect(await store.determinationRows('acc-a')).toEqual([{ issueKey: 'NRT-2', id: 'd2' }]);
    expect(await store.eraseDetermination('unknown', 'NRT-1')).toBe(0);
  });
});

describe('SqlAccounts.eraseOthers', () => {
  it('replaces the account with the marker in every account column but the determinations (N4)', async () => {
    const before = tables();
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);

    const changed = await store.eraseOthers('acc-a');

    // The closer of NRT-4, the dismisser of NRT-6, r2; d1 and d2 wait for their properties.
    expect(changed).toBe(3);
    const expected = structuredClone(before);
    for (const c of ACCOUNT_COLUMNS) {
      if (c.table === 'determination') continue;
      for (const row of expected[c.table] ?? []) {
        if (row[c.column] === 'acc-a') row[c.column] = ERASED_ACCOUNT;
      }
    }
    expect(db.tables).toEqual(expected);
    expect(JSON.stringify(db.tables.determination)).toContain('acc-a');
    await store.eraseDetermination('acc-a', 'NRT-1');
    await store.eraseDetermination('acc-a', 'NRT-2');
    expect(JSON.stringify(db.tables)).not.toContain('acc-a');
    expect(JSON.stringify(db.tables)).toContain('acc-b');
  });

  it('is idempotent: a second run changes no row', async () => {
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);
    await store.eraseOthers('acc-a');
    const once = structuredClone(db.tables);
    expect(await store.eraseOthers('acc-a')).toBe(0);
    expect(db.tables).toEqual(once);
  });

  it('binds the account and the marker, and never rewrites the marker or unknown', async () => {
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);
    expect(await store.eraseOthers(ERASED_ACCOUNT)).toBe(0);
    expect(await store.eraseOthers('unknown')).toBe(0);
    expect(db.statements).toEqual([]);
    await store.eraseOthers("acc-a' OR 1=1 --");
    expect(db.statements.every((s) => !s.includes('acc-a'))).toBe(true);
  });
});
