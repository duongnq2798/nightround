import type { LlmPolicy, TriageResult } from '@nightround/screening';

/**
 * Spec §5.1 step 2: cache a hybrid result and a 'not-needed' result only. 'no-llm', 'llm-error',
 * 'llm-unparseable' and 'llm-unverified' are not cached, so the next run calls the LLM again.
 */
export function isCacheable(result: TriageResult): boolean {
  return result.fallbackReason === null || result.fallbackReason === 'not-needed';
}

/** The cache rows a lookup may use, best first: a 'when-flagged' lookup may reuse an 'always' row. */
export function cachePoliciesFor(policy: LlmPolicy): LlmPolicy[] {
  return policy === 'always' ? ['always'] : ['when-flagged', 'always'];
}
