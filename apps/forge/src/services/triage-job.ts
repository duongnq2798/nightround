import { RULES_VERSION, type TriageResult, triage } from '@nightround/screening';
import { llmAllowed, utcDay } from '../domain/budget';
import { cachePoliciesFor, isCacheable } from '../domain/cache';
import { contentHash, fullText, issueSegments, yearOf } from '../domain/content';
import { isTriageCurrent } from '../domain/determination';
import { contractIdentifiers } from '../domain/identifiers';
import type { TriageJob } from '../domain/jobs';
import { isHistoricalSeed, isProtected } from '../domain/settings';
import { buildTriageProperty, parseTriageProperty } from '../domain/triage-property';
import type { CountingLlm, Deps } from '../ports';

/** Spec §9: an LLM error is retried up to three times. */
export const MAX_LLM_RETRIES = 3;
/** Spec §5.1 step 1: only the part sent to the LLM is truncated. */
export const MAX_LLM_CHARS = 6000;

export type TriageOutcome =
  | { status: 'skipped'; reason: 'not-found' | 'not-protected' | 'historical-seed' | 'seeding' }
  | { status: 'current' }
  | {
      status: 'written';
      mode: 'hybrid' | 'rules-only';
      fallbackReason: TriageResult['fallbackReason'];
      cached: boolean;
      llmCalls: number;
      retry: boolean;
    };

/** Clears the pending marker unless a newer request set it after this job started. */
async function clearPending(deps: Deps, issueKey: string, started: Date) {
  const marker = await deps.pending.get(issueKey);
  if (marker && marker.at <= started.getTime()) await deps.pending.clear(issueKey);
}

/**
 * The triage consumer (spec §5.1, live path, llmPolicy 'always'). It reads the ticket as the app,
 * so the content hash it stores is the one the panel computes (ruling R7). A retry or a Re-run
 * skips the "already current" check and the cache.
 */
export async function runTriageJob(
  job: TriageJob,
  deps: Deps,
  retryCount = 0,
): Promise<TriageOutcome> {
  const started = deps.clock();
  const issue = await deps.issues.read(job.issueKey, 'app');
  if (!issue) return { status: 'skipped', reason: 'not-found' };
  const settings = await deps.settings.settings();
  if (!isProtected(settings, issue.projectKey))
    return { status: 'skipped', reason: 'not-protected' };
  if (isHistoricalSeed(issue.properties.seed)) {
    return { status: 'skipped', reason: 'historical-seed' };
  }
  if (job.reason !== 'rerun' && (await deps.settings.setup()).seedingInProgress) {
    return { status: 'skipped', reason: 'seeding' };
  }

  const force = job.reason === 'rerun' || retryCount > 0;
  const segments = issueSegments(issue);
  const hash = contentHash(segments);
  if (!force && isTriageCurrent(parseTriageProperty(issue.properties.triage), hash)) {
    await clearPending(deps, issue.key, started);
    return { status: 'current' };
  }

  let result = force
    ? null
    : await deps.triageCache.get(hash, cachePoliciesFor('always'), RULES_VERSION);
  const cached = result !== null;
  let llm: CountingLlm | null = null;
  if (!result) {
    const day = utcDay(started);
    const allowed = llmAllowed({
      flag: deps.llm.flag(),
      usedToday: await deps.usage.callsOn(day),
      cap: settings.dailyLlmCap,
    });
    llm = allowed.allowed ? await deps.llm.create() : null;
    result = await triage(segments, { llm, llmPolicy: 'always', maxLlmChars: MAX_LLM_CHARS });
    if (llm && llm.calls > 0) {
      await deps.usage.add(day, {
        calls: llm.calls,
        inputTokens: llm.inputTokens,
        outputTokens: llm.outputTokens,
      });
    }
    if (isCacheable(result)) await deps.triageCache.put(hash, 'always', result);
  }

  const ids = contractIdentifiers(
    fullText(segments),
    yearOf(issue.created, started.getUTCFullYear()),
  );
  const property = buildTriageProperty(result, ids, hash, deps.clock().toISOString());
  await deps.issues.setTriage(issue.key, property);
  const retry = result.fallbackReason === 'llm-error' && retryCount < MAX_LLM_RETRIES;
  if (!retry) await clearPending(deps, issue.key, started);
  const llmCalls = llm?.calls ?? 0;
  deps.log.info('triage written', {
    issueKey: issue.key,
    reason: job.reason,
    mode: result.mode,
    fallbackReason: result.fallbackReason,
    cached,
    llmCalls,
    retry,
  });
  return {
    status: 'written',
    mode: result.mode,
    fallbackReason: result.fallbackReason,
    cached,
    llmCalls,
    retry,
  };
}
