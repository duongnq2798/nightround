import { describe, expect, it } from 'vitest';
import {
  MAX_EVENT_RETRIES,
  RETRY_AFTER_SECONDS,
  retryDecision,
  triageRetry,
} from '../../src/handlers/retry';
import { RateLimitError } from '../../src/services/errors';

describe('retryDecision (spec §9)', () => {
  it('waits as long as Jira asked on a rate limit', () => {
    expect(retryDecision(new RateLimitError(42), 0)).toEqual({ retryAfter: 42, rateLimited: true });
  });
  it('retries any other error after a minute', () => {
    expect(retryDecision(new Error('HTTP 502'), 1)).toEqual({
      retryAfter: RETRY_AFTER_SECONDS,
      rateLimited: false,
    });
  });
  it('gives up after three retries', () => {
    expect(MAX_EVENT_RETRIES).toBe(3);
    expect(retryDecision(new RateLimitError(5), 3)).toBeNull();
  });
});

describe('triageRetry', () => {
  const written = {
    status: 'written' as const,
    mode: 'rules-only' as const,
    fallbackReason: 'llm-error' as const,
    cached: false,
    llmCalls: 1,
    retry: true,
  };
  it('retries a triage the job wrote rules only because the LLM failed', () => {
    expect(triageRetry(written)).toEqual({ retryAfter: RETRY_AFTER_SECONDS, rateLimited: false });
  });
  it('does not retry anything else', () => {
    expect(triageRetry({ ...written, retry: false })).toBeNull();
    expect(triageRetry({ status: 'current' })).toBeNull();
    expect(triageRetry({ status: 'skipped', reason: 'not-protected' })).toBeNull();
  });
});
