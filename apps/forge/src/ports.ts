import type {
  DeterminationProperty,
  DeterminationRecord,
  TriageProperty,
} from '@nightround/contract';
import type { LlmClient, LlmPolicy, TriageResult } from '@nightround/screening';
import type { EvalReport, UserOption } from './api-types';
import type { IssueSnapshot } from './domain/content';
import type { WorkflowBundle, WorkflowUsage } from './domain/gate';
import type { EvalJob, TriageJob } from './domain/jobs';
import type { Json } from './domain/json';
import type { TransitionOption } from './domain/safety-net';
import type { GateRecord, Settings, Setup } from './domain/settings';

export type Identity = 'app' | 'user';

export interface IssuePort {
  /** null when the issue does not exist or the identity cannot see it. */
  read(issueKey: string, as: Identity): Promise<IssueSnapshot | null>;
  /** As the app: background triage (spec §3.2). */
  setTriage(issueKey: string, value: TriageProperty): Promise<void>;
  /** As the user: the audit trail names the decision-maker (spec §3.2). */
  setDetermination(issueKey: string, value: DeterminationProperty): Promise<void>;
  /** As the app. */
  transitions(issueKey: string): Promise<TransitionOption[]>;
  /** As the app; throws when Jira refuses. */
  transition(issueKey: string, transitionId: string): Promise<void>;
  /** As the app; `public` is Jira's `jsdPublic` in the reply. */
  addInternalComment(issueKey: string, text: string): Promise<{ id: string; public: boolean }>;
  deleteComment(issueKey: string, commentId: string): Promise<void>;
  displayName(accountId: string): Promise<string | null>;
  /** As the user. */
  findUsers(query: string): Promise<UserOption[]>;
}

/** Forge SQL `determination`, append-only (spec §4.2). */
export interface DeterminationStore {
  insert(record: DeterminationRecord, hash: string): Promise<void>;
  byId(id: string): Promise<DeterminationRecord | null>;
  /** The newest record of the issue by decidedAt, then id. */
  latestFor(issueKey: string): Promise<DeterminationRecord | null>;
}

/** Forge SQL `triage_cache` (spec §5.1 step 2). */
export interface TriageCachePort {
  /** The first row found, in the order of `policies`, for this rules version. */
  get(
    contentHash: string,
    policies: LlmPolicy[],
    rulesVersion: string,
  ): Promise<TriageResult | null>;
  /** Overwrites the row of (contentHash, policy). */
  put(contentHash: string, policy: LlmPolicy, result: TriageResult): Promise<void>;
}

/** Forge SQL `llm_usage` (ruling R6). */
export interface UsagePort {
  callsOn(day: string): Promise<number>;
  add(
    day: string,
    usage: { calls: number; inputTokens: number; outputTokens: number },
  ): Promise<void>;
}

export interface CountingLlm extends LlmClient {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly callMs: number[];
}

export interface LlmPort {
  /** The NIGHTROUND_LLM_ENABLED variable. */
  flag(): string | undefined;
  /** A client on the model chooseModel picks, counting its calls and tokens. */
  create(): Promise<CountingLlm>;
  /** The model a new client would use; null when the list cannot be read. */
  model(): Promise<string | null>;
}

/** KVS `settings`, `setup` and `gate` (spec §4.4). */
export interface SettingsPort {
  settings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  setup(): Promise<Setup>;
  gates(): Promise<Record<string, GateRecord>>;
  saveGate(projectKey: string, record: GateRecord): Promise<void>;
}

/** KVS `pending:<issueKey>`: when a triage job was last requested. */
export interface PendingPort {
  get(issueKey: string): Promise<{ at: number } | null>;
  set(issueKey: string, at: number): Promise<void>;
  clear(issueKey: string): Promise<void>;
}

/**
 * KVS `seed:<issueKey>` and `triage-hash:<issueKey>`: what the app itself wrote on a request. Anyone
 * who can edit a request can write its properties, so a seed or triage property counts only when
 * the app's own storage agrees (ruling R4: the app's storage decides, a property is a mirror).
 */
export interface MarksPort {
  isSeed(issueKey: string): Promise<boolean>;
  markSeed(issueKey: string): Promise<void>;
  clearSeed(issueKey: string): Promise<void>;
  /** The hash of the triage property the app last wrote on the request, or null. */
  triageHash(issueKey: string): Promise<string | null>;
  setTriageHash(issueKey: string, hash: string): Promise<void>;
}

export interface QueuePort {
  /** One job at a time per issue (concurrency key = issue key). */
  pushTriage(job: TriageJob): Promise<void>;
  pushEval(job: EvalJob): Promise<void>;
}

/** KVS `eval:<runId>`: measurement reports, newest first. */
export interface ReportPort {
  save(report: EvalReport): Promise<void>;
  list(): Promise<EvalReport[]>;
}

export interface ProjectInfo {
  id: string;
  key: string;
  issueTypes: { id: string; name: string }[];
}

export interface ApplyResult {
  ok: boolean;
  errors: string[];
}

/** Workflow reads and writes, as the app; the gate check's test issue. */
export interface GatePort {
  /** The caller has Administer Jira (checked as the user). */
  callerIsAdmin(): Promise<boolean>;
  project(projectKey: string): Promise<ProjectInfo | null>;
  workflows(project: ProjectInfo): Promise<WorkflowBundle>;
  usage(workflowId: string, project: ProjectInfo): Promise<WorkflowUsage>;
  /** Validates, then applies POST /rest/api/3/workflows/update. */
  apply(payload: Json): Promise<ApplyResult>;
  /** Creates an issue marked as a historical seed, so triage and the safety net skip it. */
  createTestIssue(project: ProjectInfo, issueTypeId: string): Promise<string>;
  statusOf(issueKey: string): Promise<string>;
  transitionsOf(issueKey: string): Promise<TransitionOption[]>;
  move(issueKey: string, transitionId: string): Promise<void>;
  /** Tries a transition; retries once with a resolution when Jira asks for one. */
  tryTransition(
    issueKey: string,
    transitionId: string,
  ): Promise<{ status: number; message: string }>;
  /** Writes a well-formed determination property on the test issue, as the app. */
  setTestDetermination(issueKey: string): Promise<void>;
  /** true when the issue was deleted. */
  deleteIssue(issueKey: string): Promise<boolean>;
}

export interface AppPort {
  info(): { appId: string; environmentId: string; environmentType: string };
}

/** Logs carry keys, counts and reasons, never ticket text. */
export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

export interface Deps {
  issues: IssuePort;
  determinations: DeterminationStore;
  triageCache: TriageCachePort;
  usage: UsagePort;
  llm: LlmPort;
  settings: SettingsPort;
  pending: PendingPort;
  marks: MarksPort;
  queue: QueuePort;
  reports: ReportPort;
  gates: GatePort;
  app: AppPort;
  ids: () => string;
  clock: () => Date;
  log: Logger;
}
