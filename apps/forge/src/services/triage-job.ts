import { hashRecord } from '@nightround/contract/hash';
import { RULES_VERSION, type TriageResult, triage } from '@nightround/screening';
import { llmAllowed, utcDay } from '../domain/budget';
import { cachePoliciesFor, isCacheable } from '../domain/cache';
import { contentHash, fullText, issueSegments, withSegmentTimes, yearOf } from '../domain/content';
import { isTriageCurrent } from '../domain/determination';
import { contractIdentifiers } from '../domain/identifiers';
import type { TriageJob } from '../domain/jobs';
import { isProtected, seedingActiveFor } from '../domain/settings';
import { buildTriageProperty, trustedTriage } from '../domain/triage-property';
import type { CountingLlm, Deps } from '../ports';
import { noteTriage } from './health';
import { isTrustedSeed } from './marks';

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

/**
 * Final review I3: when the client cannot be made (the model list read fails), triage still runs
 * on the rules with an 'llm-error' fallback, so a triage is written and the job is retried.
 */
export async function createLlm(deps: Deps, ref: string): Promise<CountingLlm> {
  try {
    return await deps.llm.create();
  } catch (error) {
    deps.log.warn('llm client failed', {
      ref,
      error: error instanceof Error ? error.name : 'unknown',
    });
    return unavailableLlm();
  }
}

/** A client whose every call fails: triage records 'llm-error' and counts no call. */
function unavailableLlm(): CountingLlm {
  return {
    model: 'unavailable',
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    callMs: [],
    complete: async () => {
      throw new Error('The LLM client could not be created.');
    },
  };
}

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
  if (await isTrustedSeed(issue, deps)) {
    return { status: 'skipped', reason: 'historical-seed' };
  }
  if (
    job.reason !== 'rerun' &&
    seedingActiveFor(await deps.settings.setup(), issue.projectKey, deps.clock())
  ) {
    return { status: 'skipped', reason: 'seeding' };
  }

  const force = job.reason === 'rerun' || retryCount > 0;
  const segments = issueSegments(issue);
  const hash = contentHash(segments);
  // Final review I2: a current-looking property Nightround did not write is triaged again.
  const stored = force
    ? null
    : trustedTriage(issue.properties.triage, await deps.marks.triageHash(issue.key));
  if (!force && isTriageCurrent(stored, hash)) {
    await clearPending(deps, issue.key, started);
    return { status: 'current' };
  }

  const hit = force
    ? null
    : await deps.triageCache.get(hash, cachePoliciesFor('always'), RULES_VERSION);
  let result = hit && withSegmentTimes(hit, segments);
  const cached = result !== null;
  let llm: CountingLlm | null = null;
  let budget: 'cap' | 'kill-switch' | null = null;
  if (!result) {
    const day = utcDay(started);
    const allowed = llmAllowed({
      flag: deps.llm.flag(),
      usedToday: await deps.usage.callsOn(day),
      cap: settings.dailyLlmCap,
    });
    budget = allowed.reason;
    llm = allowed.allowed ? await createLlm(deps, issue.key) : null;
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
  await deps.marks.setTriageHash(issue.key, hashRecord(property));
  await noteTriage(deps, 'live', {
    mode: result.mode,
    fallbackReason: result.fallbackReason,
    cached,
    budget,
  });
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
