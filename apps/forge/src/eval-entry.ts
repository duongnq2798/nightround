import type { AsyncEvent } from '@forge/events';
import { EvalJobSchema } from './domain/jobs';
import { casesFor } from './eval/cases';
import { forgeDeps } from './infra/deps';
import { runEvalJob } from './services/eval-run';

export async function evalConsumer(event: AsyncEvent): Promise<void> {
  const deps = forgeDeps();
  const job = EvalJobSchema.safeParse(event.body);
  if (!job.success) {
    deps.log.warn('eval job is malformed');
    return;
  }
  if ((event.retryContext?.retryCount ?? 0) > 0) {
    deps.log.warn('eval job retried by Forge; not run twice', { runId: job.data.runId });
    return;
  }
  await runEvalJob(job.data, casesFor(job.data.set), deps);
}
