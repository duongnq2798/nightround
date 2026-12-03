import { describe, expect, it } from 'vitest';
import { errorKind, TRIAGE_SOURCES, triageMetrics } from '../../src/domain/health';
import { JiraError, ok } from '../../src/infra/jira';

describe('triageMetrics', () => {
  it('names the triage metrics of a fallback', () => {
    expect(
      triageMetrics('live', { mode: 'rules-only', fallbackReason: 'cap', cached: false }),
    ).toEqual(['triage.live', 'triage.live.mode.rules-only', 'triage.live.fallback.cap']);
  });
  it('names a cached hybrid answer of the night round', () => {
    expect(
      triageMetrics('night-round', { mode: 'hybrid', fallbackReason: null, cached: true }),
    ).toEqual([
      'triage.night-round',
      'triage.night-round.mode.hybrid',
      'triage.night-round.cached',
    ]);
    expect(TRIAGE_SOURCES).toEqual(['live', 'night-round']);
  });
  it('names the budget, not the screening reason, when the app withheld or stopped the LLM', () => {
    const rulesOnly = (fallbackReason: string, budget: 'cap' | 'kill-switch' | null) =>
      triageMetrics('live', { mode: 'rules-only', fallbackReason, cached: false, budget }).at(-1);
    expect(rulesOnly('no-llm', 'cap')).toBe('triage.live.fallback.cap');
    expect(rulesOnly('no-llm', 'kill-switch')).toBe('triage.live.fallback.kill-switch');
    expect(rulesOnly('llm-error', 'cap')).toBe('triage.live.fallback.cap');
    expect(rulesOnly('no-llm', null)).toBe('triage.live.fallback.no-llm');
    // The rules needed no LLM: the budget did not decide anything.
    expect(rulesOnly('not-needed', 'cap')).toBe('triage.live.fallback.not-needed');
  });
});

describe('errorKind', () => {
  it('Review Focus 3: an error kind never carries the message', () => {
    expect(errorKind(new Error('patient fell, CORV-1 summary'))).toBe('Error');
    expect(errorKind(Object.assign(new Error('x'), { reply: { status: 429 } }))).toBe('Error 429');
  });
  it('names a subclass by its name, even when a bundler mangles the class name', () => {
    class SearchRefused extends Error {}
    const named = Object.assign(new SearchRefused('secret'), { name: 'SearchRefused' });
    expect(errorKind(named)).toBe('SearchRefused');
    class a extends Error {}
    expect(errorKind(new a('secret'))).toBe('a');
  });
  it('names a failed Jira reply by class and status', () => {
    expect(() => ok({ status: 403, body: { errorMessages: ['no'] } }, 'read')).toThrow(JiraError);
    try {
      ok({ status: 403, body: null }, 'read');
    } catch (error) {
      expect(errorKind(error)).toBe('JiraError 403');
    }
  });
  it('reads a plain status, and names a non-Error by its type', () => {
    expect(errorKind(Object.assign(new Error('x'), { status: 503 }))).toBe('Error 503');
    expect(errorKind('boom with ticket text')).toBe('string');
    expect(errorKind(undefined)).toBe('undefined');
  });
});
