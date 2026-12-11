import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountStore, PersonalDataDeps } from '../../src/ports';
import { fakeDeps } from '../fakes';

const holder = vi.hoisted(() => ({
  current: null as unknown as { fakes: ReturnType<typeof fakeDeps>; pd: PersonalDataDeps },
}));
vi.mock('../../src/infra/deps', () => ({
  forgeDeps: () => holder.current.fakes.deps,
  personalDataDeps: () => holder.current.pd,
}));

const { personalDataTrigger } = await import('../../src/handlers/personal-data');

function setup(accounts: AccountStore) {
  const fakes = fakeDeps();
  const pd: PersonalDataDeps = {
    accounts,
    reporter: { report: async () => [] },
    properties: {
      determinationAsApp: async () => null,
      setDeterminationAsApp: async () => true,
    },
    state: fakes.personalData,
    settings: fakes.settings,
    health: fakes.health,
    ids: fakes.deps.ids,
    clock: fakes.deps.clock,
    log: fakes.log,
  };
  holder.current = { fakes, pd };
  return fakes;
}

const store = (accounts: AccountStore['accounts']): AccountStore => ({
  accounts,
  determinationRows: async () => [],
  eraseDetermination: async () => 0,
  eraseOthers: async () => 0,
});

describe('personalDataTrigger (the daily scheduled trigger)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('runs the report and the erasure, and logs their counts', async () => {
    const fakes = setup(
      store(async () => [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }]),
    );
    await personalDataTrigger();
    expect(fakes.log.lines.map((l) => l.message)).toEqual([
      'personal data reported',
      'personal data erasure',
    ]);
    expect(fakes.personalData.last?.reportedAt).toBe(fakes.deps.clock().toISOString());
  });

  it('catches a storage failure, records its kind for Health and logs no account', async () => {
    const fakes = setup(
      store(async () => {
        throw new Error('acc-a is not readable');
      }),
    );
    await expect(personalDataTrigger()).resolves.toBeUndefined();
    expect(fakes.health.errors).toEqual([
      expect.objectContaining({ source: 'personalData', kind: 'Error' }),
    ]);
    expect(fakes.log.lines.at(-1)).toEqual({
      level: 'warn',
      message: 'personal data run failed',
      data: { error: 'Error' },
    });
    expect(JSON.stringify(fakes.log.lines)).not.toContain('acc-a');
  });
});
