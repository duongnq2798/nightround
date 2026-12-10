import { describe, expect, it } from 'vitest';
import { DEFAULT_DAILY_LLM_CAP, llmAllowed, llmEnabled, utcDay } from '../../src/domain/budget';
import { cachePoliciesFor, isCacheable } from '../../src/domain/cache';
import {
  gateActiveFor,
  isHistoricalSeed,
  isProtected,
  isReviewer,
  parseGateRecords,
  parseSettings,
  parseSetup,
  projectKeyOf,
} from '../../src/domain/settings';
import { triageResult } from '../factories';

describe('cache rule (spec §5.1 step 2)', () => {
  it('caches hybrid and not-needed results only', () => {
    expect(isCacheable(triageResult())).toBe(true);
    expect(isCacheable(triageResult({ fallbackReason: 'not-needed', mode: 'rules-only' }))).toBe(
      true,
    );
    for (const reason of ['no-llm', 'llm-error', 'llm-unparseable', 'llm-unverified'] as const) {
      expect(isCacheable(triageResult({ fallbackReason: reason, mode: 'rules-only' }))).toBe(false);
    }
  });
  it("lets a 'when-flagged' lookup reuse an 'always' row, not the other way round", () => {
    expect(cachePoliciesFor('always')).toEqual(['always']);
    expect(cachePoliciesFor('when-flagged')).toEqual(['when-flagged', 'always']);
  });
});

describe('daily cap and kill switch (spec §5.3)', () => {
  it('defaults to 300 calls a day', () => {
    expect(DEFAULT_DAILY_LLM_CAP).toBe(300);
  });
  it('reads the kill switch', () => {
    expect(llmEnabled(undefined)).toBe(true);
    expect(llmEnabled('true')).toBe(true);
    for (const off of ['false', '0', 'off', 'no', ' OFF ']) expect(llmEnabled(off)).toBe(false);
  });
  it('allows a call under the cap only', () => {
    expect(llmAllowed({ flag: undefined, usedToday: 299, cap: 300 })).toEqual({
      allowed: true,
      reason: null,
    });
    expect(llmAllowed({ flag: undefined, usedToday: 300, cap: 300 })).toEqual({
      allowed: false,
      reason: 'cap',
    });
    expect(llmAllowed({ flag: 'false', usedToday: 0, cap: 300 })).toEqual({
      allowed: false,
      reason: 'kill-switch',
    });
  });
  it('counts days in UTC', () => {
    expect(utcDay(new Date('2026-11-30T23:30:00-05:00'))).toBe('2026-12-01');
  });
});

describe('settings', () => {
  it('fills defaults and survives garbage', () => {
    expect(parseSettings(undefined)).toEqual({
      protectedProjects: [],
      reviewers: [],
      dailyLlmCap: 300,
      scanWindowDays: 90,
      lotThreshold: 3,
      reportingRegimes: ['FDA', 'EU_MDR'],
    });
    expect(parseSettings({ protectedProjects: 'NRT' })).toEqual(parseSettings(undefined));
  });
  it('answers protected-project and reviewer questions', () => {
    const settings = parseSettings({ protectedProjects: ['NRT'], reviewers: ['acc-1'] });
    expect(isProtected(settings, 'NRT')).toBe(true);
    expect(isProtected(settings, 'CORV')).toBe(false);
    expect(isReviewer(settings, 'acc-1')).toBe(true);
    expect(isReviewer(settings, 'acc-2')).toBe(false);
  });
  it('reads the seeding flag', () => {
    expect(parseSetup(undefined).seedingInProgress).toBe(false);
    expect(parseSetup({ seedingInProgress: true }).seedingInProgress).toBe(true);
  });
  it('recognizes a historical seed and the project key of an issue', () => {
    expect(isHistoricalSeed({ schemaVersion: 1, id: 's1', historical: true })).toBe(true);
    expect(isHistoricalSeed({ schemaVersion: 1, id: 's1', historical: false })).toBe(false);
    expect(isHistoricalSeed(null)).toBe(false);
    expect(projectKeyOf('NRT_2-104')).toBe('NRT_2');
  });
  it('tells whether the gate covers an issue type', () => {
    const records = parseGateRecords({
      NRT: {
        state: 'partly-gated',
        notGatedIssueTypeIds: ['10005'],
        checkedAt: '2026-11-30T03:00:00.000Z',
      },
    });
    expect(gateActiveFor(records, 'NRT', '10001')).toBe(true);
    expect(gateActiveFor(records, 'NRT', '10005')).toBe(false);
    expect(gateActiveFor(records, 'CORV', '10001')).toBeNull();
    expect(parseGateRecords('nonsense')).toEqual({});
  });
});
