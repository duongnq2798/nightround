import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KVS_KEYS, KvsMarks } from '../../src/infra/kvs';
import { FakeKvs } from './fake-kvs';

const holder = vi.hoisted(() => ({ fake: undefined as unknown as { batchGet: unknown } }));
vi.mock('@forge/kvs', () => ({
  kvs: { batchGet: (items: unknown) => (holder.fake.batchGet as (i: unknown) => unknown)(items) },
  WhereConditions: {},
}));

let fake: FakeKvs;
beforeEach(() => {
  fake = new FakeKvs();
  holder.fake = fake;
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
