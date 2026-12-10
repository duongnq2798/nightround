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
    if (statement === 'SELECT DISTINCT issue_key FROM determination WHERE decided_by = ?') {
      const keys = (this.tables.determination ?? [])
        .filter((row) => row.decided_by === params[0])
        .map((row) => String(row.issue_key));
      return [...new Set(keys)].map((issue_key) => ({ issue_key }));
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
    const write = /^UPDATE (\w+) SET (\w+) = \? WHERE \2 = \?$/.exec(statement);
    if (!write) throw new Error(`unexpected write: ${statement}`);
    const [, table = '', column = ''] = write;
    const [value, match] = params;
    let changed = 0;
    for (const row of this.tables[table] ?? []) {
      if (row[column] === match) {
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

describe('SqlAccounts.determinationIssues', () => {
  it('lists each request whose determination records name the account, once', async () => {
    const data = tables();
    data.determination?.push({
      id: 'd4',
      issue_key: 'NRT-1',
      decided_by: 'acc-a',
      decided_at: '2026-11-21T00:00:00.000Z',
    });
    const db = new TableSql(data);
    const store = new SqlAccounts(db, noReady);
    expect((await store.determinationIssues('acc-a')).sort()).toEqual(['NRT-1', 'NRT-2']);
    expect(await store.determinationIssues('acc-c')).toEqual([]);
    expect(await store.determinationIssues(ERASED_ACCOUNT)).toEqual([]);
    expect(await store.determinationIssues('unknown')).toEqual([]);
  });
});

describe('SqlAccounts.erase', () => {
  it('replaces the account with the marker in every account column, and changes nothing else', async () => {
    const before = tables();
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);

    const changed = await store.erase('acc-a');

    // d1, d2, the closer of NRT-4, the dismisser of NRT-6, r2.
    expect(changed).toBe(5);
    const expected = structuredClone(before);
    for (const c of ACCOUNT_COLUMNS) {
      for (const row of expected[c.table] ?? []) {
        if (row[c.column] === 'acc-a') row[c.column] = ERASED_ACCOUNT;
      }
    }
    expect(db.tables).toEqual(expected);
    expect(JSON.stringify(db.tables)).not.toContain('acc-a');
    expect(JSON.stringify(db.tables)).toContain('acc-b');
  });

  it('is idempotent: a second run changes no row', async () => {
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);
    await store.erase('acc-a');
    const once = structuredClone(db.tables);
    expect(await store.erase('acc-a')).toBe(0);
    expect(db.tables).toEqual(once);
  });

  it('binds the account and the marker, and never rewrites the marker or unknown', async () => {
    const db = new TableSql(tables());
    const store = new SqlAccounts(db, noReady);
    expect(await store.erase(ERASED_ACCOUNT)).toBe(0);
    expect(await store.erase('unknown')).toBe(0);
    expect(db.statements).toEqual([]);
    await store.erase("acc-a' OR 1=1 --");
    expect(db.statements.every((s) => !s.includes('acc-a'))).toBe(true);
  });
});
