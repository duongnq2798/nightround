import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KVS_KEYS, KvsMarks, KvsPersonalData } from '../../src/infra/kvs';
import { FakeKvs } from './fake-kvs';

const holder = vi.hoisted(() => ({ fake: undefined as unknown as FakeKvs }));
vi.mock('@forge/kvs', () => ({
  kvs: {
    batchGet: (items: { key: string }[]) => holder.fake.batchGet(items),
    batchDelete: (items: { key: string }[]) => holder.fake.batchDelete(items),
    get: async (key: string) => holder.fake.store.get(key),
    set: (key: string, value: unknown) => holder.fake.set(key, value),
    delete: (key: string) => holder.fake.delete(key),
    query: () => holder.fake.query(),
  },
  WhereConditions: { beginsWith: (prefix: string) => ({ beginsWith: prefix }) },
}));

let fake: FakeKvs;
beforeEach(() => {
  fake = new FakeKvs();
  holder.fake = fake;
});

describe('KvsPersonalData (personal data run state)', () => {
  it('keeps the last report and the erasure work list under their own keys', async () => {
    const store = new KvsPersonalData();
    expect(await store.lastReport()).toEqual({ value: null, unreadable: false });
    expect(await store.erasure()).toEqual({
      value: { accounts: [], unreachableProperties: 0, reviewersEmptiedAt: null },
      unreadable: false,
    });
    const report = {
      reportedAt: '2026-12-11T00:00:00.000Z',
      attemptedAt: '2026-12-11T00:00:00.000Z',
      result: { accounts: 3, reported: 3, closed: 1, updated: 0, failedBatches: 0, status: null },
      cycle: null,
    };
    await store.saveLastReport(report);
    const state = {
      accounts: [
        {
          accountId: 'acc-a',
          firstSeen: '2026-12-11T00:00:00.000Z',
          blockedSince: null,
          blockedCount: 0,
        },
      ],
      unreachableProperties: 2,
      reviewersEmptiedAt: null,
    };
    await store.saveErasure(state);
    expect(fake.store.get('personal-data:last-report')).toEqual(report);
    expect(fake.store.get('personal-data:pending-erasure')).toEqual(state);
    expect(await store.lastReport()).toEqual({ value: report, unreadable: false });
    expect(await store.erasure()).toEqual({ value: state, unreadable: false });
  });

  it('N6: tells a value that does not fit its shape apart from a missing one', async () => {
    const store = new KvsPersonalData();
    fake.store.set('personal-data:last-report', { reportedAt: 7 });
    fake.store.set('personal-data:pending-erasure', { accounts: 'broken' });
    expect(await store.lastReport()).toMatchObject({ value: null, unreadable: true });
    expect(await store.erasure()).toMatchObject({ unreadable: true });
  });
});

describe('KvsMarks.demoDone', () => {
  const ids = ['s1', 's2', 's3'];

  it('returns an empty set when no demo-done key exists', async () => {
    expect(await new KvsMarks().demoDone(ids)).toEqual(new Set());
  });

  it('returns exactly the seeds whose key is set', async () => {
    fake.store.set(KVS_KEYS.demoDone('s1'), true);
    fake.store.set(KVS_KEYS.demoDone('s3'), true);
    expect(await new KvsMarks().demoDone(ids)).toEqual(new Set(['s1', 's3']));
  });

  it('reads more than one batch of 25', async () => {
    const many = Array.from({ length: 60 }, (_, i) => `m${i}`);
    fake.store.set(KVS_KEYS.demoDone('m59'), true);
    expect(await new KvsMarks().demoDone(many)).toEqual(new Set(['m59']));
  });

  it('still throws for another failure code and names it', async () => {
    fake.failing.set(KVS_KEYS.demoDone('s2'), 'INTERNAL_SERVER_ERROR');
    await expect(new KvsMarks().demoDone(ids)).rejects.toThrow(
      'kvs batchGet demo-done failed: INTERNAL_SERVER_ERROR',
    );
  });
});

describe('KvsMarks batch-done marks (P5)', () => {
  it('names the key demo-batch-done:<n>', () => {
    expect(KVS_KEYS.batchDone(7)).toBe('demo-batch-done:7');
  });

  it('sets a mark and reads all 21 back with one batchGet', async () => {
    const marks = new KvsMarks();
    await marks.setBatchDone(3);
    await marks.setBatchDone(21);
    expect(fake.store.get('demo-batch-done:3')).toBe(true);
    expect(await marks.batchesDone(21)).toEqual(new Set([3, 21]));
    expect(fake.batchGets).toHaveLength(1);
    expect(fake.batchGets[0]).toHaveLength(21);
  });

  it('throws for a failure other than a missing key', async () => {
    fake.failing.set(KVS_KEYS.batchDone(2), 'INTERNAL_SERVER_ERROR');
    await expect(new KvsMarks().batchesDone(21)).rejects.toThrow(
      'kvs batchGet demo-batch-done failed: INTERNAL_SERVER_ERROR',
    );
  });

  it('Remove demo data deletes the batch-done marks with the pending ones', async () => {
    fake.store.set(KVS_KEYS.batchDone(1), true);
    fake.store.set(KVS_KEYS.batchDone(12), true);
    fake.store.set(KVS_KEYS.batchPending(4), true);
    fake.store.set('settings', { kept: true });
    await new KvsMarks().clearProject('CORV');
    expect([...fake.store.keys()]).toEqual(['settings']);
  });
});
