import type { DeterminationRecord } from '@nightround/contract';
import type { ReportingPage, ReportingRow } from '../api-types';
import { utcDay } from '../domain/budget';
import {
  decisionsByIssue,
  nearestOpen,
  type Regime,
  type ReportabilityDecision,
  type ReportingClock,
  type ReportingView,
  reportingToday,
  reportingView,
} from '../domain/reporting';
import { isProtected } from '../domain/settings';
import type { Deps } from '../ports';

/** The Reporting tab shows at most this many requests; `more` counts the rest. */
export const MAX_REPORTING_ROWS = 500;

/** One viewable complaint with an open unconditional clock. */
export interface OpenComplaint {
  record: DeterminationRecord;
  decisions: ReportabilityDecision[];
  view: ReportingView;
  nearest: ReportingClock;
  summary: string;
}

/**
 * Every complaint of the project with an open unconditional reporting clock that the caller can
 * view, nearest due date first (so the overdue ones lead), then by key. The Reporting tab and
 * list-reportability-pending both read this, so they agree (fix round 1, I4). Decisions are read
 * for exactly these requests (I2); `truncated` says the project had more flagged complaints than
 * one read takes.
 */
export async function openComplaints(
  projectKey: string,
  regimes: readonly Regime[],
  today: string,
  deps: Deps,
): Promise<{ open: OpenComplaint[]; truncated: boolean }> {
  const { records, truncated } = await deps.determinations.flaggedComplaints(projectKey, regimes);
  if (records.length === 0) return { open: [], truncated };
  const byIssue = decisionsByIssue(
    await deps.reportability.forIssues(records.map((record) => record.issueKey)),
  );
  const candidates: Omit<OpenComplaint, 'summary'>[] = [];
  for (const record of records) {
    const decisions = byIssue.get(record.issueKey) ?? [];
    const view = reportingView(record, decisions, regimes, today);
    const nearest = nearestOpen(view.clocks);
    if (nearest) candidates.push({ record, decisions, view, nearest });
  }
  if (candidates.length === 0) return { open: [], truncated };
  const seen = await deps.search.visible(candidates.map((c) => c.record.issueKey));
  const open = candidates
    .filter((c) => seen.has(c.record.issueKey))
    .sort(
      (a, b) =>
        a.nearest.due.localeCompare(b.nearest.due) ||
        a.record.issueKey.localeCompare(b.record.issueKey),
    )
    .map((c) => ({ ...c, summary: seen.get(c.record.issueKey)?.summary ?? '' }));
  return { open, truncated };
}

/**
 * Spec 2026-12-11, the Night round page's Reporting tab: each complaint with an open reporting
 * clock and its nearest unconditional one. Read only. The clocks are read on the caller's local
 * date when it is within a day of UTC (I3).
 */
export async function getReporting(
  ctx: { projectKey: string; accountId: string },
  deps: Deps,
  options: { localToday?: unknown } = {},
): Promise<ReportingPage> {
  const settings = await deps.settings.settings();
  const today = reportingToday(utcDay(deps.clock()), options.localToday);
  if (!isProtected(settings, ctx.projectKey)) {
    return { rows: [], more: 0, truncated: false, today };
  }
  const { open, truncated } = await openComplaints(
    ctx.projectKey,
    settings.reportingRegimes,
    today,
    deps,
  );
  const rows: ReportingRow[] = open.map(({ record, view, nearest, summary }) => ({
    issueKey: record.issueKey,
    summary,
    dayZero: record.dayZero,
    nearest,
    openClocks: view.clocks.filter((clock) => clock.status !== 'closed' && !clock.conditional)
      .length,
  }));
  return {
    rows: rows.slice(0, MAX_REPORTING_ROWS),
    more: Math.max(0, rows.length - MAX_REPORTING_ROWS),
    truncated,
    today,
  };
}
