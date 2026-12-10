// Every string of the Reporting clocks section and its Record reportability form (spec
// 2026-12-11). No DOM and no JSX; the run-time imports are pure domain files, so Vitest checks
// this file (test/ui/reporting-labels.test.ts).
import type { AeFacts } from '@nightround/contract';
import type { DecisionView, ReportabilityPayload, ReportingState } from '../../../../src/api-types';
import {
  DECISION_ERRORS,
  MAX_DECISION_RATIONALE,
  MAX_REFERENCE,
} from '../../../../src/domain/reportability-copy';
import {
  type DecisionOutcome,
  nearestOpen,
  REGIME_LABEL,
  type Regime,
  type ReportingClock,
  reportingClocks,
} from '../../../../src/domain/reporting';
import { type Appearance, shortTime } from './labels';
import type { NoticeTone } from './notice-tone';

export const REPORTING = {
  heading: 'Reporting clocks',
  /** The spec's heading line, word for word. */
  lead: 'Deadlines if reportable. A person decides; Nightround computes dates from day 0 and files nothing.',
  clocksLabel: 'Reporting clocks of this complaint',
  decisionsHeading: 'Reportability decisions',
  rationale: (text: string) => `Rationale: ${text}`,
  record: (regime: Regime) => `Record reportability for ${REGIME_LABEL[regime]}`,
  /** Fix round 1, I1: a reviewer corrects a decision by recording a newer one. */
  change: 'Change decision',
  changeLabel: (regime: Regime) => `Change decision for ${REGIME_LABEL[regime]}`,
  changeHeading: (regime: Regime) => `Change reportability: ${REGIME_LABEL[regime]}`,
  formHeading: (regime: Regime) => `Record reportability: ${REGIME_LABEL[regime]}`,
  outcomeLegend: 'Decision',
  reportedOnLabel: 'Date the report was sent',
  referenceLabel: `Reference (optional, at most ${MAX_REFERENCE} characters, for example the MDR report number)`,
  rationaleRequired: 'Rationale (required)',
  rationaleOptional: 'Rationale (optional)',
  submit: 'Review decision',
  /** Fix round 1, I1: the step before the append-only write. */
  confirmQuestion:
    'Record this decision? It is kept permanently; a later decision supersedes it but does not erase it.',
  confirm: 'Record decision',
  /** N3: a refused write, said inside the confirm notice. */
  notRecorded: (message: string) => `Not recorded: ${message}`,
  back: 'Back to the form',
  cancel: 'Cancel',
  checkForm: 'Check the form',
  readOnly: 'A complaint reviewer records reportability.',
  recorded: (regime: Regime) => `Reportability for ${REGIME_LABEL[regime]} recorded.`,
  /** Review M5: a newer determination starts the clocks again, by design. */
  reopenWarning:
    'Recording a new determination reopens the reporting clocks: each regime needs a decision again.',
  /** Fix round 1, B1: what a conditional clock's date means. */
  conditionalNote:
    'A clock with a condition applies only if its condition does; its date is the earliest it can fall.',
} as const;

export const OUTCOME_OPTIONS: readonly { value: DecisionOutcome; label: string }[] = [
  { value: 'REPORTED', label: 'Reported' },
  { value: 'NOT_REPORTABLE', label: 'Not reportable' },
  { value: 'NOT_APPLICABLE', label: 'Not applicable: the device is not on this market' },
];

export const clockRule = (clock: Pick<ReportingClock, 'regime' | 'rule'>) =>
  `${REGIME_LABEL[clock.regime]} ${clock.rule}`;

/** M2: the date with its label, so a screen reader hears what it is. */
export const dueText = (clock: Pick<ReportingClock, 'due'>) => `due ${clock.due}`;

const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);

export function clockStatusText(clock: Pick<ReportingClock, 'status' | 'daysLeft'>): string {
  switch (clock.status) {
    case 'closed':
      return 'Closed';
    case 'due-today':
      return 'Due today';
    case 'overdue':
      return `Overdue by ${days(-clock.daysLeft)}`;
    case 'passed':
      return `Date passed ${days(-clock.daysLeft)} ago`;
    default:
      return `Due in ${days(clock.daysLeft)}`;
  }
}

const APPEARANCE: Record<ReportingClock['status'], Appearance> = {
  due: 'inprogress',
  'due-today': 'moved',
  overdue: 'removed',
  passed: 'default',
  closed: 'default',
};

/** A conditional clock never shows the colours of a deadline that is running (B1). */
export const clockAppearance = (clock: Pick<ReportingClock, 'status' | 'conditional'>) =>
  clock.conditional ? 'default' : APPEARANCE[clock.status];

/** M2: success once every regime is decided, information otherwise; never a warning for routine state. */
export const sectionTone = (reporting: Pick<ReportingState, 'open'>): NoticeTone =>
  reporting.open ? 'information' : 'success';

/** A clock's condition as a sentence: "Only for a serious public health threat." */
export const conditionText = (condition: string | null) =>
  condition === null ? null : `${condition.charAt(0).toUpperCase()}${condition.slice(1)}.`;

function outcomeText(decision: Pick<DecisionView, 'outcome' | 'reportedOn' | 'reference'>) {
  if (decision.outcome === 'REPORTED') {
    const reference = decision.reference ? `, reference ${decision.reference}` : '';
    return `reported on ${decision.reportedOn ?? 'an unrecorded date'}${reference}`;
  }
  return decision.outcome === 'NOT_REPORTABLE'
    ? 'not reportable'
    : 'not applicable, the device is not on this market';
}

/** "FDA: reported on 2026-11-29. Recorded by Riley Reviewer on 2026-11-30 03:01 UTC." */
export const decisionLine = (decision: DecisionView) =>
  `${REGIME_LABEL[decision.regime]}: ${outcomeText(decision)}. Recorded by ${decision.decidedByName ?? 'a reviewer'} on ${shortTime(decision.decidedAt)}.`;

export const undecidedLine = (regime: Regime) =>
  `${REGIME_LABEL[regime]}: no reportability decision recorded yet.`;

/** A newer determination starts the clocks again; its regime's older decision no longer counts. */
const SHORT_OUTCOME: Record<DecisionOutcome, string> = {
  REPORTED: 'reported',
  NOT_REPORTABLE: 'not reportable',
  NOT_APPLICABLE: 'not applicable',
};

export const earlierLine = (decision: DecisionView) =>
  `A decision on an earlier determination (${SHORT_OUTCOME[decision.outcome]}, ${decision.decidedAt.slice(0, 10)}) no longer closes these clocks.`;

/** I1: an older decision on the same determination, kept in the history. */
export const supersededLine = (decision: DecisionView) =>
  `Superseded: ${SHORT_OUTCOME[decision.outcome]}${decision.outcome === 'REPORTED' && decision.reportedOn ? ` on ${decision.reportedOn}` : ''}, recorded by ${decision.decidedByName ?? 'a reviewer'} on ${shortTime(decision.decidedAt)}.`;

const CONFIRM_OUTCOME: Record<DecisionOutcome, string> = {
  REPORTED: 'Reported',
  NOT_REPORTABLE: 'Not reportable',
  NOT_APPLICABLE: 'Not applicable (the device is not on this market)',
};

/** I1 and fix round 2, N3: every field the write will keep, each with its label. */
export function confirmLines(payload: ReportabilityPayload): string[] {
  return [
    `Regime: ${REGIME_LABEL[payload.regime]}`,
    `Decision: ${CONFIRM_OUTCOME[payload.outcome]}`,
    ...(payload.reportedOn ? [`${REPORTING.reportedOnLabel}: ${payload.reportedOn}`] : []),
    ...(payload.reference ? [`Reference: ${payload.reference}`] : []),
    ...(payload.rationale ? [`Rationale: ${payload.rationale}`] : []),
  ];
}

export interface DecisionForm {
  outcome: DecisionOutcome | null;
  reportedOn: string;
  reference: string;
  rationale: string;
}
export type DecisionField = 'outcome' | 'reportedOn' | 'reference' | 'rationale';

export const emptyDecisionForm = (): DecisionForm => ({
  outcome: null,
  reportedOn: '',
  reference: '',
  rationale: '',
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The server's checks (domain/reportability.ts), in its words, before the call. */
export function decisionFormIssues(
  form: DecisionForm,
  ctx: { dayZero: string; today: string },
): { field: DecisionField; text: string }[] {
  if (!form.outcome) return [{ field: 'outcome', text: DECISION_ERRORS.outcome }];
  const issues: { field: DecisionField; text: string }[] = [];
  if (form.outcome === 'REPORTED') {
    const date = form.reportedOn.trim();
    if (!ISO_DATE.test(date)) {
      issues.push({ field: 'reportedOn', text: DECISION_ERRORS.reportedOn });
    } else if (date < ctx.dayZero) {
      issues.push({ field: 'reportedOn', text: DECISION_ERRORS.beforeDayZero(ctx.dayZero) });
    } else if (date > ctx.today) {
      issues.push({ field: 'reportedOn', text: DECISION_ERRORS.future });
    }
    if (form.reference.trim().length > MAX_REFERENCE) {
      issues.push({ field: 'reference', text: DECISION_ERRORS.reference });
    }
  } else if (form.outcome === 'NOT_REPORTABLE' && !form.rationale.trim()) {
    issues.push({ field: 'rationale', text: DECISION_ERRORS.rationale });
  } else if (form.rationale.trim().length > MAX_DECISION_RATIONALE) {
    // M9: the field does not cut a long paste, so the person sees this instead.
    issues.push({ field: 'rationale', text: DECISION_ERRORS.rationaleLength });
  }
  return issues;
}

/** The payload of a valid form, with only the fields of its outcome; null while it has issues. */
export function toDecisionPayload(
  form: DecisionForm,
  ctx: { determinationId: string; regime: Regime; dayZero: string; today: string },
): ReportabilityPayload | null {
  if (!form.outcome || decisionFormIssues(form, ctx).length > 0) return null;
  const base = { determinationId: ctx.determinationId, regime: ctx.regime, outcome: form.outcome };
  if (form.outcome === 'REPORTED') {
    const reference = form.reference.trim();
    return {
      ...base,
      reportedOn: form.reportedOn.trim(),
      ...(reference ? { reference } : {}),
    };
  }
  const rationale = form.rationale.trim();
  return rationale ? { ...base, rationale } : base;
}

/** The caller's local calendar date, sent as `localToday` so the clocks read on it (I3). */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The determination form's line before a complaint is recorded: the nearest deadline with no
 * condition the clocks would give, from the day 0 and facts chosen so far (B1).
 */
export function formPreview(
  input: { dayZero: string; ae: AeFacts },
  regimes: readonly Regime[],
  today: string,
): string {
  const lead = 'Reporting clocks will run from day 0.';
  // The date field is blank or half typed while the reviewer edits it.
  if (!ISO_DATE.test(input.dayZero) || Number.isNaN(Date.parse(input.dayZero))) return lead;
  const nearest = nearestOpen(reportingClocks(input, { regimes, today }));
  if (!nearest) return lead;
  return `${lead} Nearest deadline if reportable: ${clockRule(nearest)}, ${nearest.due} (${clockStatusText(nearest).toLowerCase()}).`;
}
