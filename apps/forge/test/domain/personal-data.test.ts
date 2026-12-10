import { describe, expect, it } from 'vitest';
import {
  addPending,
  batches,
  collectAccounts,
  ERASED_ACCOUNT,
  ERASURE_BUDGET_MS,
  graceOver,
  isReportableAccount,
  type LastReport,
  MAX_PENDING_ACCOUNTS,
  PROPERTY_GRACE_DAYS,
  parseErasureState,
  parseLastReport,
  REPORT_BATCH,
  REPORT_CYCLE_DAYS,
  rejectionStatus,
  reportDue,
} from '../../src/domain/personal-data';

const now = new Date('2026-12-11T10:00:00.000Z');

describe('isReportableAccount', () => {
  it('refuses blanks, unknown and the erasure marker', () => {
    expect(isReportableAccount('557058:abc')).toBe(true);
    expect(isReportableAccount('unknown')).toBe(false);
    expect(isReportableAccount(ERASED_ACCOUNT)).toBe(false);
    expect(isReportableAccount('')).toBe(false);
    expect(isReportableAccount('   ')).toBe(false);
    expect(isReportableAccount(null)).toBe(false);
    expect(isReportableAccount(42)).toBe(false);
  });
});

describe('collectAccounts', () => {
  it('keeps each account once, with the newest time it was written', () => {
    const accounts = collectAccounts(
      [
        { accountId: 'acc-b', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-10-01T00:00:00.000Z' },
        { accountId: 'acc-b', updatedAt: '2026-12-01T08:30:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-09-01T00:00:00.000Z' },
      ],
      now,
    );
    expect(accounts).toEqual([
      { accountId: 'acc-a', updatedAt: '2026-10-01T00:00:00.000Z' },
      { accountId: 'acc-b', updatedAt: '2026-12-01T08:30:00.000Z' },
    ]);
  });

  it('never reports unknown, the marker or a blank', () => {
    const accounts = collectAccounts(
      [
        { accountId: 'unknown', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: ERASED_ACCOUNT, updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: '', updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: null, updatedAt: '2026-11-01T00:00:00.000Z' },
        { accountId: 'acc-a', updatedAt: '2026-11-01T00:00:00.000Z' },
      ],
      now,
    );
    expect(accounts.map((a) => a.accountId)).toEqual(['acc-a']);
  });

  it('writes RFC 3339 times; a missing or unreadable time is now, a future one is now', () => {
    const accounts = collectAccounts(
      [
        { accountId: 'acc-a', updatedAt: '2026-11-01T09:00:00+07:00' },
        { accountId: 'acc-b', updatedAt: 'not a time' },
        { accountId: 'acc-c', updatedAt: null },
        { accountId: 'acc-d', updatedAt: '2027-01-01T00:00:00.000Z' },
      ],
      now,
    );
    expect(accounts).toEqual([
      { accountId: 'acc-a', updatedAt: '2026-11-01T02:00:00.000Z' },
      { accountId: 'acc-b', updatedAt: now.toISOString() },
      { accountId: 'acc-c', updatedAt: now.toISOString() },
      { accountId: 'acc-d', updatedAt: now.toISOString() },
    ]);
  });
});

describe('batches', () => {
  it('splits at 90 accounts a request', () => {
    expect(REPORT_BATCH).toBe(90);
    const items = Array.from({ length: 181 }, (_, i) => i);
    expect(batches(items, REPORT_BATCH).map((b) => b.length)).toEqual([90, 90, 1]);
    expect(batches([], REPORT_BATCH)).toEqual([]);
  });
});

describe('rejectionStatus', () => {
  it('reads the status of the response the helper rejects with, and nothing else', () => {
    expect(rejectionStatus({ status: 429, statusText: 'Too Many Requests' })).toBe(429);
    expect(rejectionStatus({ status: 500 })).toBe(500);
    expect(rejectionStatus(new Error('socket hang up'))).toBeNull();
    expect(rejectionStatus(undefined)).toBeNull();
  });
});

describe('the run state (fix rounds)', () => {
  const report = (reportedAt: string | null, cycle: LastReport['cycle'] = null): LastReport => ({
    reportedAt,
    attemptedAt: now.toISOString(),
    result: { accounts: 0, reported: 0, closed: 0, updated: 0, failedBatches: 0, status: null },
    cycle,
  });

  it('reports when no cycle finished yet, or the last one finished 7 days ago', () => {
    expect(REPORT_CYCLE_DAYS).toBe(7);
    expect(reportDue(null, now)).toBe(true);
    expect(reportDue(report(null), now)).toBe(true);
    expect(reportDue(report('2026-12-04T10:00:01.000Z'), now)).toBe(false);
    expect(reportDue(report('2026-12-04T10:00:00.000Z'), now)).toBe(true);
    expect(reportDue(report('not a time'), now)).toBe(true);
  });

  it('N3: an unfinished cycle goes on every day, whatever the time of the last finished one', () => {
    const open = { startedAt: '2026-12-10T10:00:00.000Z', after: 'acc-090' };
    expect(reportDue(report('2026-12-09T10:00:00.000Z', open), now)).toBe(true);
  });

  it('adds closed accounts to the work list once, keeping the first time seen', () => {
    const state = addPending(
      parseErasureState({
        accounts: [
          {
            accountId: 'acc-a',
            firstSeen: '2026-12-01T00:00:00.000Z',
            blockedSince: '2026-12-02T00:00:00.000Z',
            blockedCount: 4,
          },
        ],
      }).value,
      ['acc-a', 'acc-b', 'acc-b'],
      now,
    );
    expect(state.accounts).toEqual([
      {
        accountId: 'acc-a',
        firstSeen: '2026-12-01T00:00:00.000Z',
        blockedSince: '2026-12-02T00:00:00.000Z',
        blockedCount: 4,
      },
      { accountId: 'acc-b', firstSeen: now.toISOString(), blockedSince: null, blockedCount: 0 },
    ]);
  });

  it('N2: the work list holds at most MAX_PENDING_ACCOUNTS; the rest are found again next cycle', () => {
    const many = Array.from({ length: MAX_PENDING_ACCOUNTS + 5 }, (_, i) => `acc-${i}`);
    const state = addPending(parseErasureState(undefined).value, many, now);
    expect(state.accounts).toHaveLength(MAX_PENDING_ACCOUNTS);
    expect(MAX_PENDING_ACCOUNTS).toBe(1000);
  });

  it('reads a missing value as empty, and tells a broken one apart (N6)', () => {
    const empty = { accounts: [], unreachableProperties: 0, reviewersEmptiedAt: null };
    expect(parseErasureState(undefined)).toEqual({ value: empty, unreadable: false });
    expect(parseErasureState(null)).toEqual({ value: empty, unreadable: false });
    expect(parseErasureState({ accounts: 'x' })).toEqual({ value: empty, unreadable: true });
    expect(parseLastReport(undefined)).toEqual({ value: null, unreadable: false });
    expect(parseLastReport({ reportedAt: 3 })).toEqual({ value: null, unreadable: true });
    expect(parseLastReport(report('2026-12-04T10:00:00.000Z'))).toEqual({
      value: report('2026-12-04T10:00:00.000Z'),
      unreadable: false,
    });
  });

  it('reads the values of the earlier shapes: no cycle, and a per-request blocked map', () => {
    const { cycle: _cycle, ...old } = report('2026-12-04T10:00:00.000Z');
    expect(parseLastReport(old)).toEqual({
      value: report('2026-12-04T10:00:00.000Z'),
      unreadable: false,
    });
    expect(
      parseErasureState({
        accounts: [
          {
            accountId: 'acc-a',
            firstSeen: '2026-12-01T00:00:00.000Z',
            blocked: { 'NRT-1': { since: '2026-12-02T00:00:00.000Z', retries: 3 } },
          },
        ],
        unreachableProperties: 1,
        reviewersEmptiedAt: null,
      }),
    ).toEqual({
      value: {
        accounts: [
          {
            accountId: 'acc-a',
            firstSeen: '2026-12-01T00:00:00.000Z',
            blockedSince: null,
            blockedCount: 0,
          },
        ],
        unreachableProperties: 1,
        reviewersEmptiedAt: null,
      },
      unreadable: false,
    });
  });

  it('gives an account with unreachable properties 28 days before its rows are erased anyway', () => {
    expect(PROPERTY_GRACE_DAYS).toBe(28);
    expect(ERASURE_BUDGET_MS).toBe(600_000);
    expect(graceOver('2026-11-13T10:00:00.000Z', now)).toBe(true);
    expect(graceOver('2026-11-13T10:00:01.000Z', now)).toBe(false);
  });
});
