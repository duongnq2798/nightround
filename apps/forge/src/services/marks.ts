import type { IssueSnapshot } from '../domain/content';
import { isHistoricalSeed } from '../domain/settings';
import type { Deps } from '../ports';

/**
 * A historical seed (the block check's test request, Plan 4's seeded history) that triage and the
 * safety net skip: the property says so and Nightround marked the request in its own storage.
 * Anyone who can edit a request can write the property (final review C1; ruling R4).
 */
export async function isTrustedSeed(
  issue: Pick<IssueSnapshot, 'key' | 'properties'>,
  deps: Pick<Deps, 'marks'>,
): Promise<boolean> {
  return isHistoricalSeed(issue.properties.seed) && (await deps.marks.isSeed(issue.key));
}
