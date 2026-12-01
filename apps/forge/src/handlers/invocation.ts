import { InvocationError, InvocationErrorCode } from '@forge/events';
import type { RetryDecision } from './retry';

/** Returned from a trigger or consumer, it asks Forge to run the event again later. */
export function toInvocationError(decision: RetryDecision): InvocationError | undefined {
  if (!decision) return undefined;
  return new InvocationError({
    retryAfter: decision.retryAfter,
    retryReason: decision.rateLimited
      ? InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED
      : InvocationErrorCode.FUNCTION_RETRY_REQUEST,
  });
}
