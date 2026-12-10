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
  async eraseOthers(accountId: string) {
    if (this.failErase.has(accountId)) throw new Error('sql down');
    let n = 0;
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

/** `n` stored accounts acc-000, acc-001, ... */
function stored(f: ReturnType<typeof setup>, n: number) {
  for (let i = 0; i < n; i += 1) {
    f.accounts.others.push({
      accountId: `acc-${String(i).padStart(3, '0')}`,
      updatedAt: '2026-11-01T00:00:00.000Z',
    });
  }
}

const firstIds = (f: ReturnType<typeof setup>) => f.reporter.calls.map((c) => c[0]?.accountId);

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
    stored(f, 200);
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
      cycle: null,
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

  it('a 429 on the first request stops the report; the next day sends every request', async () => {
    const f = setup({ replies: [{ reject: { status: 429 } }] });
    stored(f, 100);
    const run = await runPersonalData(f.deps);
    expect(f.reporter.calls).toHaveLength(1);
    expect(run.report).toMatchObject({ reported: 0, failedBatches: 1, status: 429 });
    expect(f.state.last).toMatchObject({
      reportedAt: null,
      cycle: { startedAt: START, after: null },
    });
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
    expect(f.reporter.calls.map((c) => c.length)).toEqual([90, 90, 10]);
  });

  it('N3: a cycle stopped by a 429 resumes at the same request the next day, then waits 7 days', async () => {
    const f = setup({ replies: [[], { reject: { status: 429 } }] });
    stored(f, 200);
    const first = await runPersonalData(f.deps);
    expect(firstIds(f)).toEqual(['acc-000', 'acc-090']);
    expect(first.report).toMatchObject({ accounts: 200, reported: 90, failedBatches: 1 });
    expect(f.state.last).toMatchObject({
      reportedAt: null,
      attemptedAt: START,
      cycle: { startedAt: START, after: 'acc-089' },
    });

    f.nextDay();
    const day2 = new Date(Date.parse(START) + DAY).toISOString();
    const second = await runPersonalData(f.deps);
    // The same request again, then the rest; no account is sent twice in the cycle.
    expect(firstIds(f)).toEqual(['acc-000', 'acc-090', 'acc-090', 'acc-180']);
    expect(f.reporter.calls.slice(2).map((c) => c.length)).toEqual([90, 20]);
    expect(second.report).toMatchObject({ accounts: 200, reported: 200, failedBatches: 1 });
    expect(f.state.last).toMatchObject({ reportedAt: day2, attemptedAt: day2, cycle: null });

    // The 7-day gate starts when the cycle is complete, not when it started.
    for (let day = 2; day < 8; day += 1) {
      f.nextDay();
      expect((await runPersonalData(f.deps)).report).toBeNull();
    }
    f.nextDay();
    await runPersonalData(f.deps);
    expect(firstIds(f).slice(4)).toEqual(['acc-000', 'acc-090', 'acc-180']);
  });

  it('N3: a cycle refused every day never completes and never starts again from the top', async () => {
    const refuse = { reject: { status: 429 } };
    const f = setup({ replies: [[], refuse, refuse, refuse] });
    stored(f, 200);
    for (let day = 0; day < 3; day += 1) {
      await runPersonalData(f.deps);
      f.nextDay();
    }
    expect(firstIds(f)).toEqual(['acc-000', 'acc-090', 'acc-090', 'acc-090']);
    expect(f.state.last).toMatchObject({ reportedAt: null, cycle: { after: 'acc-089' } });
  });

  it('a 500 stops the day too: the cycle completes only when every request is answered', async () => {
    const f = setup({
      replies: [{ reject: { status: 500 } }, [], [{ accountId: 'acc-095', status: 'closed' }]],
    });
    stored(f, 100);
    const run = await runPersonalData(f.deps);
    expect(f.reporter.calls.map((c) => c.length)).toEqual([90]);
    expect(run.report).toMatchObject({ reported: 0, failedBatches: 1, status: 500 });
    expect(f.state.last?.reportedAt).toBeNull();
    expect(f.health.errors.map((e) => e.kind)).toEqual(['ReportRefused 500']);

    f.nextDay();
    const next = await runPersonalData(f.deps);
    expect(f.reporter.calls.map((c) => c.length)).toEqual([90, 90, 10]);
    expect(next.report).toMatchObject({ reported: 100, closed: 1, failedBatches: 1 });
    expect(f.state.last?.reportedAt).toBe(new Date(Date.parse(START) + DAY).toISOString());
    expect(f.accounts.others.find((o) => o.accountId === 'acc-095')).toBeUndefined();
    noIds(f);
  });

  it('a 4xx other than 429 skips that request and the cycle goes on; Health counts the skips', async () => {
    const f = setup({
      replies: [
        { reject: { status: 400 } },
        [{ accountId: 'acc-095', status: 'closed' }],
        { reject: { status: 400 } },
      ],
    });
    stored(f, 200);
    const run = await runPersonalData(f.deps);
    expect(firstIds(f)).toEqual(['acc-000', 'acc-090', 'acc-180']);
    expect(run.report).toMatchObject({
      accounts: 200,
      reported: 90,
      closed: 1,
      failedBatches: 2,
      status: 400,
    });
    // Answered or skipped with a 4xx: the cycle is complete, and the 7 days start.
    expect(f.state.last).toMatchObject({ reportedAt: START, cycle: null });
    expect(f.health.errors.map((e) => [e.source, e.kind])).toEqual([
      ['personalData', 'ReportRefused 400 x2'],
    ]);
    expect(f.log.lines.filter((l) => l.level === 'warn').map((l) => l.data)).toEqual([
      { status: 400, batch: 90, notReported: 90 },
      { status: 400, batch: 20, notReported: 20 },
    ]);
    expect(f.accounts.others.find((o) => o.accountId === 'acc-095')).toBeUndefined();
    noIds(f);
    f.nextDay();
    expect((await runPersonalData(f.deps)).report).toBeNull();
    expect(f.reporter.calls).toHaveLength(3);
  });

  it('a 403 after a 429 on the resumed day: the 429 request is sent again, the 403 one skipped', async () => {
    const f = setup({
      replies: [[], { reject: { status: 429 } }, { reject: { status: 403 } }, []],
    });
    stored(f, 200);
    await runPersonalData(f.deps);
    expect(f.state.last).toMatchObject({ reportedAt: null, cycle: { after: 'acc-089' } });
    f.nextDay();
    const next = await runPersonalData(f.deps);
    expect(firstIds(f)).toEqual(['acc-000', 'acc-090', 'acc-090', 'acc-180']);
    expect(next.report).toMatchObject({ reported: 110, failedBatches: 2, status: 403 });
    expect(f.state.last).toMatchObject({ cycle: null });
    expect(f.health.errors.map((e) => e.kind)).toEqual(['ReportRefused 429', 'ReportRefused 403']);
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

describe('runPersonalData: an unreadable state (N6)', () => {
  it('a broken last report is noted, skips the report, and restarts the 7-day gate', async () => {
    const f = setup();
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' });
    f.state.broken.last = true;
    const run = await runPersonalData(f.deps);
    expect(run.report).toBeNull();
    expect(f.reporter.calls).toEqual([]);
    expect(f.health.errors.map((e) => [e.source, e.kind])).toEqual([
      ['personalData', 'PersonalDataStateUnreadable'],
    ]);
    expect(f.state.last).toEqual({
      reportedAt: START,
      attemptedAt: null,
      result: { accounts: 0, reported: 0, closed: 0, updated: 0, failedBatches: 0, status: null },
      cycle: null,
    });
    // Never a daily report because of it: the next report is 7 days on.
    for (let day = 1; day < 7; day += 1) {
      f.nextDay();
      await runPersonalData(f.deps);
    }
    expect(f.reporter.calls).toEqual([]);
    f.nextDay();
    await runPersonalData(f.deps);
    expect(f.reporter.calls).toHaveLength(1);
    expect(f.health.errors).toHaveLength(1);
    noIds(f);
  });

  it('a broken work list is noted once and replaced; the report and the erasure go on', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    f.state.broken.state = true;
    const run = await runPersonalData(f.deps);
    expect(f.health.errors.map((e) => e.kind)).toEqual(['PersonalDataStateUnreadable']);
    expect(run.report).toMatchObject({ closed: 1 });
    expect(run.erasure).toMatchObject({ accountsDone: 1 });
    expect(f.state.broken.state).toBe(false);
    f.nextDay();
    await runPersonalData(f.deps);
    expect(f.health.errors).toHaveLength(1);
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

  it('N7: failures of several accounts make one Health row with the count', async () => {
    const f = setup({
      replies: [
        [
          { accountId: 'acc-a', status: 'closed' },
          { accountId: 'acc-b', status: 'closed' },
        ],
      ],
    });
    f.accounts.others.push(
      { accountId: 'acc-a', updatedAt: '2026-11-03T00:00:00.000Z' },
      { accountId: 'acc-b', updatedAt: '2026-11-03T00:00:00.000Z' },
    );
    f.accounts.failErase.add('acc-a');
    f.accounts.failErase.add('acc-b');
    const run = await runPersonalData(f.deps);
    expect(run.erasure).toMatchObject({ failures: 2, accountsWaiting: 2 });
    expect(f.health.errors.map((e) => e.kind)).toEqual(['Error x2']);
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

  it('N5: an account with no determination rows starts no work after the budget either', async () => {
    const f = setup({
      reviewers: ['acc-b', 'acc-c'],
      replies: [
        [
          { accountId: 'acc-a', status: 'closed' },
          { accountId: 'acc-b', status: 'closed' },
        ],
      ],
      readTicks: 4 * MIN,
    });
    for (const key of ['NRT-1', 'NRT-2', 'NRT-3']) decided(f, key);
    f.accounts.others.push({ accountId: 'acc-b', updatedAt: '2026-11-03T00:00:00.000Z' });

    const first = await runPersonalData(f.deps);
    // acc-a's last request started at 8 minutes and ended at 12: acc-b waits for tomorrow.
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(f.accounts.others[0]?.accountId).toBe('acc-b');
    expect(f.settings.value.reviewers).toEqual(['acc-b', 'acc-c']);
    expect(f.state.state.accounts.map((a) => a.accountId)).toEqual(['acc-b']);
    expect(first.erasure).toMatchObject({ deferred: true, accountsDone: 1, accountsWaiting: 1 });

    f.nextDay();
    const second = await runPersonalData(f.deps);
    expect(f.accounts.others[0]?.accountId).toBe(ERASED_ACCOUNT);
    expect(f.settings.value.reviewers).toEqual(['acc-c']);
    expect(second.erasure).toMatchObject({ deferred: false, accountsDone: 1, accountsWaiting: 0 });
  });

  it('a Jira rate limit stops the erasure for the day without counting a failure', async () => {
    const f = setup({ replies: closedA() });
    decided(f, 'NRT-1');
    decided(f, 'NRT-2');
    f.properties.failRead.set('NRT-1', new RateLimitError(30));
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-1', 'NRT-2']);
    expect(run.erasure).toMatchObject({ deferred: true, failures: 0, propertiesBlocked: 0 });
    expect(f.state.state.accounts[0]).toMatchObject({ blockedSince: null, blockedCount: 0 });
  });
});

describe('runPersonalData: a property the app cannot reach (I1)', () => {
  it('N4: keeps only that request’s rows; the rest of the account and the reviewer go at once', async () => {
    const f = setup({ reviewers: ['acc-a', 'acc-b'], replies: closedA() });
    decided(f, 'NRT-1');
    decided(f, 'NRT-2');
    decided(f, 'NRT-3');
    f.accounts.others.push({ accountId: 'acc-a', updatedAt: '2026-11-03T00:00:00.000Z' });
    f.properties.hidden.add('NRT-1');
    f.properties.values.set('NRT-2', { outcome: 'MAYBE', decidedBy: 'acc-a' });
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual(['NRT-1', 'NRT-2']);
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-3']);
    expect(f.accounts.others[0]?.accountId).toBe(ERASED_ACCOUNT);
    expect(f.settings.value.reviewers).toEqual(['acc-b']);
    expect(f.state.state.accounts).toEqual([
      { accountId: 'acc-a', firstSeen: START, blockedSince: START, blockedCount: 2 },
    ]);
    expect(run.erasure).toMatchObject({
      propertiesBlocked: 2,
      accountsWaiting: 1,
      reviewersRemoved: 1,
    });

    f.nextDay();
    await runPersonalData(f.deps);
    // The account's clock keeps its first day.
    expect(f.state.state.accounts[0]).toMatchObject({ blockedSince: START, blockedCount: 2 });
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
    expect(f.health.errors.map((e) => e.kind)).toEqual(['PropertyUnreachable']);
    noIds(f);
  });

  it('N2: 5,000 blocked requests grow no stored value; after 28 days one Health row counts them', async () => {
    const sizes = async (requests: number) => {
      const f = setup({ replies: closedA() });
      for (let i = 0; i < requests; i += 1) {
        const key = `NRT-${i}`;
        f.accounts.determinations.push({ issueKey: key, id: `rec-${i}`, decidedBy: 'acc-a' });
        f.properties.hidden.add(key);
      }
      await runPersonalData(f.deps);
      return { f, bytes: Math.max(...f.state.saved.map((s) => s.bytes)) };
    };
    const few = await sizes(5);
    const many = await sizes(5000);
    // Only the digits of the count differ: "5" against "5000".
    expect(many.bytes).toBeLessThanOrEqual(few.bytes + 3);
    expect(many.bytes).toBeLessThan(1000);
    const { f } = many;
    expect(f.state.state.accounts).toEqual([
      { accountId: 'acc-a', firstSeen: START, blockedSince: START, blockedCount: 5000 },
    ]);

    f.time.now = new Date(Date.parse(START) + 28 * DAY);
    const run = await runPersonalData(f.deps);
    expect(f.accounts.holding('acc-a')).toEqual([]);
    expect(run.erasure).toMatchObject({ unreachable: 5000, accountsDone: 1, accountsWaiting: 0 });
    expect(f.state.state).toMatchObject({ accounts: [], unreachableProperties: 5000 });
    expect(f.health.errors.map((e) => e.kind)).toEqual(['PropertyUnreachable x5000']);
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
      complete: true,
    });
    noIds(f);
  });
});
