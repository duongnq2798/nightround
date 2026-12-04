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

describe('health labels stay in step with the service', () => {
  it('says the same number of days as the error retention', () => {
    expect(HEALTH.empty.errors).toBe(`No errors in the last ${ERROR_DAYS} days.`);
  });
});
