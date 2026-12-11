import { describe, expect, it } from 'vitest';
import { RateLimitError, UserError } from '../../src/services/errors';
import {
  getHealth,
  noteError,
  noteKind,
  noteTriage,
  noteTriageCounts,
} from '../../src/services/health';
import { fakeDeps } from '../fakes';

describe('noteTriage', () => {
  it('counts the day, the mode and the fallback', async () => {
    const f = fakeDeps();
    await noteTriage(f.deps, 'live', { mode: 'rules-only', fallbackReason: 'cap', cached: false });
    expect(await f.health.countsSince('2026-11-30')).toEqual([
      { day: '2026-11-30', metric: 'triage.live', n: 1 },
      { day: '2026-11-30', metric: 'triage.live.fallback.cap', n: 1 },
      { day: '2026-11-30', metric: 'triage.live.mode.rules-only', n: 1 },
    ]);
  });
  it('Review Focus 2: a failing store never fails the caller', async () => {
    const f = fakeDeps();
    f.health.count = async () => {
      throw new Error('sql down');
    };
    await expect(
      noteTriage(f.deps, 'live', { mode: 'hybrid', fallbackReason: null, cached: false }),
    ).resolves.toBeUndefined();
    expect(f.log.lines.map((l) => l.message)).toContain('health not recorded');
    expect(JSON.stringify(f.log.lines)).not.toContain('sql down');
  });
});

describe('noteTriageCounts', () => {
  it('writes the increments in one call and never throws', async () => {
    const f = fakeDeps();
    let calls = 0;
    const count = f.health.count.bind(f.health);
    f.health.count = async (day, increments) => {
      calls += 1;
      await count(day, increments);
    };
    await noteTriageCounts(f.deps, { 'triage.night-round': 3, 'triage.night-round.cached': 2 });
    expect(calls).toBe(1);
    expect((await f.health.countsSince('2026-11-30')).map((r) => r.n)).toEqual([3, 2]);
    f.health.count = async () => {
      throw new Error('sql down');
    };
    await expect(noteTriageCounts(f.deps, { a: 1 })).resolves.toBeUndefined();
    await noteTriageCounts(f.deps, {});
  });
});

describe('noteError', () => {
  it('records nothing for a refusal or a rate limit', async () => {
    const f = fakeDeps();
    await noteError(f.deps, 'x', new UserError('no'));
    await noteError(f.deps, 'x', new RateLimitError(5));
    expect(f.health.errors).toEqual([]);
  });
  it('records an error with its source and kind only, and prunes errors over 30 days old', async () => {
    const f = fakeDeps();
    await noteError(f.deps, 'getAdmin', new Error('summary text'));
    expect(f.health.errors).toEqual([
      { id: expect.any(String), at: expect.any(String), source: 'getAdmin', kind: 'Error' },
    ]);
    expect(JSON.stringify(f.health.errors)).not.toContain('summary');
    expect(f.health.prunedBefore).toBe(
      new Date(f.deps.clock().getTime() - 30 * 86_400_000).toISOString(),
    );
  });
  it('never throws when the store fails', async () => {
    const f = fakeDeps();
    f.health.recordError = async () => {
      throw new Error('sql down');
    };
    await expect(noteError(f.deps, 'x', new Error('y'))).resolves.toBeUndefined();
    expect(f.log.lines.map((l) => l.message)).toContain('health not recorded');
  });
});

describe('getHealth', () => {
  const day3 = () => {
    const f = fakeDeps();
    f.time.now = new Date('2026-12-03T09:00:00.000Z');
    return f;
  };
  const scanRow = (n: number, patch: Partial<import('../../src/ports').ScanRow> = {}) => ({
    id: `scan-${n}`,
    projectKey: 'CORV',
    windowDays: 90,
    startedBy: 'acc-1',
    startedAt: `2026-12-01T10:${String(n).padStart(2, '0')}:00.000Z`,
    finishedAt: `2026-12-01T10:${String(n).padStart(2, '0')}:46.500Z`,
    status: 'done' as const,
    issueIds: null,
    cursor: 0,
    total: 10,
    capped: false,
    reviewed: 9,
    evaluated: 0,
    candidates: 3,
    held: 1,
    skipped: 1,
    llmCalls: 5,
    error: null,
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...patch,
  });

  it('is for admins only', async () => {
    const f = day3();
    f.gates.admin = false;
    await expect(getHealth(f.deps)).rejects.toThrow(UserError);
  });

  it('fills the 7 days, oldest first, with zeros where nothing ran', async () => {
    const f = day3();
    await f.usage.add('2026-12-01', { calls: 4, inputTokens: 100, outputTokens: 10 });
    await f.health.count('2026-12-01', {
      'triage.live': 1,
      'triage.live.mode.rules-only': 1,
      'triage.live.fallback.cap': 1,
    });
    const health = await getHealth(f.deps);
    expect(health.days.map((d) => d.day)).toEqual([
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(health.days[4]).toEqual({
      day: '2026-12-01',
      llmCalls: 4,
      inputTokens: 100,
      outputTokens: 10,
      triage: 1,
      rulesOnly: 1,
    });
    expect(health.days[0]).toEqual({
      day: '2026-11-27',
      llmCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      triage: 0,
      rulesOnly: 0,
    });
    expect(health.fallbacks).toEqual([{ reason: 'cap', live: 1, nightRound: 0 }]);
  });

  it('adds live and night round, sorts fallbacks by total then name, and skips none', async () => {
    const f = day3();
    await f.health.count('2026-12-02', {
      'triage.live': 2,
      'triage.night-round': 3,
      'triage.night-round.mode.rules-only': 2,
      'triage.live.fallback.llm-error': 1,
      'triage.night-round.fallback.llm-error': 1,
      'triage.live.fallback.cap': 2,
      'triage.live.fallback.no-llm': 2,
      'triage.live.fallback.none': 9,
      'triage.live.cached': 4,
    });
    const health = await getHealth(f.deps);
    expect(health.days[5]).toMatchObject({ triage: 5, rulesOnly: 2 });
    expect(health.fallbacks).toEqual([
      { reason: 'cap', live: 2, nightRound: 0 },
      { reason: 'llm-error', live: 1, nightRound: 1 },
      { reason: 'no-llm', live: 2, nightRound: 0 },
    ]);
  });

  it("reports today's figures against the caps", async () => {
    const f = day3();
    await f.usage.add('2026-12-03', { calls: 12, inputTokens: 1, outputTokens: 1 });
    await f.usage.addScan('2026-12-03');
    const health = await getHealth(f.deps);
    expect(health.today).toEqual({
      day: '2026-12-03',
      llmCalls: 12,
      llmCap: (await f.settings.settings()).dailyLlmCap,
      rounds: 1,
      roundCap: 3,
    });
  });

  it('F11-1: Possible leaves out the held harm mentions, which candidates include', async () => {
    const f = day3();
    await f.scans.create(scanRow(1, { candidates: 11, held: 4 }));
    const health = await getHealth(f.deps);
    expect(health.scans[0]).toMatchObject({ possible: 7, held: 4 });
    expect(health.scans[0]).not.toHaveProperty('candidates');
  });

  it('lists the 10 newest scans with their seconds, and 20 newest errors', async () => {
    const f = day3();
    for (let n = 0; n < 12; n += 1) await f.scans.create(scanRow(n));
    await f.scans.create(scanRow(20, { finishedAt: null, status: 'running' }));
    for (let n = 0; n < 25; n += 1) {
      await f.health.recordError({
        id: `e${n}`,
        at: `2026-12-02T10:${String(n).padStart(2, '0')}:00.000Z`,
        source: 'getAdmin',
        kind: 'JiraError 403',
      });
    }
    const health = await getHealth(f.deps);
    expect(health.scans).toHaveLength(10);
    expect(health.scans[0]).toMatchObject({ projectKey: 'CORV', status: 'running', seconds: null });
    expect(health.scans[1]).toEqual({
      seq: 12,
      projectKey: 'CORV',
      status: 'done',
      startedAt: '2026-12-01T10:11:00.000Z',
      seconds: 46.5,
      reviewed: 9,
      skipped: 1,
      possible: 2,
      held: 1,
      llmCalls: 5,
    });
    expect(health.errors).toHaveLength(20);
    expect(health.errors[0]).toEqual({
      at: '2026-12-02T10:24:00.000Z',
      source: 'getAdmin',
      kind: 'JiraError 403',
    });
  });
});

describe('noteKind', () => {
  it('records a named kind with its source, cut to 64 characters', async () => {
    const f = fakeDeps();
    await noteKind(f.deps, 'personalData', 'ReportRefused 403');
    await noteKind(f.deps, 'personalData', 'x'.repeat(80));
    expect(f.health.errors.map((e) => [e.source, e.kind])).toEqual([
      ['personalData', 'ReportRefused 403'],
      ['personalData', 'x'.repeat(64)],
    ]);
  });
});

describe('getHealth: personal data (spec 2026-12-11, fix round I3)', () => {
  it('reads nothing yet before the first run', async () => {
    const f = fakeDeps();
    const health = await getHealth(f.deps);
    expect(health.personalData).toEqual({
      reportedAt: null,
      lastAttempt: null,
      waitingAccounts: 0,
      oldestWaitingDays: null,
      waitingRequests: 0,
      unreachableProperties: 0,
      reviewersEmptied: false,
    });
  });

  it('shows the last report, the work list and its age, in counts only', async () => {
    const f = fakeDeps();
    f.time.now = new Date('2026-12-11T00:00:00.000Z');
    f.personalData.last = {
      reportedAt: '2026-12-04T00:00:00.000Z',
      attemptedAt: '2026-12-11T00:00:00.000Z',
      result: { accounts: 9, reported: 0, closed: 0, updated: 0, failedBatches: 1, status: 403 },
      cycle: { startedAt: '2026-12-11T00:00:00.000Z', after: null },
    };
    f.personalData.state = {
      accounts: [
        {
          accountId: 'acc-a',
          firstSeen: '2026-12-01T00:00:00.000Z',
          blockedSince: '2026-12-02T00:00:00.000Z',
          blockedCount: 3,
        },
        {
          accountId: 'acc-b',
          firstSeen: '2026-12-09T00:00:00.000Z',
          blockedSince: null,
          blockedCount: 0,
        },
      ],
      unreachableProperties: 2,
      reviewersEmptiedAt: '2026-12-10T00:00:00.000Z',
    };
    f.settings.value = { ...f.settings.value, reviewers: [] };
    const health = await getHealth(f.deps);
    expect(health.personalData).toEqual({
      reportedAt: '2026-12-04T00:00:00.000Z',
      lastAttempt: {
        at: '2026-12-11T00:00:00.000Z',
        accounts: 9,
        reported: 0,
        closed: 0,
        updated: 0,
        failedBatches: 1,
        status: 403,
      },
      waitingAccounts: 2,
      oldestWaitingDays: 10,
      waitingRequests: 3,
      unreachableProperties: 2,
      reviewersEmptied: true,
    });
    expect(JSON.stringify(health.personalData)).not.toMatch(/acc-|NRT-/);
  });

  it('drops the reviewers notice once an admin names a reviewer again', async () => {
    const f = fakeDeps();
    f.personalData.state = {
      ...f.personalData.state,
      reviewersEmptiedAt: '2026-11-29T00:00:00.000Z',
    };
    expect((await getHealth(f.deps)).personalData.reviewersEmptied).toBe(false);
  });
});
