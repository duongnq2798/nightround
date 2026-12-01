import type { AeFacts, Category, Outcome, TriageProperty } from '@nightround/contract';
import type { EvalMetrics, EvalRow } from '@nightround/screening';
import type { EvalDetail } from './domain/eval-detail';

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
  /** The server's UTC date, for day counts. */
  today: string;
}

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
  };
  llm: { enabled: boolean; usedToday: number; cap: number; model: string | null };
  development: boolean;
  gates: Record<string, { state: GateState; notGatedIssueTypeIds: string[]; checkedAt: string }>;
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

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
