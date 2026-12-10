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
    settings: fakes.settings,
    clock: fakes.deps.clock,
    log: fakes.log,
  };
  holder.current = { fakes, pd };
  return fakes;
}

describe('personalDataTrigger (the weekly scheduled trigger)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('runs the report and logs its counts', async () => {
    const fakes = setup({
      accounts: async () => [{ accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' }],
      determinationIssues: async () => [],
      erase: async () => 0,
    });
    await personalDataTrigger();
    expect(fakes.log.lines.at(-1)).toMatchObject({
      level: 'info',
      message: 'personal data reported',
    });
  });

  it('catches a storage failure, records its kind for Health and logs no account', async () => {
    const fakes = setup({
      accounts: async () => {
        throw new Error('acc-a is not readable');
      },
      determinationIssues: async () => [],
      erase: async () => 0,
    });
    await expect(personalDataTrigger()).resolves.toBeUndefined();
    expect(fakes.health.errors).toEqual([
      expect.objectContaining({ source: 'personalData', kind: 'Error' }),
    ]);
    expect(fakes.log.lines.at(-1)).toEqual({
      level: 'warn',
      message: 'personal data report failed',
      data: { error: 'Error' },
    });
    expect(JSON.stringify(fakes.log.lines)).not.toContain('acc-a');
  });
});
