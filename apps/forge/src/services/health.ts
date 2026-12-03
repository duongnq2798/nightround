import { utcDay } from '../domain/budget';
import { errorKind, type TriageSource, triageMetrics } from '../domain/health';
import type { Deps } from '../ports';
import { RateLimitError, UserError } from './errors';

/** P3: an error row older than this is deleted on the next write. */
export const ERROR_DAYS = 30;

/** P4: a Health write is best effort. It is logged on failure and never thrown. */
export async function noteTriage(
  deps: Pick<Deps, 'health' | 'clock' | 'log'>,
  source: TriageSource,
  result: { mode: 'hybrid' | 'rules-only'; fallbackReason: string | null; cached: boolean },
): Promise<void> {
  await noteTriageCounts(
    deps,
    Object.fromEntries(triageMetrics(source, result).map((metric) => [metric, 1])),
  );
}

/** The same, for increments summed over a batch (the Night round writes once per batch). */
export async function noteTriageCounts(
  deps: Pick<Deps, 'health' | 'clock' | 'log'>,
  increments: Record<string, number>,
): Promise<void> {
  try {
    await deps.health.count(utcDay(deps.clock()), increments);
  } catch (error) {
    deps.log.warn('health not recorded', { what: 'triage', kind: errorKind(error) });
  }
}

/** Records the source and the kind of an unexpected error, never its message. */
export async function noteError(
  deps: Pick<Deps, 'health' | 'clock' | 'log' | 'ids'>,
  source: string,
  error: unknown,
): Promise<void> {
  // A refusal or a Jira 429 is not an error of the app.
  if (error instanceof UserError || error instanceof RateLimitError) return;
  try {
    const now = deps.clock();
    await deps.health.recordError({
      id: deps.ids(),
      at: now.toISOString(),
      source,
      kind: errorKind(error),
    });
    await deps.health.pruneErrors(new Date(now.getTime() - ERROR_DAYS * 86_400_000).toISOString());
  } catch (failure) {
    deps.log.warn('health not recorded', { what: 'error', kind: errorKind(failure) });
  }
}
