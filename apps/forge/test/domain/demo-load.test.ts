import { DeterminationRecordSchema } from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { corvaneDataset } from '../../src/domain/demo/dataset';
import {
  batchSlice,
  DEMO_BATCH,
  demoBatches,
  pickDoneTransition,
  seededRecord,
} from '../../src/domain/demo-load';
import type { TransitionOption } from '../../src/domain/safety-net';

const dataset = corvaneDataset();
const NOW = new Date('2026-12-01T03:00:00.000Z');
const option = (name: string, toCategory: string): TransitionOption => ({
  id: name,
  name,
  toName: name,
  toCategory,
});

describe('batches', () => {
  it('cuts 418 requests into 21 batches of 20, the last of 18', () => {
    expect(dataset).toHaveLength(418);
    expect(demoBatches(dataset.length)).toBe(21);
    expect(batchSlice(dataset, 1)).toHaveLength(DEMO_BATCH);
    expect(batchSlice(dataset, 20)).toHaveLength(20);
    expect(batchSlice(dataset, 21)).toHaveLength(18);
  });

  it('keeps load order and covers every request once', () => {
    const all = Array.from({ length: 21 }, (_, i) => batchSlice(dataset, i + 1)).flat();
    expect(all.map((t) => t.seedId)).toEqual(dataset.map((t) => t.seedId));
  });

  it('gives nothing for a batch outside 1 to 21', () => {
    expect(batchSlice(dataset, 0)).toEqual([]);
    expect(batchSlice(dataset, 22)).toEqual([]);
    expect(batchSlice(dataset, 1.5)).toEqual([]);
  });
});

describe('pickDoneTransition', () => {
  it('prefers Resolve over Cancel request, whatever the order', () => {
    const resolve = option('Resolve this issue', 'done');
    const cancel = option('Cancel request', 'done');
    expect(pickDoneTransition([cancel, resolve])).toBe(resolve);
    expect(pickDoneTransition([resolve, cancel])).toBe(resolve);
  });

  it('takes Cancel when it is the only way to Done, and null when none leads there', () => {
    const cancel = option('Cancel request', 'done');
    expect(pickDoneTransition([option('Start work', 'indeterminate'), cancel])).toBe(cancel);
    expect(pickDoneTransition([option('Start work', 'indeterminate')])).toBeNull();
    expect(pickDoneTransition([])).toBeNull();
  });
});

describe('seededRecord', () => {
  const ticket = dataset.find((t) => t.role === 'determined');
  if (!ticket?.determination) throw new Error('no determined request in the dataset');
  const back = ticket.determination.dayZeroDaysAgo;
  const ctx = { id: 'rec-1', decidedBy: 'acc-admin', now: NOW };

  it('is a valid reviewer-path complaint dated from the load day', () => {
    const record = seededRecord(ticket, 'CORV-9', ctx);
    expect(DeterminationRecordSchema.safeParse(record).success).toBe(true);
    expect(record).toMatchObject({
      issueKey: 'CORV-9',
      outcome: 'COMPLAINT',
      path: 'reviewer',
      triageMode: 'hybrid',
      decidedBy: 'acc-admin',
      supersedesId: null,
      allegationQuote: ticket.determination?.allegationQuote,
    });
    expect(record.dayZero).toBe(
      new Date(NOW.getTime() - back * 86_400_000).toISOString().slice(0, 10),
    );
    expect(Date.parse(record.decidedAt)).toBe(NOW.getTime() - Math.max(0, back - 1) * 86_400_000);
  });

  it('flags a malfunction complaint for reportability and hashes the same every time', () => {
    const a = seededRecord(ticket, 'CORV-9', ctx);
    const b = seededRecord(ticket, 'CORV-9', ctx);
    expect(a.reportabilityFlag).toBe(true);
    expect(determinationHash(a)).toBe(determinationHash(b));
    expect(determinationHash(a)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a request that carries no determination', () => {
    const routine = dataset.find((t) => t.role === 'routine');
    if (!routine) throw new Error('no routine request');
    expect(() => seededRecord(routine, 'CORV-1', ctx)).toThrow('no determination');
  });
});
