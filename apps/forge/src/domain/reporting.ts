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

/**
 * The condition texts of the spec. The remedial-action and public-health clocks start when the
 * manufacturer becomes aware of the need or the threat, which may be later than day 0: their date
 * here is the earliest it can fall. The two malfunction texts (review M1) say when a malfunction
 * alone is reportable; those clocks still drive the nearest deadline.
 */
export const CONDITIONS = {
  remedial:
    'only if remedial action is needed to prevent an unreasonable risk of substantial harm, or FDA asked in writing; this clock starts when you become aware of that need or receive that request, which may be later than day 0',
  unanticipated: 'only if the deterioration in health was unanticipated',
  publicHealth:
    'only for a serious public health threat; this clock starts when you become aware of the threat, which may be later than day 0',
  malfunctionFda:
    'only if a recurrence of the malfunction would be likely to cause or contribute to a death or serious injury',
  malfunctionEu:
    'only if the malfunction led, might have led or might lead to a death or a serious deterioration in health',
} as const;

const flagged = (fact: Tri) => fact !== 'NO';
const anyFact = (ae: AeFacts) =>
  flagged(ae.death) || flagged(ae.seriousInjury) || flagged(ae.malfunction);

/**
 * How a clock applies. `conditional` clocks (803.53, Art. 87(4), and Art. 87(5) for a serious
 * injury alone) apply only if their condition does: they are listed with their condition but never
 * set the nearest deadline or "overdue" (fix round 1, B1). `condition` alone, on an unconditional
 * clock, says when a malfunction by itself is reportable.
 */
interface Applies {
  condition: string | null;
  conditional: boolean;
}

interface ClockRule {
  regime: Regime;
  rule: string;
  days: number;
  workDays: boolean;
  /** undefined: the clock does not apply. */
  when: (ae: AeFacts) => Applies | undefined;
}

const malfunctionOnly = (ae: AeFacts) =>
  !flagged(ae.death) && !flagged(ae.seriousInjury) && flagged(ae.malfunction);

const conditional = (condition: string) => (ae: AeFacts) =>
  anyFact(ae) ? { condition, conditional: true } : undefined;

/** Applies to any flagged fact; when the malfunction is the only one, with its condition. */
const unconditional = (malfunction: string) => (ae: AeFacts) =>
  anyFact(ae)
    ? { condition: malfunctionOnly(ae) ? malfunction : null, conditional: false }
    : undefined;

/** The spec's table, in its order. */
const RULES: readonly ClockRule[] = [
  {
    regime: 'FDA',
    rule: '21 CFR 803.50(a)',
    days: 30,
    workDays: false,
    when: unconditional(CONDITIONS.malfunctionFda),
  },
  {
    regime: 'FDA',
    rule: '21 CFR 803.53',
    days: 5,
    workDays: true,
    when: conditional(CONDITIONS.remedial),
  },
  {
    regime: 'EU_MDR',
    rule: 'Art. 87(3)',
    days: 15,
    workDays: false,
    when: unconditional(CONDITIONS.malfunctionEu),
  },
  {
    regime: 'EU_MDR',
    rule: 'Art. 87(5)',
    days: 10,
    workDays: false,
    // A death needs no condition; a serious injury alone counts only if it was unanticipated.
    when: (ae) =>
      flagged(ae.death)
        ? { condition: null, conditional: false }
        : flagged(ae.seriousInjury)
          ? { condition: CONDITIONS.unanticipated, conditional: true }
          : undefined,
  },
  {
    regime: 'EU_MDR',
    rule: 'Art. 87(4)',
    days: 2,
    workDays: false,
    when: conditional(CONDITIONS.publicHealth),
  },
];

/** `passed`: a conditional clock's date has gone by; it is never called overdue. */
export type ClockStatus = 'due' | 'due-today' | 'overdue' | 'passed' | 'closed';

export interface ReportingClock {
  regime: Regime;
  rule: string;
  due: string;
  status: ClockStatus;
  /** Days from today to the due date; negative when it has passed. */
  daysLeft: number;
  condition: string | null;
  /** Applies only if its condition does: never the nearest deadline, never overdue. */
  conditional: boolean;
}

export function clockStatus(
  due: string,
  today: string,
  closed: boolean,
  conditional = false,
): { status: ClockStatus; daysLeft: number } {
  const daysLeft = dayDiff(today, due);
  if (closed) return { status: 'closed', daysLeft };
  if (daysLeft > 0) return { status: 'due', daysLeft };
  if (daysLeft === 0) return { status: 'due-today', daysLeft };
  return { status: conditional ? 'passed' : 'overdue', daysLeft };
}

/** The clocks of the selected regimes, in the table's order; a decided regime's clocks are closed. */
export function reportingClocks(
  input: { dayZero: string; ae: AeFacts },
  options: { regimes: readonly Regime[]; closed?: readonly Regime[]; today: string },
): ReportingClock[] {
  const regimes = normalizeRegimes(options.regimes);
  return RULES.filter((rule) => regimes.includes(rule.regime)).flatMap((rule) => {
    const applies = rule.when(input.ae);
    if (applies === undefined) return [];
    const due = rule.workDays
      ? addWorkDays(input.dayZero, rule.days)
      : addCalendarDays(input.dayZero, rule.days);
    const closed = options.closed?.includes(rule.regime) ?? false;
    return [
      {
        regime: rule.regime,
        rule: rule.rule,
        due,
        ...clockStatus(due, options.today, closed, applies.conditional),
        condition: applies.condition,
        conditional: applies.conditional,
      },
    ];
  });
}

/** An open clock with no condition: only these set the nearest deadline and "overdue" (B1). */
const drives = (clock: ReportingClock) => clock.status !== 'closed' && !clock.conditional;

/**
 * The open unconditional clock with the earliest due date (the table's order breaks a tie), or
 * null. Every regime with clocks has one, so null means every regime is decided.
 */
export function nearestOpen(clocks: readonly ReportingClock[]): ReportingClock | null {
  let nearest: ReportingClock | null = null;
  for (const clock of clocks) {
    if (!drives(clock)) continue;
    if (!nearest || clock.due < nearest.due) nearest = clock;
  }
  return nearest;
}

/** Some open unconditional clock is past its date. */
export const reportingOverdue = (clocks: readonly ReportingClock[]) =>
  clocks.some((clock) => drives(clock) && clock.status === 'overdue');

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The date the clocks are read on (fix round 1, I3): the caller's local calendar date when it is
 * within one day of the UTC date, so a reviewer east or west of UTC sees their own today; the UTC
 * date otherwise.
 */
export function reportingToday(utcToday: string, localToday: unknown): string {
  if (typeof localToday !== 'string' || !ISO_DAY.test(localToday)) return utcToday;
  // A date such as 2026-02-30 does not read back as itself; 2026-13-45 does not read at all.
  if (Number.isNaN(Date.parse(localToday)) || addCalendarDays(localToday, 0) !== localToday) {
    return utcToday;
  }
  return Math.abs(dayDiff(utcToday, localToday)) <= 1 ? localToday : utcToday;
}

const isNewer = (a: ReportabilityDecision, b: ReportabilityDecision) =>
  a.decidedAt === b.decidedAt ? a.id > b.id : a.decidedAt > b.decidedAt;

/** Newest first. */
const byNewest = (a: ReportabilityDecision, b: ReportabilityDecision) =>
  isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0;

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
  /**
   * Each selected regime with its current decision, the older decisions on the same determination
   * it supersedes (newest first), and, while undecided, the newest one on an older determination.
   */
  regimes: {
    regime: Regime;
    decision: ReportabilityDecision | null;
    superseded: ReportabilityDecision[];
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
  const rows = selected.map((regime) => {
    const decision = current[regime] ?? null;
    return {
      regime,
      decision,
      superseded: decisions
        .filter((d) => d.determinationId === latest.id && d.regime === regime && d !== decision)
        .sort(byNewest),
      earlier: decision ? null : (older[regime] ?? null),
    };
  });
  const closed = rows.filter((row) => row.decision).map((row) => row.regime);
  return {
    applies: true,
    clocks: reportingClocks(latest, { regimes: selected, closed, today }),
    regimes: rows,
    open: rows.some((row) => !row.decision),
  };
}
