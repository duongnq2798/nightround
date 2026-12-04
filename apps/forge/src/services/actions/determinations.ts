import { daysSince } from '../../domain/determination';
import type { Deps } from '../../ports';
import { UserError, userParse } from '../errors';
import {
  ACTION_NOTE,
  capped,
  daysAgo,
  IssueKeyOnly,
  namesAsUser,
  PendingInput,
  projectForCaller,
  today,
} from './input';
import type {
  AutomationAnswer,
  DeterminationStatusAnswer,
  ReportabilityPendingAnswer,
} from './types';

export const DEFAULT_PENDING_DAYS = 90;
export const REPORTABILITY_NOTE =
  'Each of these complaints has an adverse-event fact of YES or UNKNOWN, so a person must assess whether it is reportable. Nightround lists them only and draws no conclusion about reporting obligations.';

export const cannotView = (issueKey: string) =>
  new UserError(`You cannot view ${issueKey}, or it does not exist.`);

/** R7: the request's newest record. A request the caller cannot view reads as missing (Review Focus 1). */
export async function determinationStatus(
  payload: unknown,
  deps: Deps,
): Promise<DeterminationStatusAnswer> {
  const { issueKey } = userParse(IssueKeyOnly, payload ?? {});
  if (!(await deps.search.visible([issueKey])).has(issueKey)) throw cannotView(issueKey);
  const latest = await deps.determinations.latestFor(issueKey);
  if (!latest) {
    return {
      issueKey,
      outcome: 'NONE',
      path: null,
      decidedBy: null,
      decidedAt: null,
      dayZero: null,
      daysSinceDayZero: null,
      reportabilityNeeded: false,
      note: ACTION_NOTE,
    };
  }
  const names = await namesAsUser([latest.decidedBy], deps);
  return {
    issueKey,
    outcome: latest.outcome,
    path: latest.path,
    decidedBy: names.get(latest.decidedBy) ?? null,
    decidedAt: latest.decidedAt,
    dayZero: latest.dayZero,
    daysSinceDayZero: daysSince(latest.dayZero, today(deps)),
    reportabilityNeeded: latest.reportabilityFlag,
    note: ACTION_NOTE,
  };
}

/**
 * R11: the Automation step. It reads the determination as the rule actor (S11) and returns flat
 * outputs a later step reads as {{fetchedNightroundComplaint.<field>}}. A refusal is an `errors`
 * answer, as the S11 probe did, so the rule's audit log shows the message.
 */
export async function automationDetermination(
  payload: unknown,
  deps: Deps,
): Promise<AutomationAnswer | { errors: { message: string }[] }> {
  try {
    const status = await determinationStatus(payload, deps);
    return {
      outcome: status.outcome,
      reportabilityNeeded: status.reportabilityNeeded,
      daysSinceDayZero: status.daysSinceDayZero,
      decidedAt: status.decidedAt,
      path: status.path,
    };
  } catch (error) {
    if (error instanceof UserError) return { errors: [{ message: error.message }] };
    throw error;
  }
}

/** R7, spec §14.3: complaints that need a reportability assessment. It draws no conclusion. */
export async function reportabilityPending(
  payload: unknown,
  deps: Deps,
): Promise<ReportabilityPendingAnswer> {
  const input = userParse(PendingInput, payload ?? {});
  const projectKey = await projectForCaller(input.projectKey, await deps.settings.settings(), deps);
  const days = input.days ?? DEFAULT_PENDING_DAYS;
  const since = daysAgo(deps, days);
  const latest = await deps.determinations.latestForProject(projectKey);
  const wanted = [...latest.values()].filter(
    (r) => r.outcome === 'COMPLAINT' && r.reportabilityFlag && r.dayZero >= since,
  );
  const seen =
    wanted.length > 0 ? await deps.search.visible(wanted.map((r) => r.issueKey)) : new Map();
  const now = today(deps);
  const items = wanted
    .filter((r) => seen.has(r.issueKey))
    .sort((a, b) => a.dayZero.localeCompare(b.dayZero) || a.issueKey.localeCompare(b.issueKey))
    .map((r) => ({
      issueKey: r.issueKey,
      summary: seen.get(r.issueKey)?.summary ?? '',
      dayZero: r.dayZero,
      daysSinceDayZero: daysSince(r.dayZero, now),
      ae: r.ae,
      decidedAt: r.decidedAt,
    }));
  return { projectKey, days, ...capped(items), note: `${REPORTABILITY_NOTE} ${ACTION_NOTE}` };
}
