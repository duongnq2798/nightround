import { z } from 'zod';
import { utcDay } from '../../domain/budget';
import { DECISION_SUPPORT } from '../../domain/copy';
import { mapLimit } from '../../domain/night-round';
import { ISSUE_KEY_RE, isProtected, PROJECT_KEY_RE, type Settings } from '../../domain/settings';
import type { Deps } from '../../ports';
import { UserError } from '../errors';

export const MAX_ACTION_DAYS = 365;
/** R1: no list in an answer holds more than this; `more` says how many were left out. */
export const MAX_ACTION_ITEMS = 50;
export const MAX_ACTION_TEXT = 20_000;
/** M3: a reviewer's rationale can carry ticket text, so an answer cuts it like a quote. */
export const MAX_RATIONALE_CHARS = 300;
/** Every answer ends with the decision-support sentence (R1). */
export const ACTION_NOTE = DECISION_SUPPORT;
export const DAY_MS = 86_400_000;
const NAME_CONCURRENCY = 4;

const DAYS = 'Give the days as a whole number from 1 to 365.';

/** Rovo and MCP callers send blanks and null for an optional input: both read as absent (R3). */
const blank = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;
const numberAsText = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
const upper = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

export const DaysInput = z.preprocess(
  blank,
  z.coerce.number({ error: DAYS }).int(DAYS).min(1, DAYS).max(MAX_ACTION_DAYS, DAYS).optional(),
);
export const ProjectKeyInput = z.preprocess(
  (value) => upper(blank(value)),
  z
    .string({ error: 'Give a project key such as CORV.' })
    .regex(PROJECT_KEY_RE, 'Give a project key such as CORV.')
    .optional(),
);
export const IssueKeyInput = z.preprocess(
  upper,
  z
    .string({ error: 'Give a request key such as CORV-123.' })
    .regex(ISSUE_KEY_RE, 'Give a request key such as CORV-123.'),
);
export const TextInput = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  z
    .string({ error: 'Send the text to read.' })
    .min(1, 'Send the text to read.')
    .max(MAX_ACTION_TEXT, 'Send at most 20,000 characters.'),
);
const LotInput = z.preprocess(
  (value) => upper(numberAsText(blank(value))),
  z
    .string({ error: 'Give the lot as text, such as 2406A.' })
    .max(40, 'A lot is at most 40 characters.')
    .optional(),
);
const ScanIdInput = z.preprocess(
  (value) => numberAsText(blank(value)),
  z
    .string({ error: 'Give the night round ID as text, as the results list it.' })
    .max(64, 'That is not a night round ID.')
    .optional(),
);

export const FindUnevaluatedInput = z.object({ projectKey: ProjectKeyInput, days: DaysInput });
export const PendingInput = z.object({ projectKey: ProjectKeyInput, days: DaysInput });
export const ResultsInput = z.object({ projectKey: ProjectKeyInput, scanId: ScanIdInput });
export const LotSummaryInput = z.object({ days: DaysInput, lot: LotInput });
export const IssueKeyOnly = z.object({ issueKey: IssueKeyInput });
export const TextOnly = z.object({ text: TextInput });

/** R3: the project named, or the only protected one; a refusal says what to send. */
export function projectFor(requested: string | undefined, settings: Settings): string {
  if (requested) {
    if (!isProtected(settings, requested)) {
      throw new UserError(
        `Nightround is not active for project ${requested}. An admin can add it under Protected projects.`,
      );
    }
    return requested;
  }
  const [only, ...others] = settings.protectedProjects;
  if (only && others.length === 0) return only;
  throw new UserError(
    only
      ? `Name the project: Nightround protects ${settings.protectedProjects.join(', ')}.`
      : 'Nightround protects no project yet. An admin can add one under Protected projects.',
  );
}

/** M2: the protected projects where a search as the caller finds a request. */
async function viewableProjects(keys: string[], deps: Pick<Deps, 'search'>): Promise<string[]> {
  const seen = await Promise.all(
    keys.map(async (key) =>
      (await deps.search.closedAsUser(`project = "${key}"`, 1)).length > 0 ? key : null,
    ),
  );
  return seen.filter((key): key is string => key !== null);
}

/** M2: like `projectFor`, but a refusal lists only the protected projects the caller can view. */
export async function projectForCaller(
  requested: string | undefined,
  settings: Settings,
  deps: Pick<Deps, 'search'>,
): Promise<string> {
  if (requested || settings.protectedProjects.length <= 1) return projectFor(requested, settings);
  const viewable = await viewableProjects(settings.protectedProjects, deps);
  throw new UserError(
    viewable.length > 0
      ? `Name the project: Nightround protects ${viewable.join(', ')}.`
      : 'Name the project. Nightround protects no project you can view.',
  );
}

/** R1: an answer's one long list stays under this, leaving room for the rest of the answer. */
export const MAX_LIST_CHARS = 55_000;

/**
 * R1: at most 50 items, and fewer when their JSON would pass MAX_LIST_CHARS, so an answer stays
 * within the 60,000-character budget whatever the items hold; `more` counts what was left out.
 */
export function capped<T>(items: T[], maxChars = MAX_LIST_CHARS): { items: T[]; more: number } {
  const kept = items.slice(0, MAX_ACTION_ITEMS);
  let size = JSON.stringify(kept).length;
  while (kept.length > 0 && size > maxChars) {
    size -= JSON.stringify(kept.pop()).length + 1;
  }
  return { items: kept, more: items.length - kept.length };
}

/** Display names read as the caller (R2); a name Jira does not give reads as null. */
export async function namesAsUser(
  accounts: (string | null)[],
  deps: Deps,
): Promise<Map<string, string | null>> {
  const ids = [...new Set(accounts.filter((a): a is string => a !== null))];
  return new Map(
    await mapLimit(ids, NAME_CONCURRENCY, async (id) => {
      const name = await deps.issues.displayName(id, 'user').catch(() => null);
      return [id, name] as const;
    }),
  );
}

export const today = (deps: Pick<Deps, 'clock'>) => utcDay(deps.clock());
export const daysAgo = (deps: Pick<Deps, 'clock'>, days: number) =>
  utcDay(new Date(deps.clock().getTime() - days * DAY_MS));
