import type { AsyncEvent } from '@forge/events';
import { ScanJobSchema, TriageJobSchema } from '../domain/jobs';
import { forgeDeps } from '../infra/deps';
import { noteError } from '../services/health';
import { markScanPartial, runScanJob } from '../services/night-round';
import { runTriageJob } from '../services/triage-job';
import { toInvocationError } from './invocation';
import { errorMessage, retryDecision, triageRetry } from './retry';

export async function triageConsumer(event: AsyncEvent) {
  const deps = forgeDeps();
  const retryCount = event.retryContext?.retryCount ?? 0;
  const job = TriageJobSchema.safeParse(event.body);
  if (!job.success) {
    deps.log.warn('triage job is malformed');
    return undefined;
  }
  const { issueKey, reason } = job.data;
  try {
    const outcome = await runTriageJob(job.data, deps, retryCount);
    deps.log.info('triage', { issueKey, reason, retryCount, outcome });
    return toInvocationError(triageRetry(outcome));
  } catch (error) {
    const decision = retryDecision(error, retryCount);
    await noteError(deps, 'triageConsumer', error);
    deps.log.warn('triage failed', {
      issueKey,
      reason,
      retryCount,
      retry: decision !== null,
      error: errorMessage(error),
    });
    if (!decision) await deps.pending.clear(issueKey).catch(() => undefined);
    return toInvocationError(decision);
  }
}

/**
 * One part of a Night round scan (spec §6.2, R2). An error is retried as triage's are: a 429 waits
 * for Retry-After, anything else a minute, three times at most. After the last retry the scan keeps
 * what it found and reads as partial, so it never stays `running` (Review Focus 1).
 */
export async function scanConsumer(event: AsyncEvent) {
  const deps = forgeDeps();
  const retryCount = event.retryContext?.retryCount ?? 0;
  const job = ScanJobSchema.safeParse(event.body);
  if (!job.success) {
    deps.log.warn('scan job is malformed');
    return undefined;
  }
  const { scanId, part } = job.data;
  try {
    const outcome = await runScanJob(job.data, deps);
    deps.log.info('scan part', { scanId, part, retryCount, ...outcome });
    return undefined;
  } catch (error) {
    const decision = retryDecision(error, retryCount);
    await noteError(deps, 'scanConsumer', error);
    deps.log.warn('scan part failed', {
      scanId,
      part,
      retryCount,
      retry: decision !== null,
      error: errorMessage(error),
    });
    if (!decision) {
      await markScanPartial(scanId, error, deps).catch((failure: unknown) =>
        deps.log.warn('scan not marked partial', { scanId, error: errorMessage(failure) }),
      );
    }
    return toInvocationError(decision);
  }
}
