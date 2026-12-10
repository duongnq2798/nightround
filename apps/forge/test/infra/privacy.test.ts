import { describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@forge/api', () => ({ privacy: { reportPersonalData: report } }));

const { forgeAccountReporter } = await import('../../src/infra/privacy');

describe('forgeAccountReporter', () => {
  it('passes the accounts to privacy.reportPersonalData and returns its answer', async () => {
    report.mockResolvedValueOnce([{ accountId: 'acc-a', status: 'closed' }]);
    const answer = await forgeAccountReporter.report([
      { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
    ]);
    expect(report).toHaveBeenCalledWith([
      { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
    ]);
    expect(answer).toEqual([{ accountId: 'acc-a', status: 'closed' }]);
  });

  it('lets the rejected Response through, so the service reads its status', async () => {
    report.mockRejectedValueOnce({ status: 429 });
    await expect(forgeAccountReporter.report([])).rejects.toEqual({ status: 429 });
  });
});
