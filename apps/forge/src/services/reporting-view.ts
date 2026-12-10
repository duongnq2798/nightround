import type { ReportingPage, ReportingRow } from '../api-types';
import { utcDay } from '../domain/budget';
import { decisionsByIssue, nearestOpen, reportingView } from '../domain/reporting';
import { isProtected } from '../domain/settings';
import type { Deps } from '../ports';

/** The Reporting tab shows at most this many requests; `more` counts the rest. */
export const MAX_REPORTING_ROWS = 500;

/**
 * Spec 2026-12-11, the Night round page's Reporting tab: every complaint of the project with an
 * open reporting clock, nearest due date first (so the overdue ones lead), each with its nearest
 * clock. Read only, and only requests the caller can view.
 */
export async function getReporting(
  ctx: { projectKey: string; accountId: string },
  deps: Deps,
): Promise<ReportingPage> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, ctx.projectKey)) return { rows: [], more: 0 };
  const today = utcDay(deps.clock());
  const [latest, decisions] = await Promise.all([
    deps.determinations.latestForProject(ctx.projectKey),
    deps.reportability.forProject(ctx.projectKey),
  ]);
  const byIssue = decisionsByIssue(decisions);
  const open: Omit<ReportingRow, 'summary'>[] = [];
  for (const record of latest.values()) {
    const view = reportingView(
      record,
      byIssue.get(record.issueKey) ?? [],
      settings.reportingRegimes,
      today,
    );
    const nearest = nearestOpen(view.clocks);
    if (!nearest) continue;
    open.push({
      issueKey: record.issueKey,
      dayZero: record.dayZero,
      nearest,
      openClocks: view.clocks.filter((clock) => clock.status !== 'closed').length,
    });
  }
  if (open.length === 0) return { rows: [], more: 0 };
  const seen = await deps.search.visible(open.map((row) => row.issueKey));
  const rows = open
    .filter((row) => seen.has(row.issueKey))
    .sort(
      (a, b) => a.nearest.due.localeCompare(b.nearest.due) || a.issueKey.localeCompare(b.issueKey),
    )
    .map((row) => ({ ...row, summary: seen.get(row.issueKey)?.summary ?? '' }));
  return {
    rows: rows.slice(0, MAX_REPORTING_ROWS),
    more: Math.max(0, rows.length - MAX_REPORTING_ROWS),
  };
}
