import type { DeterminationProperty } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { toProperty } from '../../src/domain/determination';
import type { AccountUpdate, ReportedAccount } from '../../src/domain/personal-data';
import { parseSettings } from '../../src/domain/settings';
import type {
  AccountReporter,
  AccountStore,
  DeterminationPropertyPort,
  PersonalDataDeps,
} from '../../src/ports';
import { reportPersonalData } from '../../src/services/personal-data';
import { record } from '../factories';
import { FakeSettings, MemoryLog } from '../fakes';

const NOW = new Date('2026-12-11T10:00:00.000Z');

class FakeAccounts implements AccountStore {
  erased: string[] = [];
  failErase = new Set<string>();
  constructor(public stored: { accountId: string; updatedAt: string }[] = []) {}
  async accounts() {
    return structuredClone(this.stored);
  }
  /** The requests whose determination rows name each account. */
  issues: Record<string, string[]> = {};
  async determinationIssues(accountId: string) {
    return [...(this.issues[accountId] ?? [])];
  }
  async erase(accountId: string) {
    if (this.failErase.has(accountId)) throw new Error('sql down');
    this.erased.push(accountId);
    delete this.issues[accountId];
    const before = this.stored.length;
    this.stored = this.stored.filter((s) => s.accountId !== accountId);
    return before - this.stored.length;
  }
}

/** The determination issue properties, as the app sees them. */
class FakeProperties implements DeterminationPropertyPort {
  values = new Map<string, unknown>();
  /** Issues deleted between the read and the write. */
  goneOnWrite = new Set<string>();
  failRead = new Set<string>();
  writes: { key: string; value: DeterminationProperty }[] = [];
  async determinationAsApp(issueKey: string) {
    if (this.failRead.has(issueKey)) throw new Error('jira 500');
    return structuredClone(this.values.get(issueKey) ?? null);
  }
  async setDeterminationAsApp(issueKey: string, value: DeterminationProperty) {
    if (this.goneOnWrite.has(issueKey)) return false;
    this.writes.push({ key: issueKey, value: structuredClone(value) });
    this.values.set(issueKey, structuredClone(value));
    return true;
  }
}

/** Answers each call with the next scripted reply; a function sees the batch. */
class FakeReporter implements AccountReporter {
  calls: ReportedAccount[][] = [];
  constructor(
    public replies: (
      | AccountUpdate[]
      | { reject: unknown }
      | ((batch: ReportedAccount[]) => AccountUpdate[])
    )[] = [],
  ) {}
  async report(accounts: ReportedAccount[]) {
    this.calls.push(structuredClone(accounts));
    const reply = this.replies.shift() ?? [];
    if (typeof reply === 'function') return reply(accounts);
    if ('reject' in reply) throw reply.reject;
    return reply;
  }
}

function setup(
  stored: { accountId: string; updatedAt: string }[],
  reviewers: string[],
  replies: FakeReporter['replies'] = [],
) {
  const accounts = new FakeAccounts(stored);
  const reporter = new FakeReporter(replies);
  const settings = new FakeSettings();
  settings.value = parseSettings({ protectedProjects: ['NRT'], reviewers });
  const log = new MemoryLog();
  const properties = new FakeProperties();
  const deps: PersonalDataDeps = {
    accounts,
    reporter,
    settings,
    properties,
    log,
    clock: () => NOW,
  };
  return { accounts, reporter, settings, properties, log, deps };
}

describe('reportPersonalData: what it reports', () => {
  it('reports every stored account once, with its newest time, and the reviewers as now', async () => {
    const { reporter, deps } = setup(
      [
        { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-11-20T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-11-05T00:00:00.000Z' },
        { accountId: 'unknown', updatedAt: '2026-11-05T00:00:00.000Z' },
        { accountId: 'erased-account', updatedAt: '2026-11-05T00:00:00.000Z' },
      ],
      ['acc-b', 'acc-r'],
    );
    await reportPersonalData(deps);
    expect(reporter.calls).toEqual([
      [
        { accountId: 'acc-a', updatedAt: '2026-11-20T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: NOW.toISOString() },
        { accountId: 'acc-r', updatedAt: NOW.toISOString() },
      ],
    ]);
  });

  it('sends at most 90 accounts a request', async () => {
    const stored = Array.from({ length: 200 }, (_, i) => ({
      accountId: `acc-${String(i).padStart(3, '0')}`,
      updatedAt: '2026-11-01T00:00:00.000Z',
    }));
    const { reporter, deps } = setup(stored, []);
    const result = await reportPersonalData(deps);
    expect(reporter.calls.map((c) => c.length)).toEqual([90, 90, 20]);
    expect(result).toMatchObject({ accounts: 200, reported: 200, failedBatches: 0 });
  });

  it('does not call the API when nothing is stored', async () => {
    const { reporter, log, deps } = setup([], []);
    const result = await reportPersonalData(deps);
    expect(reporter.calls).toEqual([]);
    expect(result).toMatchObject({ accounts: 0, reported: 0 });
    expect(log.lines.at(-1)?.message).toBe('personal data reported');
  });
});

describe('reportPersonalData: the answers', () => {
  it('204 (an empty answer): nothing changes', async () => {
    const { accounts, settings, deps } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      ['acc-a'],
      [[]],
    );
    const result = await reportPersonalData(deps);
    expect(accounts.erased).toEqual([]);
    expect(settings.value.reviewers).toEqual(['acc-a']);
    expect(result).toMatchObject({ reported: 1, closed: 0, updated: 0, erasedRows: 0 });
  });

  it('closed: erases the account from storage and from the reviewers, nothing else', async () => {
    const { accounts, settings, deps } = setup(
      [
        { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-11-02T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-11-01T00:00:00.000Z' },
      ],
      ['acc-a', 'acc-b'],
      [
        [
          { accountId: 'acc-a', status: 'closed' },
          { accountId: 'acc-b', status: 'updated' },
        ],
      ],
    );
    const before = structuredClone(settings.value);
    const result = await reportPersonalData(deps);
    expect(accounts.erased).toEqual(['acc-a']);
    expect(accounts.stored.map((s) => s.accountId)).toEqual(['acc-b']);
    expect(settings.value).toEqual({ ...before, reviewers: ['acc-b'] });
    expect(result).toMatchObject({
      reported: 2,
      closed: 1,
      updated: 1,
      erasedRows: 2,
      reviewersRemoved: 1,
    });
  });

  it('updated: needs nothing, because no profile data is stored', async () => {
    const { accounts, settings, deps } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      ['acc-a'],
      [[{ accountId: 'acc-a', status: 'updated' }]],
    );
    const result = await reportPersonalData(deps);
    expect(accounts.erased).toEqual([]);
    expect(settings.value.reviewers).toEqual(['acc-a']);
    expect(result).toMatchObject({ updated: 1, closed: 0 });
  });

  it('a second run after an erasure reports nothing more for that account', async () => {
    const { accounts, settings, reporter, deps } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      ['acc-a'],
      [[{ accountId: 'acc-a', status: 'closed' }], []],
    );
    await reportPersonalData(deps);
    const after = structuredClone(settings.value);
    const second = await reportPersonalData(deps);
    expect(reporter.calls[1]).toBeUndefined();
    expect(second).toMatchObject({ accounts: 0, closed: 0, erasedRows: 0 });
    expect(settings.value).toEqual(after);
    expect(accounts.erased).toEqual(['acc-a']);
  });

  it('ignores a closed account it did not send, and leaves settings unsaved', async () => {
    const { accounts, settings, deps } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      ['acc-r'],
      [[{ accountId: 'acc-z', status: 'closed' }]],
    );
    let saves = 0;
    const save = settings.saveSettings.bind(settings);
    settings.saveSettings = async (value) => {
      saves += 1;
      await save(value);
    };
    await reportPersonalData(deps);
    expect(accounts.erased).toEqual([]);
    expect(saves).toBe(0);
  });

  it('a 429 stops this run, logs the status and counts only, and erases nothing', async () => {
    const stored = Array.from({ length: 100 }, (_, i) => ({
      accountId: `acc-${String(i).padStart(3, '0')}`,
      updatedAt: '2026-11-01T00:00:00.000Z',
    }));
    const { accounts, reporter, log, deps } = setup(stored, [], [{ reject: { status: 429 } }]);
    const result = await reportPersonalData(deps);
    expect(reporter.calls).toHaveLength(1);
    expect(accounts.erased).toEqual([]);
    expect(result).toMatchObject({ reported: 0, failedBatches: 1, status: 429 });
    const warn = log.lines.find((l) => l.level === 'warn');
    expect(warn).toEqual({
      level: 'warn',
      message: 'personal data report refused',
      data: { status: 429, batch: 90, notReported: 100 },
    });
    expect(JSON.stringify(log.lines)).not.toContain('acc-');
  });

  it('a 500 on one request keeps the answers of the others', async () => {
    const stored = Array.from({ length: 100 }, (_, i) => ({
      accountId: `acc-${String(i).padStart(3, '0')}`,
      updatedAt: '2026-11-01T00:00:00.000Z',
    }));
    const { accounts, reporter, log, deps } = setup(
      stored,
      [],
      [{ reject: { status: 500 } }, [{ accountId: 'acc-095', status: 'closed' }]],
    );
    const result = await reportPersonalData(deps);
    expect(reporter.calls.map((c) => c.length)).toEqual([90, 10]);
    expect(accounts.erased).toEqual(['acc-095']);
    expect(result).toMatchObject({ reported: 10, closed: 1, failedBatches: 1, status: 500 });
    expect(JSON.stringify(log.lines)).not.toContain('acc-');
  });

  it('a network error is a refusal with no status', async () => {
    const { deps, log } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      [],
      [{ reject: new Error('socket hang up acc-a') }],
    );
    const result = await reportPersonalData(deps);
    expect(result).toMatchObject({ failedBatches: 1, status: null });
    expect(JSON.stringify(log.lines)).not.toContain('acc-a');
  });

  it('an erasure that fails is counted and retried next week; the others still run', async () => {
    const { accounts, settings, log, deps } = setup(
      [
        { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-11-01T00:00:00.000Z' },
      ],
      ['acc-a', 'acc-b'],
      [
        [
          { accountId: 'acc-a', status: 'closed' },
          { accountId: 'acc-b', status: 'closed' },
        ],
      ],
    );
    accounts.failErase.add('acc-a');
    const result = await reportPersonalData(deps);
    expect(accounts.erased).toEqual(['acc-b']);
    // The reviewer stays until its rows are erased, so next week's report names it again.
    expect(settings.value.reviewers).toEqual(['acc-a']);
    expect(result).toMatchObject({ closed: 2, erased: 1, eraseFailures: 1 });
    expect(JSON.stringify(log.lines)).not.toMatch(/acc-[ab]/);
  });

  it('logs counts only', async () => {
    const { log, deps } = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      ['acc-r'],
      [[{ accountId: 'acc-a', status: 'closed' }]],
    );
    await reportPersonalData(deps);
    expect(log.lines).toEqual([
      {
        level: 'info',
        message: 'personal data reported',
        data: {
          accounts: 2,
          reported: 2,
          closed: 1,
          updated: 0,
          erased: 1,
          erasedRows: 1,
          reviewersRemoved: 0,
          propertiesErased: 0,
          propertiesSkipped: 0,
          eraseFailures: 0,
          failedBatches: 0,
        },
      },
    ]);
  });
});

describe('reportPersonalData: the determination issue properties', () => {
  const property = (overrides: Parameters<typeof record>[0] = {}) =>
    toProperty(record({ decidedBy: 'acc-a', ...overrides }));

  function closedA() {
    const f = setup(
      [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      [],
      [[{ accountId: 'acc-a', status: 'closed' }]],
    );
    return f;
  }

  it('writes the marker into decidedBy as the app, keeps the hash, then erases SQL', async () => {
    const f = closedA();
    const before = property();
    f.accounts.issues['acc-a'] = ['NRT-1'];
    f.properties.values.set('NRT-1', before);
    const result = await reportPersonalData(f.deps);
    expect(f.properties.writes).toEqual([
      { key: 'NRT-1', value: { ...before, decidedBy: 'erased-account' } },
    ]);
    expect(f.properties.writes[0]?.value.hash).toBe(before.hash);
    expect(f.accounts.erased).toEqual(['acc-a']);
    expect(result).toMatchObject({ propertiesErased: 1, propertiesSkipped: 0, erased: 1 });
  });

  it('leaves a property that names someone else, and is idempotent', async () => {
    const f = closedA();
    f.accounts.issues['acc-a'] = ['NRT-1', 'NRT-2'];
    // NRT-1 was decided again by another reviewer; NRT-2 was already erased.
    f.properties.values.set('NRT-1', property({ id: 'rec-2', decidedBy: 'acc-b' }));
    f.properties.values.set('NRT-2', {
      ...property({ issueKey: 'NRT-2' }),
      decidedBy: 'erased-account',
    });
    const result = await reportPersonalData(f.deps);
    expect(f.properties.writes).toEqual([]);
    expect(result).toMatchObject({ propertiesErased: 0, propertiesSkipped: 0, erased: 1 });
  });

  it('skips and counts a missing property, a request gone, and an unreadable property', async () => {
    const f = closedA();
    f.accounts.issues['acc-a'] = ['NRT-1', 'NRT-2', 'NRT-3', 'NRT-4'];
    // NRT-1 has no property (or the request is gone: the API answers 404 for both).
    f.properties.values.set('NRT-2', property({ issueKey: 'NRT-2' }));
    f.properties.goneOnWrite.add('NRT-2');
    f.properties.values.set('NRT-3', { outcome: 'MAYBE' });
    f.properties.values.set('NRT-4', property({ issueKey: 'NRT-4' }));
    const result = await reportPersonalData(f.deps);
    expect(f.properties.writes.map((w) => w.key)).toEqual(['NRT-4']);
    expect(f.accounts.erased).toEqual(['acc-a']);
    expect(result).toMatchObject({ propertiesErased: 1, propertiesSkipped: 3, erased: 1 });
  });

  it('a Jira failure leaves SQL as it was, so next week finds the requests again', async () => {
    const f = closedA();
    f.accounts.issues['acc-a'] = ['NRT-1', 'NRT-2'];
    f.properties.values.set('NRT-1', property());
    f.properties.failRead.add('NRT-2');
    const result = await reportPersonalData(f.deps);
    expect(f.accounts.erased).toEqual([]);
    expect(f.accounts.issues['acc-a']).toEqual(['NRT-1', 'NRT-2']);
    expect(result).toMatchObject({ erased: 0, eraseFailures: 1, propertiesErased: 1 });
    expect(JSON.stringify(f.log.lines)).not.toMatch(/acc-a|NRT-/);
  });
});
