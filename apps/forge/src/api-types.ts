import type { AeFacts, Category, Outcome, TriageProperty } from '@nightround/contract';
import type { EvalMetrics, EvalRow } from '@nightround/screening';
import type { EvalDetail } from './domain/eval-detail';
import type { DecisionOutcome, Regime, ReportingClock } from './domain/reporting';
import type { FindingStatus, ScanStatus } from './ports';

/** How the issue property compares with the SQL record (spec §4 principle, ruling R4). */
export type MirrorState = 'none' | 'ok' | 'no-record' | 'no-property' | 'mismatch' | 'invalid';
export type GateState = 'gated' | 'partly-gated' | 'not-gated';
export type WorkflowGateState = 'gated' | 'partly-gated' | 'not-gated' | 'not-editable' | 'shared';

export interface DeterminationView {
  recordId: string;
  outcome: Outcome;
  path: 'fast' | 'reviewer';
  decidedBy: string;
  decidedByName: string | null;
  decidedAt: string;
  allegationQuote: string | null;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string | null;
  reportabilityFlag: boolean;
  triageMode: 'hybrid' | 'rules-only';
}

/** Prefilled values for the full form (spec §6.1). */
export interface DeterminationForm {
  allegationQuote: string;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string;
  suggestedDayZero: { date: string; source: string } | null;
}

/** A recorded reportability decision as the panel shows it. */
export interface DecisionView {
  regime: Regime;
  outcome: DecisionOutcome;
  reportedOn: string | null;
  reference: string | null;
  rationale: string | null;
  decidedByName: string | null;
  decidedAt: string;
}

/** Spec 2026-12-11: the Reporting clocks section of the panel. */
export interface ReportingState {
  /** The site's Reporting regimes setting. */
  regimes: Regime[];
  /** The determination the clocks run from; a decision names it, so a stale form is refused. */
  determinationId: string | null;
  /** A complaint with the reportability flag: the clocks run. */
  applies: boolean;
  /** The date the clocks are read on: the caller's local date within a day of UTC (I3). */
  today: string;
  clocks: ReportingClock[];
  /**
   * Each regime of the setting with its current decision, the older decisions on the same
   * determination it supersedes (newest first), and the newest one on an older determination.
   */
  decisions: {
    regime: Regime;
    decision: DecisionView | null;
    superseded: DecisionView[];
    earlier: DecisionView | null;
  }[];
  /** Some regime of the setting has no current decision. */
  open: boolean;
}

/** One complaint on the Night round page's Reporting tab: its nearest open unconditional clock. */
export interface ReportingRow {
  issueKey: string;
  summary: string;
  dayZero: string;
  nearest: ReportingClock;
  /** Open unconditional clocks of the request, the nearest included. */
  openClocks: number;
}

export interface ReportingPage {
  rows: ReportingRow[];
  /** Rows left out past the page's limit. */
  more: number;
  /** The project has more flagged complaints than one read takes; older ones may be missing. */
  truncated: boolean;
  /** The date the clocks were read on. */
  today: string;
}

export interface PanelState {
  issueKey: string;
  protectedProject: boolean;
  status: { name: string; category: string };
  triage: TriageProperty | null;
  /** The stored triage was made on the current ticket text and rules version. */
  triageCurrent: boolean;
  /** A triage job was queued in the last two minutes and has not written yet. */
  pending: boolean;
  determination: DeterminationView | null;
  mirror: MirrorState;
  fastPath: { eligible: boolean; reason: string };
  canReview: boolean;
  form: DeterminationForm;
  /** null when the gate status of this project was never read. */
  gateActive: boolean | null;
  llm: { enabled: boolean; usedToday: number; cap: number };
  /** The lots the trusted triage names, with their complaint counts of the last 30 days. */
  lots: { lot: string; complaints: number; considerCapa: boolean }[];
  /** The server's UTC date, for day counts. */
  today: string;
  reporting: ReportingState;
}

/** The Record reportability form (spec 2026-12-11). */
export type ReportabilityPayload = {
  determinationId: string;
  regime: Regime;
  outcome: DecisionOutcome;
  reportedOn?: string;
  reference?: string;
  rationale?: string;
};

export type SubmitPayload =
  | { path: 'fast'; rationale?: string }
  | {
      path: 'reviewer';
      outcome: Outcome;
      allegationQuote?: string;
      categories: Category[];
      ae: AeFacts;
      dayZero: string;
      dayZeroSource: string;
      rationale?: string;
    };

export interface WorkflowGate {
  id: string;
  name: string;
  state: WorkflowGateState;
  doneTransitions: number;
  gatedTransitions: number;
  issueTypeIds: string[];
}

export interface ProjectGate {
  projectKey: string;
  state: GateState;
  workflows: WorkflowGate[];
  issueTypes: { id: string; name: string }[];
  checkedAt: string;
}

export interface GateChange {
  projectKey: string;
  changed: string[];
  /** Workflows left as they were, with the state that kept the change off them. */
  skipped: { name: string; state: WorkflowGateState }[];
  errors: string[];
  status: ProjectGate;
}

export interface BlockAttempt {
  from: string;
  transition: string;
  to: string;
  httpStatus: number;
  blockedByGate: boolean;
  message: string;
}

export interface BlockCheck {
  projectKey: string;
  workflowId: string;
  workflowName: string;
  issueTypeId: string;
  issueKey: string | null;
  attempts: BlockAttempt[];
  leaked: boolean;
  passedWithDetermination: boolean | null;
  deleted: boolean;
  error: string | null;
}

export interface UserOption {
  accountId: string;
  displayName: string;
}

export interface AdminState {
  settings: {
    protectedProjects: string[];
    reviewers: { accountId: string; displayName: string | null }[];
    dailyLlmCap: number;
    /** The Night round's default look-back window, in days (30, 90 or 365). */
    scanWindowDays: number;
    /** COMPLAINT rows on one lot in 30 days at which the Lots tab says "Consider CAPA". */
    lotThreshold: number;
    /** The regimes whose reporting clocks show (spec 2026-12-11). */
    reportingRegimes: Regime[];
  };
  llm: { enabled: boolean; usedToday: number; cap: number; model: string | null };
  development: boolean;
  gates: Record<string, { state: GateState; notGatedIssueTypeIds: string[]; checkedAt: string }>;
}

/** What the admin Health tab shows: the app's own figures, with no ticket text. */
export interface HealthState {
  today: { day: string; llmCalls: number; llmCap: number; rounds: number; roundCap: number };
  /** The last 7 UTC days, oldest first, every day present. */
  days: {
    day: string;
    llmCalls: number;
    inputTokens: number;
    outputTokens: number;
    triage: number;
    rulesOnly: number;
  }[];
  /** Fallback reason → count over the 7 days, live and night round together; 'none' is not listed. */
  fallbacks: { reason: string; live: number; nightRound: number }[];
  /** The 10 newest scans over every project. */
  scans: {
    seq: number;
    projectKey: string;
    status: string;
    startedAt: string;
    seconds: number | null;
    reviewed: number;
    skipped: number;
    /** Possible missed complaints: the scan's candidates less the held harm mentions. */
    possible: number;
    held: number;
    llmCalls: number;
  }[];
  errors: { at: string; source: string; kind: string }[];
  /** The daily personal data run (spec 2026-12-11): counts and times only. */
  personalData: {
    /** When the last report cycle completed: every request answered; null before the first. */
    reportedAt: string | null;
    /** The last run that sent a request, and the counts of its cycle; null before the first. */
    lastAttempt: {
      at: string;
      accounts: number;
      reported: number;
      closed: number;
      updated: number;
      failedBatches: number;
      status: number | null;
    } | null;
    /** Closed accounts still named somewhere in Nightround's storage. */
    waitingAccounts: number;
    oldestWaitingDays: number | null;
    /** Requests whose determination property the app could not reach yet. */
    waitingRequests: number;
    /** Requests erased after 28 days with their property unreachable. */
    unreachableProperties: number;
    /** An erasure emptied the designated reviewers, and nobody was added since. */
    reviewersEmptied: boolean;
  };
}

export interface EvalReport {
  runId: string;
  set: 'dev' | 'dev2' | 'blind';
  model: string;
  startedAt: string;
  finishedAt: string;
  metrics: EvalMetrics;
  fallbacks: Record<string, number>;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  p95CallMs: number | null;
  /** Per-case rows; never present for the blind set. */
  rows?: (EvalRow & { detail?: EvalDetail })[];
}

/** One finding as the Night round page shows it; the summary is read as the user, never stored. */
export interface FindingView {
  issueKey: string;
  summary: string;
  resolvedAt: string | null;
  closedBy: string | null;
  closedByName: string | null;
  verdict: 'likely' | 'possible';
  score: number;
  harmSignal: boolean;
  /** Harm mentioned and the model judged it unrelated to the device: a person decides (spec §19). */
  held: boolean;
  quote: string | null;
  quoteSource: string | null;
  categories: Category[];
  lots: string[];
  mode: 'hybrid' | 'rules-only';
  status: FindingStatus;
  actorName: string | null;
  reason: string | null;
  updatedAt: string;
  position: number;
  /** The round whose dismissal this finding carries (R15), else null. */
  carriedFrom: number | null;
}

export interface ScanView {
  id: string;
  seq: number;
  status: ScanStatus;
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
  llmCalls: number;
  error: string | null;
}

export interface NightRoundState {
  projectKey: string;
  protectedProject: boolean;
  canDismiss: boolean;
  windowDays: number;
  scansToday: number;
  maxScansPerDay: number;
  maxIssues: number;
  /** The Lots tab's "Consider CAPA" rule: this many complaints on a lot within the window. */
  lotThreshold: number;
  lotWindowDays: number;
  llm: { enabled: boolean; usedToday: number; cap: number };
  scan: ScanView | null;
  findings: FindingView[];
  /** Findings whose request the caller cannot view, or that no longer exists. */
  notVisible: number;
  today: string;
  /** False after the light first call (R17): the findings come from getFindings. */
  findingsLoaded: boolean;
}

export interface FindingsPage {
  scanId: string;
  findings: FindingView[];
  notVisible: number;
}

export interface ReopenResult {
  issueKey: string;
  ok: boolean;
  message: string | null;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** The setup wizard's data-loading steps (Plan 4 Task 6). */
export interface WizardState {
  demoProject: { key: 'CORV'; exists: boolean; protected: boolean };
  /**
   * `loaded` counts the requests of the batches in `doneBatches` (numbered from 1, ascending): the
   * batch-done marks, not a stored counter, so batches that finish together all count (P5).
   */
  demo: {
    loaded: number;
    total: number;
    doneBatches: number[];
    finishedAt: string | null;
    seeding: boolean;
  };
  devices: { registry: 'assets' | 'sql' | null; reason: string | null };
  gate: GateState | null;
  /** Step 5: what the MCP command needs. `environment` is the Forge environment type, lower-cased. */
  mcp: { appId: string; environment: string };
  /** A line to show after a step, e.g. what Remove demo data left in Assets. */
  note?: string;
}
