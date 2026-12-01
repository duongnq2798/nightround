import type { AsyncEvent } from '@forge/events';
import { TriageJobSchema } from '../domain/jobs';
import { forgeDeps } from '../infra/deps';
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
