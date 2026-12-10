import type {
  Category,
  DeterminationRecord,
  Evidence,
  Outcome,
  Verdict,
} from '@nightround/contract';
import type { DecisionOutcome, Regime, ReportingClock } from '../../domain/reporting';
import type { FindingStatus } from '../../ports';

type Ae = DeterminationRecord['ae'];

export interface ScreenTextAnswer {
  verdict: Verdict;
  score: number;
  harmSignal: boolean;
  howTo: boolean;
  categories: Category[];
  evidence: Evidence[];
  mode: 'rules-only';
  rulesVersion: string;
  note: string;
}

export interface UdiItem {
  issuer: 'GS1' | 'HIBCC';
  raw: string;
  di: string;
  lot: string | null;
  serial: string | null;
  expiry: string | null;
  manufactured: string | null;
  valid: boolean;
  errors: string[];
}
export interface UdiAnswer {
  udis: UdiItem[];
  udisMore: number;
  lots: string[];
  lotsMore: number;
  note: string;
}

/**
 * Spec 2026-12-11: the date a deadline would fall on if the event is reportable (UTC), with its
 * rule, its status (due, due-today, overdue, passed or closed), the days left (negative once
 * passed), its condition, and whether it is conditional. A conditional clock applies only if its
 * condition does: once its date has gone by it is `passed`, never overdue. A clock of a decided
 * regime is closed.
 */
export type ClockItem = ReportingClock;

/** The current reportability decision of one regime of the site's setting. */
export interface ReportabilityItem {
  regime: Regime;
  /** NONE until a person records a decision for this regime on the current determination. */
  outcome: DecisionOutcome | 'NONE';
  reportedOn: string | null;
  reference: string | null;
  /** Cut to 300 characters, like the determination's rationale (M3). */
  rationale: string | null;
  /** The decider's display name, read as the caller. */
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface DeterminationStatusAnswer {
  issueKey: string;
  outcome: Outcome | 'NONE';
  path: 'fast' | 'reviewer' | null;
  /** The decider's display name, read as the caller; null when Jira does not name them. */
  decidedBy: string | null;
  decidedAt: string | null;
  dayZero: string | null;
  daysSinceDayZero: number | null;
  reportabilityNeeded: boolean;
  clocks: ClockItem[];
  reportability: ReportabilityItem[];
  note: string;
}

/** R11: the Automation step's flat outputs, read as {{fetchedNightroundComplaint.<field>}}. */
export interface AutomationAnswer {
  outcome: 'COMPLAINT' | 'NOT_COMPLAINT' | 'NONE';
  reportabilityNeeded: boolean;
  daysSinceDayZero: number | null;
  decidedAt: string | null;
  path: 'fast' | 'reviewer' | null;
  /** Spec 2026-12-11: the due date (UTC) of the nearest open clock that has no condition, or null. */
  nextReportingDue: string | null;
  /** Spec 2026-12-11: an open clock that has no condition is past its due date (UTC). */
  reportingOverdue: boolean;
}

export interface PendingItem {
  issueKey: string;
  summary: string;
  dayZero: string;
  daysSinceDayZero: number;
  ae: Ae;
  decidedAt: string;
  clocks: ClockItem[];
  reportability: ReportabilityItem[];
}
export interface ReportabilityPendingAnswer {
  projectKey: string;
  items: PendingItem[];
  more: number;
  /** The project has more flagged complaints than one read takes; older ones may be missing. */
  truncated: boolean;
  note: string;
}

/** A night round finding as an action returns it: the page's view without account IDs. */
export interface RoundFinding {
  issueKey: string;
  summary: string;
  resolvedAt: string | null;
  closedByName: string | null;
  verdict: 'likely' | 'possible';
  score: number;
  harmSignal: boolean;
  held: boolean;
  quote: string | null;
  quoteSource: string | null;
  categories: Category[];
  lots: string[];
  mode: 'hybrid' | 'rules-only';
  status: FindingStatus;
  handledByName: string | null;
  handledAt: string | null;
  reason: string | null;
  carriedFrom: number | null;
}

export interface RoundSummary {
  scanId: string;
  round: number;
  status: 'running' | 'done' | 'partial' | 'failed';
  windowDays: number;
  startedAt: string;
  finishedAt: string | null;
  total: number | null;
  capped: boolean;
  reviewed: number;
  skipped: number;
  evaluated: number;
  candidates: number;
  held: number;
}
export interface NightRoundResultsAnswer {
  projectKey: string;
  round: RoundSummary | null;
  findings: RoundFinding[];
  more: number;
  notVisible: number;
  note: string;
}

export interface UnevaluatedItem {
  issueKey: string;
  summary: string;
  resolved: string | null;
  status: string;
  /** The latest round's finding on the request, if it has one. */
  finding: {
    round: number;
    verdict: 'likely' | 'possible';
    harmSignal: boolean;
    held: boolean;
    quote: string | null;
    status: FindingStatus;
  } | null;
}
export interface FindUnevaluatedAnswer {
  projectKey: string;
  days: number;
  /** Closed requests the search returned, at most 500. */
  searched: number;
  /** More than 500 were closed in the window: only the newest 500 were read. */
  capped: boolean;
  /** Requests already evaluated (a reviewer's record, or a fast one on a hybrid triage). */
  evaluated: number;
  latestRound: number | null;
  items: UnevaluatedItem[];
  more: number;
  note: string;
}

export interface ComplaintFileAnswer {
  issueKey: string;
  summary: string;
  status: string;
  created: string;
  determination: {
    outcome: Outcome;
    path: 'fast' | 'reviewer';
    decidedBy: string | null;
    decidedAt: string;
    allegationQuote: string | null;
    categories: Category[];
    ae: Ae;
    dayZero: string;
    dayZeroSource: string;
    daysSinceDayZero: number;
    reportabilityNeeded: boolean;
    rationale: string | null;
  } | null;
  /** Spec 2026-12-11: the clocks of the current determination; empty unless it is a flagged complaint. */
  clocks: ClockItem[];
  reportability: ReportabilityItem[];
  /** The newest 50 at most, oldest first; `revisionsMore` older ones were left out. */
  revisions: {
    outcome: Outcome;
    path: 'fast' | 'reviewer';
    decidedBy: string | null;
    decidedAt: string;
    dayZero: string;
  }[];
  revisionsMore: number;
  triage: {
    verdict: Verdict;
    score: number;
    harmSignal: boolean;
    categories: Category[];
    mode: 'hybrid' | 'rules-only';
    quotes: Evidence[];
    at: string;
  } | null;
  devices: {
    /** 'triage' when Nightround's trusted triage named them, 'text' when parsed here. */
    source: 'triage' | 'text';
    udis: { issuer: 'GS1' | 'HIBCC'; di: string; lot: string | null; valid: boolean }[];
    lots: {
      lot: string;
      udiDi: string | null;
      productName: string | null;
      expiry: string | null;
    }[];
  };
  sameLot: { issueKey: string; summary: string; lot: string; receivedAt: string }[];
  sameLotMore: number;
  nightRounds: {
    round: number;
    verdict: 'likely' | 'possible';
    harmSignal: boolean;
    held: boolean;
    quote: string | null;
    status: FindingStatus;
    handledByName: string | null;
    reason: string | null;
    carriedFrom: number | null;
  }[];
  nightRoundsMore: number;
  timeline: { at: string; event: string }[];
  timelineMore: number;
  note: string;
}

export interface LotItem {
  lot: string;
  udiDi: string | null;
  productName: string | null;
  /** COMPLAINT records on the lot in the asked window. */
  complaints: number;
  /** The same in the last 30 days: the count "Consider CAPA" reads (R6). */
  complaintsLast30Days: number;
  considerCapa: boolean;
  openFindings: number;
  lastReceived: string | null;
  /** The requests behind the count, at most 20. */
  requests: string[];
}
export interface LotSummaryAnswer {
  days: number;
  lot: string | null;
  capaRule: string;
  lots: LotItem[];
  more: number;
  note: string;
}
