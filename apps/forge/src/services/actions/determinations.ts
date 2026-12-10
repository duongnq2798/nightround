import { daysSince } from '../../domain/determination';
import { nearestOpen, reportingOverdue } from '../../domain/reporting';
import type { Deps } from '../../ports';
import { UserError, userParse } from '../errors';
import { openComplaints } from '../reporting-view';
import {
  ACTION_NOTE,
  capped,
  IssueKeyOnly,
  MAX_ACTION_ITEMS,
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

/** Said when the project had more flagged complaints than one read takes (I2). */
export const TRUNCATED_NOTE =
  'This project has more flagged complaints than Nightround reads at once, so older ones may be missing from this list.';

/**
 * R7, spec §14.3 and 2026-12-11: every complaint with an open unconditional reporting clock,
 * whatever its age (fix round 1, I4), nearest due date first, as the Reporting tab lists them.
 * A complaint whose clocks are all closed (every regime of the setting decided) is left out.
 * Dates are UTC. It draws no conclusion.
 */
export async function reportabilityPending(
  payload: unknown,
  deps: Deps,
): Promise<ReportabilityPendingAnswer> {
  const input = userParse(PendingInput, payload ?? {});
  const settings = await deps.settings.settings();
  const projectKey = await projectForCaller(input.projectKey, settings, deps);
  const now = today(deps);
  const { open, truncated } = await openComplaints(
    projectKey,
    settings.reportingRegimes,
    now,
    deps,
  );
  // Only the first page is built; `more` still counts every open complaint left out.
  const page = open.slice(0, MAX_ACTION_ITEMS);
  const names = await namesAsUser(
    page.flatMap((c) => c.decisions.map((d) => d.decidedBy)),
    deps,
  );
  const items = [];
  for (const { record, decisions, summary } of page) {
    items.push({
      issueKey: record.issueKey,
      summary,
      dayZero: record.dayZero,
      daysSinceDayZero: daysSince(record.dayZero, now),
      ae: record.ae,
      decidedAt: record.decidedAt,
      ...(await reportingAnswer(record, decisions, settings.reportingRegimes, now, deps, names)),
    });
  }
  const notes = [
    REPORTABILITY_NOTE,
    CLOCKS_NOTE,
    ...(truncated ? [TRUNCATED_NOTE] : []),
    ACTION_NOTE,
  ];
  const kept = capped(items);
  return {
    projectKey,
    items: kept.items,
    more: kept.more + open.length - page.length,
    truncated,
    note: notes.join(' '),
  };
}
