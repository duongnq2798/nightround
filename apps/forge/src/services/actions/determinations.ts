import { daysSince } from '../../domain/determination';
import { nearestOpen, type ReportabilityDecision, reportingOverdue } from '../../domain/reporting';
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
import { CLOCKS_NOTE, reportingAnswer, withClocksNote } from './reporting';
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
  const [latest, decisions, settings] = await Promise.all([
    deps.determinations.latestFor(issueKey),
    deps.reportability.forIssue(issueKey),
    deps.settings.settings(),
  ]);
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
      clocks: [],
      reportability: [],
      note: ACTION_NOTE,
    };
  }
  const now = today(deps);
  const reporting = await reportingAnswer(latest, decisions, settings.reportingRegimes, now, deps);
  const names = await namesAsUser([latest.decidedBy], deps);
  return {
    issueKey,
    outcome: latest.outcome,
    path: latest.path,
    decidedBy: names.get(latest.decidedBy) ?? null,
    decidedAt: latest.decidedAt,
    dayZero: latest.dayZero,
    daysSinceDayZero: daysSince(latest.dayZero, now),
    reportabilityNeeded: latest.reportabilityFlag,
    ...reporting,
    note: withClocksNote(ACTION_NOTE, reporting.clocks),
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
      nextReportingDue: nearestOpen(status.clocks)?.due ?? null,
      reportingOverdue: reportingOverdue(status.clocks),
    };
  } catch (error) {
    if (error instanceof UserError) return { errors: [{ message: error.message }] };
    throw error;
  }
}

/**
 * R7, spec §14.3 and 2026-12-11: complaints that need a reportability assessment, with their
 * clocks, nearest due date first. A complaint whose clocks are all closed (every regime of the
 * setting decided) is left out. It draws no conclusion.
 */
export async function reportabilityPending(
  payload: unknown,
  deps: Deps,
): Promise<ReportabilityPendingAnswer> {
  const input = userParse(PendingInput, payload ?? {});
  const settings = await deps.settings.settings();
  const projectKey = await projectForCaller(input.projectKey, settings, deps);
  const days = input.days ?? DEFAULT_PENDING_DAYS;
  const since = daysAgo(deps, days);
  const [latest, decisions] = await Promise.all([
    deps.determinations.latestForProject(projectKey),
    deps.reportability.forProject(projectKey),
  ]);
  const byIssue = new Map<string, ReportabilityDecision[]>();
  for (const decision of decisions) {
    byIssue.set(decision.issueKey, [...(byIssue.get(decision.issueKey) ?? []), decision]);
  }
  const wanted = [...latest.values()].filter(
    (r) => r.outcome === 'COMPLAINT' && r.reportabilityFlag && r.dayZero >= since,
  );
  const seen =
    wanted.length > 0 ? await deps.search.visible(wanted.map((r) => r.issueKey)) : new Map();
  const now = today(deps);
  const viewable = wanted.filter((r) => seen.has(r.issueKey));
  const names = await namesAsUser(
    viewable.flatMap((r) => (byIssue.get(r.issueKey) ?? []).map((d) => d.decidedBy)),
    deps,
  );
  const open = [];
  for (const r of viewable) {
    const reporting = await reportingAnswer(
      r,
      byIssue.get(r.issueKey) ?? [],
      settings.reportingRegimes,
      now,
      deps,
      names,
    );
    const nearest = nearestOpen(reporting.clocks);
    if (nearest) open.push({ r, reporting, nearest: nearest.due });
  }
  const items = open
    .sort((a, b) => a.nearest.localeCompare(b.nearest) || a.r.issueKey.localeCompare(b.r.issueKey))
    .map(({ r, reporting }) => ({
      issueKey: r.issueKey,
      summary: seen.get(r.issueKey)?.summary ?? '',
      dayZero: r.dayZero,
      daysSinceDayZero: daysSince(r.dayZero, now),
      ae: r.ae,
      decidedAt: r.decidedAt,
      ...reporting,
    }));
  return {
    projectKey,
    days,
    ...capped(items),
    note: `${REPORTABILITY_NOTE} ${CLOCKS_NOTE} ${ACTION_NOTE}`,
  };
}
