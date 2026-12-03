import { describe, expect, it } from 'vitest';
import type { WizardState } from '../../src/api-types';
import {
  type BatchReply,
  type LoadEvent,
  MAX_SLOWDOWNS,
  resumeDemoLoad,
  runDemoLoad,
} from '../../static/app/src/admin/demo-loader';
import { RESUME_DELAY_MS } from '../../static/app/src/admin/wizard-labels';

const TOTAL = 418;
const BATCHES = 21;

function finished(loaded = TOTAL): WizardState {
  return {
    demoProject: { key: 'CORV', exists: true, protected: true },
    demo: { loaded, total: TOTAL, finishedAt: '2026-12-01T10:04:00.000Z', seeding: false },
    devices: { registry: null, reason: null },
    gate: null,
    mcp: { appId: 'app-1', environment: 'development' },
  };
}

/** A fake service: answers batches in order, with scripted slow-downs and failures. */
function fakeService(script: Record<number, (BatchReply['retryAfter'] | Error)[]> = {}) {
  const calls: string[] = [];
  const slept: number[] = [];
  const events: LoadEvent[] = [];
  let state: WizardState = { ...finished(0), demo: { ...finished(0).demo, finishedAt: null } };
  const ports = {
    loadBatch: async (batch: number): Promise<BatchReply> => {
      calls.push(`batch ${batch}`);
      const next = script[batch]?.shift();
      if (next instanceof Error) throw next;
      if (typeof next === 'number') {
        return { batch, batches: BATCHES, created: 0, skipped: 0, retryAfter: next };
      }
      const loaded = Math.min(TOTAL, batch * 20);
      state = { ...state, demo: { ...state.demo, loaded } };
      return { batch, batches: BATCHES, created: 20, skipped: 0, retryAfter: null };
    },
    finish: async () => {
      calls.push('finish');
      state = { ...state, demo: { ...state.demo, finishedAt: '2026-12-01T10:04:00.000Z' } };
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
  };
  return { ports, calls, slept, events, setLoaded: (n: number) => (state.demo.loaded = n) };
}

describe('runDemoLoad (ruling 1: batches 1 to 21, in order)', () => {
  it('loads every batch in order, then finishes once', async () => {
    const service = fakeService();
    const result = await runDemoLoad({ loaded: 0, total: TOTAL }, service.ports);
    expect(service.calls).toEqual([
      ...Array.from({ length: BATCHES }, (_, i) => `batch ${i + 1}`),
      'finish',
    ]);
    expect(result.demo.finishedAt).not.toBeNull();
  });

  it('reports progress in requests, ending at the total', async () => {
    const service = fakeService();
    await runDemoLoad({ loaded: 0, total: TOTAL }, service.ports);
    const progress = service.events.filter((e) => e.kind === 'progress');
    expect(progress[0]).toEqual({ kind: 'progress', loaded: 0, total: TOTAL });
    expect(progress[7]).toEqual({ kind: 'progress', loaded: 140, total: TOTAL });
    expect(progress.at(-1)).toEqual({ kind: 'progress', loaded: TOTAL, total: TOTAL });
    expect(service.events.at(-1)).toEqual({ kind: 'finishing' });
  });

  it('starts from the batch after what is already loaded', async () => {
    const service = fakeService();
    await runDemoLoad({ loaded: 140, total: TOTAL }, service.ports);
    expect(service.calls[0]).toBe('batch 8');
  });

  it('only finishes when every request is already loaded', async () => {
    const service = fakeService();
    await runDemoLoad({ loaded: TOTAL, total: TOTAL }, service.ports);
    expect(service.calls).toEqual(['finish']);
  });
});

describe('runDemoLoad (ruling 2: retryAfter and errors)', () => {
  it('waits the seconds Jira asked for, counting down, then calls the same batch again', async () => {
    const service = fakeService({ 3: [3] });
    await runDemoLoad({ loaded: 0, total: TOTAL }, service.ports);
    expect(service.calls.slice(0, 5)).toEqual([
      'batch 1',
      'batch 2',
      'batch 3',
      'batch 3',
      'batch 4',
    ]);
    expect(service.slept).toEqual([1000, 1000, 1000]);
    expect(service.events.filter((e) => e.kind === 'slowdown')).toEqual([
      { kind: 'slowdown', seconds: 3 },
      { kind: 'slowdown', seconds: 2 },
      { kind: 'slowdown', seconds: 1 },
    ]);
  });

  it('stops on an error, without finishing, and throws the service message', async () => {
    const service = fakeService({ 5: [new Error('Jira created 3 of 20 requests')] });
    await expect(runDemoLoad({ loaded: 0, total: TOTAL }, service.ports)).rejects.toThrow(
      'Jira created 3 of 20 requests',
    );
    expect(service.calls.at(-1)).toBe('batch 5');
    expect(service.calls).not.toContain('finish');
  });

  it('gives up after repeated slow-downs on one batch, so a stuck load cannot keep triage muted', async () => {
    const service = fakeService({ 2: Array.from({ length: MAX_SLOWDOWNS + 1 }, () => 1) });
    await expect(runDemoLoad({ loaded: 0, total: TOTAL }, service.ports)).rejects.toThrow(
      'Jira kept asking us to slow down. Wait a few minutes, then resume.',
    );
    expect(service.calls.filter((c) => c === 'batch 2')).toHaveLength(MAX_SLOWDOWNS + 1);
  });
});

describe('resumeDemoLoad (ruling 2: Resume waits, then reruns the failed batch)', () => {
  it('waits at least 3 s before anything else, reads the true state, and reruns from there', async () => {
    const service = fakeService();
    service.setLoaded(80);
    await resumeDemoLoad(service.ports);
    expect(RESUME_DELAY_MS).toBeGreaterThanOrEqual(3000);
    expect(service.slept[0]).toBe(RESUME_DELAY_MS);
    expect(service.calls.slice(0, 2)).toEqual(['read', 'batch 5']);
    expect(service.events[0]).toEqual({ kind: 'resuming' });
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
