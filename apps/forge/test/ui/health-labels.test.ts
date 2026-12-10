import { describe, expect, it } from 'vitest';
import { ERROR_DAYS } from '../../src/services/health';
import { durationText, fallbackLabel, HEALTH } from '../../static/app/src/admin/health-labels';

describe('health labels', () => {
  it('words every heading, empty line and column', () => {
    expect(HEALTH.tabs).toEqual({ label: 'Setup views', setup: 'Setup', health: 'Health' });
    expect(HEALTH.empty.errors).toBe('No errors in the last 30 days.');
    expect(HEALTH.empty.scans).toBe('No night round yet.');
    expect(HEALTH.empty.fallbacks).toBe('Every triage in the last 7 days used the LLM.');
    expect(HEALTH.headings).toEqual({
      today: 'Today',
      days: 'Last 7 days',
      fallbacks: 'Why triage ran on the rules alone',
      scans: 'Night rounds',
      errors: 'Latest errors',
      personalData: 'Personal data',
    });
    expect(HEALTH.errorsNote).toBe(
      'Kinds only. Messages stay in the app logs (forge logs), because they can quote a ticket.',
    );
    expect(HEALTH.columns.scans).toEqual([
      '#',
      'Project',
      'Status',
      'Started (UTC)',
      'Time',
      'Reviewed',
      'Could not read',
      'Possible',
      'Held',
      'LLM calls',
    ]);
    expect(HEALTH.columns.days).toEqual([
      'Day',
      'LLM calls',
      'Tokens in',
      'Tokens out',
      'Triage runs',
      'Rules only',
    ]);
    expect(HEALTH.columns.fallbacks).toEqual(['Reason', 'Live triage', 'Night round']);
    expect(HEALTH.columns.errors).toEqual(['Time (UTC)', 'Where', 'Kind']);
    expect(HEALTH.todayLines.llm(12, 500)).toBe('LLM calls 12 of 500');
    expect(HEALTH.todayLines.rounds(1, 3)).toBe('Night rounds 1 of 3');
  });

  it('words a fallback reason, and shows an unknown one as it is', () => {
    expect(fallbackLabel('cap')).toBe('Daily LLM cap reached');
    expect(fallbackLabel('kill-switch')).toBe('LLM turned off');
    expect(fallbackLabel('llm-error')).toBe('LLM error');
    expect(fallbackLabel('no-llm')).toBe('No LLM available');
    expect(fallbackLabel('something-new')).toBe('something-new');
  });

  it('names every reason the screening package gives, in words', () => {
    // packages/screening FallbackReason; a raw id on the Health tab reads as a defect.
    expect(fallbackLabel('not-needed')).toBe('Not needed: the rules found nothing to check');
    expect(fallbackLabel('llm-unparseable')).toBe('LLM answer could not be read');
    expect(fallbackLabel('llm-unverified')).toBe('LLM quotes not found in the request');
  });

  it('writes a duration in seconds, then in minutes', () => {
    expect(durationText(null)).toBe('Not finished');
    expect(durationText(46.5)).toBe('46.5 s');
    expect(durationText(59.9)).toBe('59.9 s');
    expect(durationText(84)).toBe('1 min 24 s');
    expect(durationText(120)).toBe('2 min 0 s');
  });
});

describe('personal data lines (spec 2026-12-11, fix round I3)', () => {
  const lines = HEALTH.personalData;
  it('say when the last report went, and what its last attempt found', () => {
    expect(lines.reported(null)).toBe(
      'No complete report to Atlassian yet. The daily run sends it, going on where a refused request stopped.',
    );
    expect(lines.reported('2026-12-11T03:00:12.000Z')).toBe(
      'Last complete report to Atlassian: 2026-12-11 03:00 UTC. The next one starts 7 days later.',
    );
    const attempt = {
      at: '2026-12-11T03:00:12.000Z',
      accounts: 1200,
      reported: 1110,
      closed: 2,
      updated: 1,
      failedBatches: 1,
      status: 503,
    };
    expect(lines.attempt(attempt)).toBe(
      'Last attempt 2026-12-11 03:00 UTC: 1,110 of 1,200 accounts reported, 2 closed, 1 updated; 1 request refused (HTTP 503), sent again on the next daily run.',
    );
    expect(lines.attempt({ ...attempt, failedBatches: 0, reported: 1200 })).toBe(
      'Last attempt 2026-12-11 03:00 UTC: 1,200 of 1,200 accounts reported, 2 closed, 1 updated.',
    );
    expect(lines.attempt({ ...attempt, failedBatches: 2, status: null })).toContain(
      '2 requests refused (no answer), sent again on the next daily run',
    );
    expect(lines.attempt({ ...attempt, status: 429 })).toContain(
      '1 request refused (HTTP 429), sent again on the next daily run.',
    );
    expect(lines.attempt({ ...attempt, failedBatches: 2, status: 400 })).toContain(
      '2 requests refused (HTTP 400), skipped until the next cycle.',
    );
  });
  it('count what waits for erasure, and warn when no reviewer is left', () => {
    expect(lines.waiting(0, null)).toBe('No closed account is waiting to be erased.');
    expect(lines.waiting(1, 1)).toBe(
      '1 closed account is waiting to be erased, the oldest for 1 day.',
    );
    expect(lines.waiting(3, 12)).toBe(
      '3 closed accounts are waiting to be erased, the oldest for 12 days.',
    );
    expect(lines.waitingRequests(2)).toBe(
      '2 requests are waiting because the app cannot reach the determination property. They are tried again every day, and erased anyway 28 days after the first one for that account.',
    );
    expect(lines.unreachable(1)).toBe(
      '1 request was erased after 28 days with the determination property still unreachable.',
    );
    expect(lines.noReviewerTitle).toBe('Warning: no designated reviewer');
  });
});

describe('health labels stay in step with the service', () => {
  it('says the same number of days as the error retention', () => {
    expect(HEALTH.empty.errors).toBe(`No errors in the last ${ERROR_DAYS} days.`);
  });
});
