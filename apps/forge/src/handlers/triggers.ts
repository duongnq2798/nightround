import { field } from '../domain/json';
import { forgeDeps } from '../infra/deps';
import { ensureSchema } from '../infra/forge-sql';
import type { Deps } from '../ports';
import {
  type IssueEvent,
  IssueEventSchema,
  onIssueCommented,
  onIssueCreated,
  onIssueUpdated,
} from '../services/events';
import { noteError } from '../services/health';
import { toInvocationError } from './invocation';
import { errorMessage, retryDecision } from './retry';

async function handle(
  name: string,
  event: unknown,
  run: (event: IssueEvent, deps: Deps) => Promise<unknown>,
) {
  const deps = forgeDeps();
  const parsed = IssueEventSchema.safeParse(event);
  if (!parsed.success) {
    deps.log.warn(`${name}: event without a valid issue key`);
    return undefined;
  }
  const issueKey = parsed.data.issue.key;
  const retryCount = Number(field(event, 'retryContext', 'retryCount') ?? 0) || 0;
  try {
    deps.log.info(name, { issueKey, retryCount, result: await run(parsed.data, deps) });
    return undefined;
  } catch (error) {
    const decision = retryDecision(error, retryCount);
    await noteError(deps, name, error);
    deps.log.warn(`${name} failed`, {
      issueKey,
      retryCount,
      retry: decision !== null,
      error: errorMessage(error),
    });
    return toInvocationError(decision);
  }
}

export const onIssueCreatedTrigger = (event: unknown) =>
  handle('issue created', event, onIssueCreated);
export const onIssueCommentedTrigger = (event: unknown) =>
  handle('issue commented', event, onIssueCommented);
export const onIssueUpdatedTrigger = (event: unknown) =>
  handle('issue updated', event, onIssueUpdated);

/** Install and upgrade: create the tables early. A failure is retried on the first query. */
export async function onAppLifecycle(): Promise<void> {
  const deps = forgeDeps();
  try {
    await ensureSchema();
    deps.log.info('schema ready');
  } catch (error) {
    deps.log.warn('schema migration failed', { error: errorMessage(error) });
  }
}
