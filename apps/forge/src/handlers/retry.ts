import { RateLimitError } from '../services/errors';
import type { TriageOutcome } from '../services/triage-job';

/** Spec §9: Forge retries an event at most this many times on our request. */
export const MAX_EVENT_RETRIES = 3;
export const RETRY_AFTER_SECONDS = 60;

export type RetryDecision = { retryAfter: number; rateLimited: boolean } | null;

export const errorMessage = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** A rate limit waits for Retry-After; any other error waits a minute; three retries at most. */
export function retryDecision(error: unknown, retryCount: number): RetryDecision {
  if (retryCount >= MAX_EVENT_RETRIES) return null;
  if (error instanceof RateLimitError) {
    return { retryAfter: error.retryAfterSeconds, rateLimited: true };
  }
  return { retryAfter: RETRY_AFTER_SECONDS, rateLimited: false };
}

/** runTriageJob sets `retry` when the LLM failed and retries are left (spec §9). */
export function triageRetry(outcome: TriageOutcome): RetryDecision {
  return outcome.status === 'written' && outcome.retry
    ? { retryAfter: RETRY_AFTER_SECONDS, rateLimited: false }
    : null;
}
