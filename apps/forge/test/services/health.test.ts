import { describe, expect, it } from 'vitest';
import { RateLimitError, UserError } from '../../src/services/errors';
import { noteError, noteTriage, noteTriageCounts } from '../../src/services/health';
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
