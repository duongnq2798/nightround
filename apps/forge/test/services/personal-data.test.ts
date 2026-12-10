import type { DeterminationProperty } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { toProperty } from '../../src/domain/determination';
import {
  type AccountUpdate,
  ERASED_ACCOUNT,
  type ReportedAccount,
} from '../../src/domain/personal-data';
import { parseSettings } from '../../src/domain/settings';
import type {
  AccountReporter,
  AccountStore,
  DeterminationPropertyPort,
  PersonalDataDeps,
} from '../../src/ports';
import { RateLimitError } from '../../src/services/errors';
import { runPersonalData } from '../../src/services/personal-data';
import { record } from '../factories';
import { FakeHealth, FakePersonalDataState, FakeSettings, MemoryLog } from '../fakes';

const START = '2026-12-11T03:00:00.000Z';
const DAY = 86_400_000;
const MIN = 60_000;

/** The account columns as rows: determination rows by request, and one row per other column. */
class FakeAccounts implements AccountStore {
  determinations: { issueKey: string; id: string; decidedBy: string }[] = [];
  others: { accountId: string; updatedAt: string }[] = [];
  failErase = new Set<string>();
  async accounts() {
    return [
      ...this.determinations.map((d) => ({
        accountId: d.decidedBy,
        updatedAt: '2026-11-01T00:00:00.000Z',
      })),
      ...this.others,
    ];
  }
  async determinationRows(accountId: string) {
    return this.determinations
      .filter((d) => d.decidedBy === accountId)
      .map(({ issueKey, id }) => ({ issueKey, id }))
      .sort((a, b) => (`${a.issueKey}|${a.id}` < `${b.issueKey}|${b.id}` ? -1 : 1));
  }
  async eraseDetermination(accountId: string, issueKey: string) {
    let n = 0;
    for (const d of this.determinations) {
      if (d.decidedBy === accountId && d.issueKey === issueKey) {
        d.decidedBy = ERASED_ACCOUNT;
        n += 1;
      }
    }
    return n;
  }
  async erase(accountId: string) {
    if (this.failErase.has(accountId)) throw new Error('sql down');
    let n = 0;
    for (const d of this.determinations) {
      if (d.decidedBy === accountId) {
        d.decidedBy = ERASED_ACCOUNT;
        n += 1;
      }
    }
    for (const o of this.others) {
      if (o.accountId === accountId) {
        o.accountId = ERASED_ACCOUNT;
        n += 1;
      }
    }
    return n;
  }
  holding(accountId: string) {
    return this.determinations.filter((d) => d.decidedBy === accountId).map((d) => d.issueKey);
  }
}

/** The determination issue properties, as the app sees them. */
class FakeProperties implements DeterminationPropertyPort {
  values = new Map<string, unknown>();
  /** Answered with a 404 on read. */
  hidden = new Set<string>();
  failRead = new Map<string, Error>();
  writes: { key: string; value: DeterminationProperty }[] = [];
  reads = 0;
  /** Each read moves the clock on by this much. */
  constructor(private readonly tick: () => void = () => {}) {}
  async determinationAsApp(issueKey: string) {
    this.reads += 1;
    this.tick();
    const failure = this.failRead.get(issueKey);
    if (failure) throw failure;
    if (this.hidden.has(issueKey)) return null;
    return structuredClone(this.values.get(issueKey) ?? null);
  }
  async setDeterminationAsApp(issueKey: string, value: DeterminationProperty) {
    this.writes.push({ key: issueKey, value: structuredClone(value) });
    this.values.set(issueKey, structuredClone(value));
    return true;
  }
}

type Reply = AccountUpdate[] | { reject: unknown };

class FakeReporter implements AccountReporter {
  calls: ReportedAccount[][] = [];
  constructor(public replies: Reply[] = []) {}
  async report(accounts: ReportedAccount[]) {
    this.calls.push(structuredClone(accounts));
    const reply = this.replies.shift() ?? [];
    if ('reject' in reply) throw reply.reject;
    return reply;
  }
}

function setup(options: { reviewers?: string[]; replies?: Reply[]; readTicks?: number } = {}) {
  const time = { now: new Date(START) };
  const accounts = new FakeAccounts();
  const reporter = new FakeReporter(options.replies ?? []);
  const properties = new FakeProperties(() => {
    time.now = new Date(time.now.getTime() + (options.readTicks ?? 0));
  });
  const state = new FakePersonalDataState();
  const settings = new FakeSettings();
  settings.value = parseSettings({
    protectedProjects: ['NRT'],
    reviewers: options.reviewers ?? [],
  });
  const health = new FakeHealth();
  const log = new MemoryLog();
  let next = 0;
  const deps: PersonalDataDeps = {
    accounts,
    reporter,
    properties,
    state,
    settings,
    health,
    ids: () => `id-${++next}`,
    clock: () => time.now,
    log,
  };
  const nextDay = () => {
    time.now = new Date(time.now.getTime() + DAY);
  };
  return { time, nextDay, accounts, reporter, properties, state, settings, health, log, deps };
}

/** A determination row of `accountId` on `issueKey`, with its property in Jira. */
function decided(
  f: ReturnType<typeof setup>,
  issueKey: string,
  accountId = 'acc-a',
  id = `rec-${issueKey}`,
) {
  f.accounts.determinations.push({ issueKey, id, decidedBy: accountId });
  const property = toProperty(record({ id, issueKey, decidedBy: accountId }));
  f.properties.values.set(issueKey, property);
  return property;
}

const closedA = (): Reply[] => [[{ accountId: 'acc-a', status: 'closed' }]];
const noIds = (f: ReturnType<typeof setup>) =>
  expect(JSON.stringify([f.log.lines, f.health.errors])).not.toMatch(/acc-|NRT-/);

describe('runPersonalData: the report', () => {
  it('reports every stored account once, with its newest time, and the reviewers as now', async () => {
    const f = setup({ reviewers: ['acc-b', 'acc-r'] });
    f.accounts.others.push(
      { accountId: 'acc-a', updatedAt: '2026-11-20T00:00:00.000Z' },
      { accountId: 'acc-b', updatedAt: '2026-11-05T00:00:00.000Z' },
      { accountId: 'unknown', updatedAt: '2026-11-05T00:00:00.000Z' },
      { accountId: ERASED_ACCOUNT, updatedAt: '2026-11-05T00:00:00.000Z' },
    );
    await runPersonalData(f.deps);
    expect(f.reporter.calls).toEqual([
      [
        { accountId: 'acc-a', updatedAt: '2026-11-20T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: START },
        { accountId: 'acc-r', updatedAt: START },
      ],
    ]);
  });

  it('sends at most 90 accounts a request', async () => {
    const f = setup();
    for (let i = 0; i < 200; i += 1) {
      f.accounts.others.push({
        accountId: `acc-${String(i).padStart(3, '0')}`,
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
    }
    const run = await runPersonalData(f.deps);
    expect(f.reporter.calls.map((c) => c.length)).toEqual([90, 90, 20]);
    expect(run.report).toMatchObject({ accounts: 200, reported: 200, failedBatches: 0 });
  });

  it('reports at most once in 7 days, whatever the daily runs and the deploys', async () => {
    const f = setup();
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' });
    await runPersonalData(f.deps);
    expect(f.state.last).toEqual({
      reportedAt: START,
      attemptedAt: START,
      result: { accounts: 1, reported: 1, closed: 0, updated: 0, failedBatches: 0, status: null },
    });
    for (let day = 1; day < 7; day += 1) {
      f.nextDay();
      expect((await runPersonalData(f.deps)).report).toBeNull();
    }
    expect(f.reporter.calls).toHaveLength(1);
    f.nextDay();
    await runPersonalData(f.deps);
    expect(f.reporter.calls).toHaveLength(2);
  });

  it('204 or updated: nothing to erase; updated is counted', async () => {
    const f = setup({
      reviewers: ['acc-a'],
      replies: [[{ accountId: 'acc-a', status: 'updated' }]],
    });
    decided(f, 'NRT-1');
    const run = await runPersonalData(f.deps);
    expect(run.report).toMatchObject({ updated: 1, closed: 0 });
    expect(f.state.state.accounts).toEqual([]);
    expect(f.properties.writes).toEqual([]);
    expect(f.settings.value.reviewers).toEqual(['acc-a']);
  });

  it('a 429 stops the report, keeps the last success time, and the next day retries', async () => {
    const f = setup({ replies: [{ reject: { status: 429 } }] });
    for (let i = 0; i < 100; i += 1) {
      f.accounts.others.push({ accountId: `acc-${i}`, updatedAt: '2026-11-01T00:00:00.000Z' });
    }
    const run = await runPersonalData(f.deps);
    expect(f.reporter.calls).toHaveLength(1);
    expect(run.report).toMatchObject({ reported: 0, failedBatches: 1, status: 429 });
    expect(f.state.last?.reportedAt).toBeNull();
    expect(f.health.errors.map((e) => [e.source, e.kind])).toEqual([
      ['personalData', 'ReportRefused 429'],
    ]);
    expect(f.log.lines.find((l) => l.level === 'warn')).toEqual({
      level: 'warn',
      message: 'personal data report refused',
      data: { status: 429, batch: 90, notReported: 100 },
    });
    noIds(f);
    f.nextDay();
    await runPersonalData(f.deps);
    expect(f.reporter.calls).toHaveLength(3);
  });

  it('a 500 on one request keeps the answers of the others, and shows in Health', async () => {
    const f = setup({
      replies: [{ reject: { status: 500 } }, [{ accountId: 'acc-095', status: 'closed' }]],
    });
    for (let i = 0; i < 100; i += 1) {
      f.accounts.others.push({
        accountId: `acc-${String(i).padStart(3, '0')}`,
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
    }
    const run = await runPersonalData(f.deps);
    expect(f.reporter.calls.map((c) => c.length)).toEqual([90, 10]);
    expect(run.report).toMatchObject({ reported: 10, closed: 1, failedBatches: 1, status: 500 });
    // Atlassian answered, so the cycle counts as reported.
    expect(f.state.last?.reportedAt).toBe(START);
    expect(f.health.errors.map((e) => e.kind)).toEqual(['ReportRefused 500']);
    expect(f.accounts.others.find((o) => o.accountId === 'acc-095')).toBeUndefined();
    noIds(f);
  });

  it('a network error is a refusal with no status', async () => {
    const f = setup({ replies: [{ reject: new Error('socket hang up acc-a') }] });
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' });
    const run = await runPersonalData(f.deps);
    expect(run.report).toMatchObject({ failedBatches: 1, status: null });
    expect(f.health.errors.map((e) => e.kind)).toEqual(['ReportRefused network']);
    noIds(f);
  });
});

describe('runPersonalData: erasing a closed account', () => {
  it('rewrites each property as the app with its hash, erases SQL, the reviewer, then the list entry', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA() });
    const p1 = decided(f, 'NRT-1');
    decided(f, 'NRT-2');
    decided(f, 'NRT-3', 'acc-b');
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-03T00:00:00.000Z' });
    const before = structuredClone(f.settings.value);
    const run = await runPersonalData(f.deps);
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-1', 'NRT-2']);
    expect(f.properties.writes[0]?.value).toEqual({ ...p1, decidedBy: ERASED_ACCOUNT });
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(f.accounts.holding('acc-b')).toEqual(['NRT-3']);
    expect(f.accounts.others.map((o) => o.accountId)).toEqual([ERASED_ACCOUNT]);
    expect(f.settings.value).toEqual({ ...before, reviewers: ['acc-b'] });
    expect(f.state.state.accounts).toEqual([]);
    expect(run.erasure).toMatchObject({
      accountsDone: 1,
      accountsWaiting: 0,
      propertiesErased: 2,
      reviewersRemoved: 1,
      deferred: false,
    });
    noIds(f);
  });

  it('M1: leaves a property that mirrors a later record, or names someone else', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    // NRT-1 was decided again by acc-b: the property mirrors the newer record.
    f.properties.values.set(
      'NRT-1',
      toProperty(record({ id: 'rec-new', issueKey: 'NRT-1', decidedBy: 'acc-b' })),
    );
    decided(f, 'NRT-2');
    // A property that names acc-a but mirrors a record that is not among the rows being erased.
    f.properties.values.set(
      'NRT-2',
      toProperty(record({ id: 'rec-other', issueKey: 'NRT-2', decidedBy: 'acc-a' })),
    );
    const run = await runPersonalData(f.deps);
    expect(f.properties.writes).toEqual([]);
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(run.erasure).toMatchObject({ propertiesErased: 0, propertiesLeft: 2, accountsDone: 1 });
  });

  it('is idempotent: a second run has nothing left for the account', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA() });
    decided(f, 'NRT-1');
    await runPersonalData(f.deps);
    const settings = structuredClone(f.settings.value);
    const writes = f.properties.writes.length;
    f.nextDay();
    const run = await runPersonalData(f.deps);
    expect(run.report).toBeNull();
    expect(f.properties.writes).toHaveLength(writes);
    expect(f.settings.value).toEqual(settings);
    expect(run.erasure).toMatchObject({ accountsDone: 0, accountsWaiting: 0 });
  });

  it('notes in Health when erasure empties the reviewers', async () => {
    const f = setup({ reviewers: ['acc-a'], replies: closedA() });
    await runPersonalData(f.deps);
    expect(f.settings.value.reviewers).toEqual([]);
    expect(f.state.state.reviewersEmptiedAt).toBe(START);
    expect(f.health.errors.map((e) => e.kind)).toEqual(['NoReviewers']);
  });

  it('a SQL failure keeps the account on the list, counts it, and records its kind', async () => {
    const f = setup({ reviewers: ['acc-a'], replies: closedA() });
    f.accounts.failErase.add('acc-a');
    const run = await runPersonalData(f.deps);
    expect(run.erasure).toMatchObject({ failures: 1, accountsWaiting: 1 });
    expect(f.state.state.accounts.map((a) => a.accountId)).toEqual(['acc-a']);
    expect(f.settings.value.reviewers).toEqual(['acc-a']);
    expect(f.health.errors.map((e) => e.kind)).toEqual(['Error']);
    noIds(f);
  });
});

describe('runPersonalData: the time budget (B1)', () => {
  it('stops starting new requests after 10 minutes, and the next day finishes', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA(), readTicks: 4 * MIN });
    for (const key of ['NRT-1', 'NRT-2', 'NRT-3', 'NRT-4', 'NRT-5']) decided(f, key);
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-03T00:00:00.000Z' });

    const first = await runPersonalData(f.deps);
    // Reads at 0, 4 and 8 minutes; the fourth request would start at 12.
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-1', 'NRT-2', 'NRT-3']);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-4', 'NRT-5']);
    expect(f.accounts.others[0]?.accountId).toBe('acc-a');
    expect(f.settings.value.reviewers).toEqual(['acc-a', 'acc-b']);
    expect(f.state.state.accounts.map((a) => a.accountId)).toEqual(['acc-a']);
    expect(first.erasure).toMatchObject({ deferred: true, accountsDone: 0, propertiesErased: 3 });

    f.nextDay();
    const second = await runPersonalData(f.deps);
    expect(second.report).toBeNull();
    expect(f.properties.writes.map((w) => w.key)).toEqual([
      'NRT-1',
      'NRT-2',
      'NRT-3',
      'NRT-4',
      'NRT-5',
    ]);
    expect(f.properties.reads).toBe(5);
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(f.accounts.others[0]?.accountId).toBe(ERASED_ACCOUNT);
    expect(f.settings.value.reviewers).toEqual(['acc-b']);
    expect(f.state.state.accounts).toEqual([]);
    expect(second.erasure).toMatchObject({ deferred: false, accountsDone: 1 });
  });

  it('a Jira rate limit stops the erasure for the day without counting a failure', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    decided(f, 'NRT-2');
    f.properties.failRead.set('NRT-1', new RateLimitError(30));
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-1', 'NRT-2']);
    expect(run.erasure).toMatchObject({ deferred: true, failures: 0, propertiesBlocked: 0 });
    expect(f.state.state.accounts[0]?.blocked).toEqual({});
  });
});

describe('runPersonalData: a property the app cannot reach (I1)', () => {
  it('keeps the request’s SQL rows and retries daily; the other requests are erased', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA() });
    decided(f, 'NRT-1');
    decided(f, 'NRT-2');
    decided(f, 'NRT-3');
    f.properties.hidden.add('NRT-1');
    f.properties.values.set('NRT-2', { outcome: 'MAYBE', decidedBy: 'acc-a' });
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-1', 'NRT-2']);
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-3']);
    expect(f.state.state.accounts).toEqual([
      {
        accountId: 'acc-a',
        firstSeen: START,
        blocked: {
          'NRT-1': { since: START, retries: 1 },
          'NRT-2': { since: START, retries: 1 },
        },
      },
    ]);
    // The account is not erased yet, so it stays a reviewer.
    expect(f.settings.value.reviewers).toEqual(['acc-a', 'acc-b']);
    expect(run.erasure).toMatchObject({ propertiesBlocked: 2, accountsWaiting: 1 });

    f.nextDay();
    await runPersonalData(f.deps);
    expect(f.state.state.accounts[0]?.blocked['NRT-1']).toEqual({ since: START, retries: 2 });
    noIds(f);
  });

  it('once the property can be reached, the request is erased and the account finishes', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    f.properties.hidden.add('NRT-1');
    await runPersonalData(f.deps);
    f.properties.hidden.delete('NRT-1');
    f.nextDay();
    const run = await runPersonalData(f.deps);
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-1']);
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(f.state.state.accounts).toEqual([]);
    expect(run.erasure).toMatchObject({ accountsDone: 1 });
  });

  it('a Jira failure other than a rate limit is retried the same way', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    f.properties.failRead.set('NRT-1', new Error('jira 500 NRT-1'));
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-1']);
    expect(run.erasure).toMatchObject({ propertiesBlocked: 1, accountsWaiting: 1 });
    noIds(f);
  });

  it('after 28 days the rows are erased anyway, counted as an unreachable property', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA() });
    decided(f, 'NRT-1');
    f.properties.hidden.add('NRT-1');
    await runPersonalData(f.deps);
    for (let day = 1; day < 28; day += 1) {
      f.nextDay();
      await runPersonalData(f.deps);
      expect(f.accounts.holding('acc-a')).toEqual(['NRT-1']);
    }
    f.nextDay();
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(f.properties.writes).toEqual([]);
    expect(f.state.state).toMatchObject({ accounts: [], unreachableProperties: 1 });
    expect(f.settings.value.reviewers).toEqual(['acc-b']);
    expect(run.erasure).toMatchObject({ unreachable: 1, accountsDone: 1 });
    expect(f.health.errors.map((e) => e.kind)).toContain('PropertyUnreachable');
    noIds(f);
  });
});

describe('runPersonalData: logs', () => {
  it('log counts only', async () => {
    const f = setup({ reviewers: ['acc-r'], replies: closedA() });
    decided(f, 'NRT-1');
    await runPersonalData(f.deps);
    expect(f.log.lines.map((l) => l.message)).toEqual([
      'personal data reported',
      'personal data erasure',
    ]);
    expect(f.log.lines[0]?.data).toEqual({
      accounts: 2,
      reported: 2,
      closed: 1,
      updated: 0,
      failedBatches: 0,
    });
    noIds(f);
  });
});
