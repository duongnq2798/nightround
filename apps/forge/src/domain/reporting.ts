// Reporting clocks (spec 2026-12-11-nightround-reporting-clocks.md). The dates a deadline would
// fall on if the event is reportable, counted from the day 0 a person confirmed. Nightround never
// says whether an event is reportable. Pure: dates are 'YYYY-MM-DD' in UTC and `today` is passed
// in. No run-time imports beyond work-days.ts: the panel bundles this file.
import type { AeFacts, DeterminationRecord, Tri } from '@nightround/contract';
import { addCalendarDays, addWorkDays, dayDiff } from './work-days';

export const REGIMES = ['FDA', 'EU_MDR'] as const;
export type Regime = (typeof REGIMES)[number];
export const REGIME_LABEL: Record<Regime, string> = { FDA: 'FDA', EU_MDR: 'EU MDR' };

/** The setting's regimes once each, in the FDA, EU MDR order. */
export const normalizeRegimes = (regimes: readonly Regime[]): Regime[] =>
  REGIMES.filter((regime) => regimes.includes(regime));

export const DECISION_OUTCOMES = ['REPORTED', 'NOT_REPORTABLE', 'NOT_APPLICABLE'] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];

/** One row of the append-only `reportability_decision` table. */
export interface ReportabilityDecision {
  id: string;
  issueKey: string;
  determinationId: string;
  regime: Regime;
  outcome: DecisionOutcome;
  /** REPORTED only: the date the report was sent. */
  reportedOn: string | null;
  /** REPORTED only, optional: for example an MDR report number. */
  reference: string | null;
  /** Required for NOT_REPORTABLE, optional for NOT_APPLICABLE. */
  rationale: string | null;
  decidedBy: string;
  decidedAt: string;
}

/** The condition texts of the spec, verbatim. */
export const CONDITIONS = {
  remedial:
    'only if remedial action is needed to prevent an unreasonable risk of substantial harm, or FDA asked in writing',
  unanticipated: 'only if the deterioration in health was unanticipated',
  publicHealth: 'only for a serious public health threat',
} as const;

const flagged = (fact: Tri) => fact !== 'NO';
const anyFact = (ae: AeFacts) =>
  flagged(ae.death) || flagged(ae.seriousInjury) || flagged(ae.malfunction);

interface ClockRule {
  regime: Regime;
  rule: string;
  days: number;
  workDays: boolean;
  /** undefined: the clock does not apply; otherwise its condition, or null for none. */
  when: (ae: AeFacts) => string | null | undefined;
}

const always = (condition: string | null) => (ae: AeFacts) => (anyFact(ae) ? condition : undefined);

/** The spec's table, in its order. */
const RULES: readonly ClockRule[] = [
  { regime: 'FDA', rule: '21 CFR 803.50(a)', days: 30, workDays: false, when: always(null) },
  {
    regime: 'FDA',
    rule: '21 CFR 803.53',
    days: 5,
    workDays: true,
    when: always(CONDITIONS.remedial),
  },
  { regime: 'EU_MDR', rule: 'Art. 87(3)', days: 15, workDays: false, when: always(null) },
  {
    regime: 'EU_MDR',
    rule: 'Art. 87(5)',
    days: 10,
    workDays: false,
    // A death needs no condition; a serious injury alone counts only if it was unanticipated.
    when: (ae) =>
      flagged(ae.death) ? null : flagged(ae.seriousInjury) ? CONDITIONS.unanticipated : undefined,
  },
  {
    regime: 'EU_MDR',
    rule: 'Art. 87(4)',
    days: 2,
    workDays: false,
    when: always(CONDITIONS.publicHealth),
  },
];

export type ClockStatus = 'due' | 'due-today' | 'overdue' | 'closed';

export interface ReportingClock {
  regime: Regime;
  rule: string;
  due: string;
  status: ClockStatus;
  /** Days from today to the due date; negative when it has passed. */
  daysLeft: number;
  condition: string | null;
}

export function clockStatus(
  due: string,
  today: string,
  closed: boolean,
): { status: ClockStatus; daysLeft: number } {
  const daysLeft = dayDiff(today, due);
  if (closed) return { status: 'closed', daysLeft };
  if (daysLeft > 0) return { status: 'due', daysLeft };
  return { status: daysLeft === 0 ? 'due-today' : 'overdue', daysLeft };
}

/** The clocks of the selected regimes, in the table's order; a decided regime's clocks are closed. */
export function reportingClocks(
  input: { dayZero: string; ae: AeFacts },
  options: { regimes: readonly Regime[]; closed?: readonly Regime[]; today: string },
): ReportingClock[] {
  const regimes = normalizeRegimes(options.regimes);
  return RULES.filter((rule) => regimes.includes(rule.regime)).flatMap((rule) => {
    const condition = rule.when(input.ae);
    if (condition === undefined) return [];
    const due = rule.workDays
      ? addWorkDays(input.dayZero, rule.days)
      : addCalendarDays(input.dayZero, rule.days);
    const closed = options.closed?.includes(rule.regime) ?? false;
    return [
      {
        regime: rule.regime,
        rule: rule.rule,
        due,
        ...clockStatus(due, options.today, closed),
        condition,
      },
    ];
  });
}

/** The open clock with the earliest due date (the table's order breaks a tie), or null. */
export function nearestOpen(clocks: readonly ReportingClock[]): ReportingClock | null {
  let nearest: ReportingClock | null = null;
  for (const clock of clocks) {
    if (clock.status === 'closed') continue;
    if (!nearest || clock.due < nearest.due) nearest = clock;
  }
  return nearest;
}

export const reportingOverdue = (clocks: readonly ReportingClock[]) =>
  clocks.some((clock) => clock.status === 'overdue');

const isNewer = (a: ReportabilityDecision, b: ReportabilityDecision) =>
  a.decidedAt === b.decidedAt ? a.id > b.id : a.decidedAt > b.decidedAt;

function newestPerRegime(decisions: readonly ReportabilityDecision[]) {
  const newest: Partial<Record<Regime, ReportabilityDecision>> = {};
  for (const decision of decisions) {
    const best = newest[decision.regime];
    if (!best || isNewer(decision, best)) newest[decision.regime] = decision;
  }
  return newest;
}

/** The newest decision per regime tied to this determination; older determinations' decisions no longer count. */
export const currentDecisions = (
  decisions: readonly ReportabilityDecision[],
  determinationId: string,
) => newestPerRegime(decisions.filter((d) => d.determinationId === determinationId));

/** Decisions grouped by request, each list in the order given. */
export function decisionsByIssue(
  decisions: readonly ReportabilityDecision[],
): Map<string, ReportabilityDecision[]> {
  const grouped = new Map<string, ReportabilityDecision[]>();
  for (const decision of decisions) {
    const list = grouped.get(decision.issueKey);
    if (list) list.push(decision);
    else grouped.set(decision.issueKey, [decision]);
  }
  return grouped;
}

export interface ReportingView {
  /** A complaint with the reportability flag: the clocks run. */
  applies: boolean;
  clocks: ReportingClock[];
  /** Each selected regime with its current decision, and the newest one on an older determination. */
  regimes: {
    regime: Regime;
    decision: ReportabilityDecision | null;
    earlier: ReportabilityDecision | null;
  }[];
  /** Some selected regime has no current decision. */
  open: boolean;
}

/** What the panel, the actions and the Reporting tab show for one request. */
export function reportingView(
  latest: DeterminationRecord | null,
  decisions: readonly ReportabilityDecision[],
  regimes: readonly Regime[],
  today: string,
): ReportingView {
  if (latest?.outcome !== 'COMPLAINT' || !latest.reportabilityFlag) {
    return { applies: false, clocks: [], regimes: [], open: false };
  }
  const selected = normalizeRegimes(regimes);
  const current = currentDecisions(decisions, latest.id);
  const older = newestPerRegime(decisions.filter((d) => d.determinationId !== latest.id));
  const rows = selected.map((regime) => ({
    regime,
    decision: current[regime] ?? null,
    earlier: current[regime] ? null : (older[regime] ?? null),
  }));
  const closed = rows.filter((row) => row.decision).map((row) => row.regime);
  return {
    applies: true,
    clocks: reportingClocks(latest, { regimes: selected, closed, today }),
    regimes: rows,
    open: rows.some((row) => !row.decision),
  };
}
