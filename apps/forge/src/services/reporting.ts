import type { DeterminationRecord } from '@nightround/contract';
import type { DecisionView, ReportingState } from '../api-types';
import { utcDay } from '../domain/budget';
import { REVIEWER_REQUIRED } from '../domain/copy';
import { buildDecision, decisionError, ReportabilityInputSchema } from '../domain/reportability';
import {
  type Regime,
  type ReportabilityDecision,
  reportingToday,
  reportingView,
} from '../domain/reporting';
import { isReviewer, type Settings } from '../domain/settings';
import type { Deps } from '../ports';
import { UserError, userParse } from './errors';

const toDecisionView = (
  decision: ReportabilityDecision,
  names: Map<string, string | null>,
): DecisionView => ({
  regime: decision.regime,
  outcome: decision.outcome,
  reportedOn: decision.reportedOn,
  reference: decision.reference,
  rationale: decision.rationale,
  decidedByName: names.get(decision.decidedBy) ?? null,
  decidedAt: decision.decidedAt,
});

/**
 * The panel's Reporting clocks section (spec 2026-12-11). Names are read as the app, as the
 * panel reads the determination's decider.
 */
export async function reportingState(
  latest: DeterminationRecord | null,
  decisions: ReportabilityDecision[],
  regimes: Regime[],
  today: string,
  deps: Pick<Deps, 'issues'>,
): Promise<ReportingState> {
  const view = reportingView(latest, decisions, regimes, today);
  const shown = view.regimes.flatMap((row) =>
    [row.decision, row.earlier, ...row.superseded].filter(
      (d): d is ReportabilityDecision => d !== null,
    ),
  );
  const accounts = [...new Set(shown.map((d) => d.decidedBy))];
  const names = new Map(
    await Promise.all(
      accounts.map(
        async (id) => [id, await deps.issues.displayName(id).catch(() => null)] as const,
      ),
    ),
  );
  return {
    regimes,
    determinationId: latest?.id ?? null,
    applies: view.applies,
    today,
    clocks: view.clocks,
    decisions: view.regimes.map((row) => ({
      regime: row.regime,
      decision: row.decision && toDecisionView(row.decision, names),
      superseded: row.superseded.map((d) => toDecisionView(d, names)),
      earlier: row.earlier && toDecisionView(row.earlier, names),
    })),
    open: view.open,
  };
}

/**
 * Appends one reportability decision for the request (spec 2026-12-11), in the caller's name:
 * a designated reviewer only, on the newest determination, which must be a complaint with the
 * reportability flag. Nothing is ever updated; a later decision for the regime supersedes it.
 */
export async function recordReportability(
  ctx: { issueKey: string; accountId: string; localToday?: unknown },
  payload: unknown,
  settings: Settings,
  deps: Deps,
): Promise<ReportabilityDecision> {
  const reviewer = isReviewer(settings, ctx.accountId);
  if (!reviewer) throw new UserError(REVIEWER_REQUIRED);
  // Written as the user: the caller must be able to view the request it decides on.
  if (!(await deps.issues.read(ctx.issueKey, 'user'))) {
    throw new UserError('You cannot view this request.');
  }
  const input = userParse(ReportabilityInputSchema, payload);
  const now = deps.clock();
  const denied = decisionError(input, {
    isReviewer: reviewer,
    latest: await deps.determinations.latestFor(ctx.issueKey),
    regimes: settings.reportingRegimes,
    // I3: the report date may be the reviewer's own today, a day ahead of UTC.
    today: reportingToday(utcDay(now), ctx.localToday),
  });
  if (denied) throw new UserError(denied);
  const decision = buildDecision(input, {
    id: deps.ids(),
    issueKey: ctx.issueKey,
    decidedBy: ctx.accountId,
    decidedAt: now.toISOString(),
  });
  await deps.reportability.insert(decision);
  deps.log.info('reportability recorded', {
    issueKey: decision.issueKey,
    regime: decision.regime,
    outcome: decision.outcome,
  });
  return decision;
}
