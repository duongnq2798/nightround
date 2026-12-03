import { describe, expect, it } from 'vitest';
import type { WizardState } from '../../src/api-types';
import {
  type BatchReply,
  type LoadEvent,
  MAX_SLOWDOWNS,
  resumeDemoLoad,
  runDemoLoad,
  SlowdownWaits,
} from '../../static/app/src/admin/demo-loader';
import { DEMO_PARALLEL, RESUME_DELAY_MS } from '../../static/app/src/admin/wizard-labels';

const TOTAL = 418;
const BATCHES = 21;
const ALL = Array.from({ length: BATCHES }, (_, i) => i + 1);
const size = (batch: number) => Math.min(20, TOTAL - (batch - 1) * 20);
const sum = (batches: number[]) => batches.reduce((n, b) => n + size(b), 0);
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function finished(doneBatches = ALL): WizardState {
  return {
    demoProject: { key: 'CORV', exists: true, protected: true },
    demo: {
      loaded: sum(doneBatches),
      total: TOTAL,
      doneBatches,
      finishedAt: '2026-12-01T10:04:00.000Z',
      seeding: false,
    },
    devices: { registry: null, reason: null },
    gate: null,
    mcp: { appId: 'app-1', environment: 'development' },
  };
}

const from = (doneBatches: number[] = []) => ({
  loaded: sum(doneBatches),
  total: TOTAL,
  doneBatches,
});

/**
 * A fake service: each batch takes a tick, so batches overlap; scripted slow-downs and failures.
 * `log` records when each call starts and settles.
 */
function fakeService(script: Record<number, (BatchReply['retryAfter'] | Error)[]> = {}) {
  const calls: string[] = [];
  const log: string[] = [];
  const slept: number[] = [];
  const events: LoadEvent[] = [];
  const done = new Set<number>();
  let inFlight = 0;
  let maxInFlight = 0;
  let state: WizardState = {
    ...finished([]),
    demo: { ...finished([]).demo, finishedAt: null },
  };
  const service = {
    calls,
    log,
    slept,
    events,
    done,
    maxInFlight: () => maxInFlight,
    /** Called after each batch that ran. */
    afterBatch: () => {},
    setDone: (batches: number[]) => {
      for (const b of batches) done.add(b);
      state = { ...state, demo: { ...state.demo, doneBatches: batches, loaded: sum(batches) } };
    },
    ports: {
      loadBatch: async (batch: number): Promise<BatchReply> => {
        calls.push(`batch ${batch}`);
        log.push(`start ${batch}`);
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await tick();
        inFlight -= 1;
        const next = script[batch]?.shift();
        if (next instanceof Error) {
          log.push(`fail ${batch}`);
          throw next;
        }
        log.push(`end ${batch}`);
        if (typeof next === 'number') {
          return { batch, batches: BATCHES, created: 0, skipped: 0, retryAfter: next };
        }
        done.add(batch);
        service.afterBatch();
        return { batch, batches: BATCHES, created: size(batch), skipped: 0, retryAfter: null };
      },
      finish: async () => {
        calls.push('finish');
        const doneBatches = [...done].sort((a, b) => a - b);
        state = {
          ...state,
          demo: {
            ...state.demo,
            doneBatches,
            loaded: sum(doneBatches),
            finishedAt: '2026-12-01T10:04:00.000Z',
          },
        };
        return state;
      },
      readState: async () => {
        calls.push('read');
        return state;
      },
      sleep: async (ms: number) => {
        slept.push(ms);
      },
      onEvent: (event: LoadEvent) => events.push(event),
    },
  };
  return service;
}

const batchCalls = (calls: string[]) => calls.filter((c) => c.startsWith('batch '));

describe('runDemoLoad (P5: up to DEMO_PARALLEL batches at once)', () => {
  it('runs three at a time', () => {
    expect(DEMO_PARALLEL).toBe(3);
  });

  it('P5: runs at most 3 batches at once and reports progress as batches finish', async () => {
    const service = fakeService();
    const result = await runDemoLoad(from(), service.ports);
    expect(service.maxInFlight()).toBe(3);
    expect(batchCalls(service.calls)).toEqual(ALL.map((b) => `batch ${b}`));
    expect(service.calls.filter((c) => c === 'finish')).toHaveLength(1);
    expect(service.calls.at(-1)).toBe('finish');
    expect(service.events.at(-1)).toEqual({ kind: 'finishing' });
    expect(result.demo.finishedAt).not.toBeNull();
  });

  it('reports progress as the requests in done batches, ending at the total', async () => {
    const service = fakeService();
    await runDemoLoad(from(), service.ports);
    const progress = service.events.filter((e) => e.kind === 'progress');
    expect(progress).toHaveLength(BATCHES + 1);
    expect(progress[0]).toEqual({ kind: 'progress', loaded: 0, total: TOTAL });
    expect(progress[7]).toEqual({ kind: 'progress', loaded: 140, total: TOTAL });
    expect(progress.at(-1)).toEqual({ kind: 'progress', loaded: TOTAL, total: TOTAL });
  });

  it('counts the short last batch as 18, whichever order the batches finish in', async () => {
    const service = fakeService();
    await runDemoLoad(from([21]), service.ports);
    const progress = service.events.filter((e) => e.kind === 'progress');
    expect(progress[0]).toEqual({ kind: 'progress', loaded: 18, total: TOTAL });
    expect(progress[1]).toEqual({ kind: 'progress', loaded: 38, total: TOTAL });
    expect(batchCalls(service.calls)).not.toContain('batch 21');
    expect(progress.at(-1)).toEqual({ kind: 'progress', loaded: TOTAL, total: TOTAL });
  });

  it('starts the last batch alone, after every other batch ended, so its requests get the highest keys', async () => {
    // Jira numbers requests as they are created; the dataset puts the main demo request last,
    // and the judge guide names it by key (CORV-418).
    const service = fakeService();
    await runDemoLoad(from(), service.ports);
    const startLast = service.log.indexOf(`start ${BATCHES}`);
    for (const b of ALL.slice(0, -1)) {
      expect(service.log.indexOf(`end ${b}`)).toBeLessThan(startLast);
    }
    expect(service.log.at(-1)).toBe(`end ${BATCHES}`);
  });

  it('on a resume, still runs the last batch only after the gaps before it', async () => {
    const service = fakeService();
    await runDemoLoad(from([1, 2, 3, 19]), service.ports);
    const startLast = service.log.indexOf(`start ${BATCHES}`);
    expect(service.log.indexOf('end 20')).toBeLessThan(startLast);
    expect(service.log.indexOf('end 4')).toBeLessThan(startLast);
  });

  it('a failure before the last batch stops the load without starting it', async () => {
    const service = fakeService({ 20: [new Error('Jira said no')] });
    await expect(runDemoLoad(from(), service.ports)).rejects.toThrow('Jira said no');
    expect(batchCalls(service.calls)).not.toContain(`batch ${BATCHES}`);
  });

  it('runs only the batches without a done mark, gaps included', async () => {
    const service = fakeService();
    await runDemoLoad(from([1, 2, 4, 7]), service.ports);
    expect(batchCalls(service.calls)).toEqual(
      ALL.filter((b) => ![1, 2, 4, 7].includes(b)).map((b) => `batch ${b}`),
    );
  });

  it('only finishes when every batch is already done', async () => {
    const service = fakeService();
    await runDemoLoad(from(ALL), service.ports);
    expect(service.calls).toEqual(['finish']);
  });

  it('runs one at a time, in order, at a parallelism of 1', async () => {
    const service = fakeService({ 3: [3] });
    await runDemoLoad(from(), service.ports, 1);
    expect(service.maxInFlight()).toBe(1);
    expect(batchCalls(service.calls).slice(0, 5)).toEqual([
      'batch 1',
      'batch 2',
      'batch 3',
      'batch 3',
      'batch 4',
    ]);
    expect(service.calls.at(-1)).toBe('finish');
    expect(service.events.at(-1)).toEqual({ kind: 'finishing' });
  });
});

describe('runDemoLoad (retryAfter and errors)', () => {
  it('a slow-down on one batch waits and retries that batch while the others go on', async () => {
    const service = fakeService({ 3: [3] });
    // The countdown holds until every other batch before the last is done.
    let release!: () => void;
    const others = new Promise<void>((resolve) => {
      release = resolve;
    });
    service.afterBatch = () => {
      if (service.done.size === BATCHES - 2) release();
    };
    service.ports.sleep = async (ms: number) => {
      service.slept.push(ms);
      await others;
    };
    await runDemoLoad(from(), service.ports);
    const calls = batchCalls(service.calls);
    expect(calls.filter((c) => c === 'batch 3')).toHaveLength(2);
    // Every other batch before the last ran while batch 3 waited; then batch 3's retry, then the
    // last batch alone.
    expect(calls.slice(-2)).toEqual(['batch 3', `batch ${BATCHES}`]);
    expect(new Set(calls)).toEqual(new Set(ALL.map((b) => `batch ${b}`)));
    expect(service.slept).toEqual([1000, 1000, 1000]);
    expect(service.events.filter((e) => e.kind === 'slowdown')).toEqual([
      { kind: 'slowdown', batch: 3, seconds: 3 },
      { kind: 'slowdown', batch: 3, seconds: 2 },
      { kind: 'slowdown', batch: 3, seconds: 1 },
    ]);
    expect(service.events.filter((e) => e.kind === 'retrying')).toEqual([
      { kind: 'retrying', batch: 3 },
    ]);
    expect(service.calls.at(-1)).toBe('finish');
  });

  it('the first error stops new batches and is thrown after the ones in flight settle', async () => {
    const service = fakeService({ 5: [new Error('Jira created 3 of 20 requests')] });
    await expect(runDemoLoad(from(), service.ports)).rejects.toThrow(
      'Jira created 3 of 20 requests',
    );
    const failedAt = service.log.indexOf('fail 5');
    expect(failedAt).toBeGreaterThan(-1);
    // No batch starts after the error, and every batch that started has settled.
    expect(service.log.slice(failedAt).filter((l) => l.startsWith('start'))).toEqual([]);
    const started = service.log.filter((l) => l.startsWith('start')).map((l) => l.slice(6));
    const settled = service.log.filter((l) => !l.startsWith('start')).map((l) => l.split(' ')[1]);
    expect(new Set(settled)).toEqual(new Set(started));
    expect(started.length).toBeGreaterThan(5);
    expect(service.calls).not.toContain('finish');
  });

  it('a batch in its slow-down countdown does not call again once another batch failed', async () => {
    const service = fakeService({ 1: [2], 2: [new Error('HTTP 500')] });
    // The countdown takes real ticks, so batch 2 fails while batch 1 waits.
    service.ports.sleep = async (ms: number) => {
      service.slept.push(ms);
      await tick();
    };
    await expect(runDemoLoad(from(), service.ports)).rejects.toThrow('HTTP 500');
    expect(batchCalls(service.calls).filter((c) => c === 'batch 1')).toHaveLength(1);
  });

  it('gives up after repeated slow-downs on one batch, so a stuck load cannot keep triage muted', async () => {
    const service = fakeService({ 2: Array.from({ length: MAX_SLOWDOWNS + 1 }, () => 1) });
    await expect(runDemoLoad(from(), service.ports)).rejects.toThrow(
      'Jira kept asking us to slow down. Wait a few minutes, then resume.',
    );
    expect(service.calls.filter((c) => c === 'batch 2')).toHaveLength(MAX_SLOWDOWNS + 1);
    expect(service.calls).not.toContain('finish');
  });

  it('counts the slow-down budget per batch, not over the whole load', async () => {
    const service = fakeService({
      2: Array.from({ length: MAX_SLOWDOWNS }, () => 1),
      3: Array.from({ length: MAX_SLOWDOWNS }, () => 1),
    });
    await runDemoLoad(from(), service.ports);
    expect(service.calls.filter((c) => c === 'batch 2')).toHaveLength(MAX_SLOWDOWNS + 1);
    expect(service.calls.filter((c) => c === 'batch 3')).toHaveLength(MAX_SLOWDOWNS + 1);
    expect(service.calls.at(-1)).toBe('finish');
  });
});

describe('resumeDemoLoad (ruling 2: Resume waits, then reruns the batches left)', () => {
  it('waits at least 3 s before anything else, reads the true state, and reruns from there', async () => {
    const service = fakeService();
    service.setDone([1, 2, 3, 4]);
    await resumeDemoLoad(service.ports);
    expect(RESUME_DELAY_MS).toBeGreaterThanOrEqual(3000);
    expect(service.slept[0]).toBe(RESUME_DELAY_MS);
    expect(service.calls.slice(0, 2)).toEqual(['read', 'batch 5']);
    expect(service.events[0]).toEqual({ kind: 'resuming' });
    expect(service.events[1]).toEqual({ kind: 'progress', loaded: 80, total: TOTAL });
  });

  it('reruns only the batches a stopped parallel load left behind', async () => {
    const service = fakeService();
    service.setDone([1, 2, 3, 5, 6]);
    await resumeDemoLoad(service.ports);
    expect(batchCalls(service.calls)).toEqual(
      ALL.filter((b) => ![1, 2, 3, 5, 6].includes(b)).map((b) => `batch ${b}`),
    );
    expect(service.calls.at(-1)).toBe('finish');
  });

  it('returns a finished load as it is', async () => {
    const service = fakeService();
    await service.ports.finish();
    service.calls.length = 0;
    const result = await resumeDemoLoad(service.ports);
    expect(service.calls).toEqual(['read']);
    expect(result.demo.finishedAt).not.toBeNull();
  });
});

describe('SlowdownWaits (two batches slowing down at once)', () => {
  it('shows the longest remaining wait, not the last event, and says the first entry once', () => {
    const waits = new SlowdownWaits();
    expect(waits.apply({ kind: 'slowdown', batch: 2, seconds: 5 })).toEqual({
      seconds: 5,
      entered: true,
    });
    // Batch 7 starts a shorter countdown: the line keeps the longer wait and does not re-announce.
    expect(waits.apply({ kind: 'slowdown', batch: 7, seconds: 3 })).toEqual({
      seconds: 5,
      entered: false,
    });
    expect(waits.apply({ kind: 'slowdown', batch: 2, seconds: 4 })).toEqual({
      seconds: 4,
      entered: false,
    });
    expect(waits.apply({ kind: 'slowdown', batch: 7, seconds: 2 })).toEqual({
      seconds: 4,
      entered: false,
    });
    expect(waiting(waits.apply({ kind: 'retrying', batch: 2 }))).toBe(2);
    expect(waits.active).toBe(true);
    expect(waiting(waits.apply({ kind: 'retrying', batch: 7 }))).toBeNull();
    expect(waits.active).toBe(false);
    // A later slow-down is a new entry.
    expect(waits.apply({ kind: 'slowdown', batch: 9, seconds: 1 })).toEqual({
      seconds: 1,
      entered: true,
    });
  });
});

const waiting = (r: { seconds: number } | null) => (r ? r.seconds : null);
