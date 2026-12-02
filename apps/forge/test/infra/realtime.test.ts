import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgeRealtime } from '../../src/infra/realtime';
import { REALTIME_CHANNEL } from '../../src/keys';
import type { ScanProgress } from '../../src/ports';
import { MemoryLog } from '../fakes';

const published = vi.hoisted(() => ({
  calls: [] as [string, unknown][],
  answer: (): unknown => ({ eventId: 'ev-1', eventTimestamp: '1' }),
}));
vi.mock('@forge/realtime', () => ({
  publishGlobal: async (channel: string, payload: unknown) => {
    published.calls.push([channel, payload]);
    return published.answer();
  },
}));

const progress: ScanProgress = {
  scanId: 'scan-1',
  seq: 3,
  status: 'running',
  total: 412,
  reviewed: 180,
  evaluated: 2,
  candidates: 5,
  held: 1,
  skipped: 2,
};

beforeEach(() => {
  published.calls = [];
  published.answer = () => ({ eventId: 'ev-1', eventTimestamp: '1' });
});

describe('ForgeRealtime', () => {
  it('publishes counts and the scan ID only, on the global channel', async () => {
    const log = new MemoryLog();
    // A row with more in it must still publish only the progress fields (spec §4.5).
    await new ForgeRealtime(log).publish({ ...progress, projectKey: 'CORV' } as ScanProgress);
    expect(published.calls).toEqual([[REALTIME_CHANNEL, progress]]);
    expect(log.lines).toEqual([]);
  });

  it('logs and ignores a publish Forge refused or that threw', async () => {
    const log = new MemoryLog();
    published.answer = () => ({
      eventId: null,
      eventTimestamp: null,
      errors: [{ message: 'RATE_LIMIT_EXCEEDED' }],
    });
    await new ForgeRealtime(log).publish(progress);
    published.answer = () => {
      throw new Error('Forge runtime not found.');
    };
    await new ForgeRealtime(log).publish(progress);
    expect(log.lines).toEqual([
      {
        level: 'warn',
        message: 'scan progress not published',
        data: { scanId: 'scan-1', error: 'RATE_LIMIT_EXCEEDED' },
      },
      {
        level: 'warn',
        message: 'scan progress not published',
        data: { scanId: 'scan-1', error: 'Forge runtime not found.' },
      },
    ]);
  });
});
