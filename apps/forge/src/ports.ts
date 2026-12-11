import type {
  Category,
  DeterminationProperty,
  DeterminationRecord,
  Evidence,
  Outcome,
  SeedProperty,
  TriageProperty,
} from '@nightround/contract';
import type { LlmClient, LlmPolicy, TriageResult } from '@nightround/screening';
import type { EvalReport, UserOption } from './api-types';
import type { IssueSnapshot } from './domain/content';
import type { DemoDevices } from './domain/demo/dataset';
import type { WorkflowBundle, WorkflowUsage } from './domain/gate';
import type { EvalJob, ScanJob, TriageJob } from './domain/jobs';
import type { Json } from './domain/json';
import type {
  AccountUpdate,
  ErasureState,
  LastReport,
  ReportedAccount,
  Stored,
} from './domain/personal-data';
import type { Regime, ReportabilityDecision } from './domain/reporting';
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
  /** As the user (spec §3.2: a reopen and its note name the person who did it). */
  transitionsAsUser(issueKey: string): Promise<TransitionOption[]>;
  /** As the user; throws when Jira refuses. */
  transitionAsUser(issueKey: string, transitionId: string): Promise<void>;
  /** As the user; `public` is Jira's `jsdPublic` in the reply. */
  addInternalCommentAsUser(
    issueKey: string,
    text: string,
  ): Promise<{ id: string; public: boolean }>;
  /** As the user. */
  deleteCommentAsUser(issueKey: string, commentId: string): Promise<void>;
  /** As the app unless `as` is 'user': the actions read names as the caller (R2). */
  displayName(accountId: string, as?: Identity): Promise<string | null>;
  /** As the user. */
  findUsers(query: string): Promise<UserOption[]>;
}

/** Forge SQL `determination`, append-only (spec §4.2). */
export interface DeterminationStore {
  insert(record: DeterminationRecord, hash: string): Promise<void>;
  byId(id: string): Promise<DeterminationRecord | null>;
  /** The hash written with the record; null when no record has the id. */
  hashOf(id: string): Promise<string | null>;
  /** The newest record of the issue by decidedAt, then id. */
  latestFor(issueKey: string): Promise<DeterminationRecord | null>;
  /** The newest record per key, by decidedAt then id; keys with no record are absent. */
  latestForKeys(keys: string[]): Promise<Map<string, DeterminationRecord>>;
  /** Every record of the issue, oldest first (decidedAt, then id): its revision history. */
  historyFor(issueKey: string): Promise<DeterminationRecord[]>;
  /**
   * The project's requests whose newest record is a complaint with the reportability flag and
   * some tracked regime undecided on it, oldest day 0 first (fix round 1, I2; round 2, N2). At
   * most 5,000; `truncated` says more exist.
   */
  flaggedComplaints(
    projectKey: string,
    regimes: readonly Regime[],
  ): Promise<{ records: DeterminationRecord[]; truncated: boolean }>;
  /** Remove demo data only: deletes the records of every issue of the project; returns the rows removed. */
  deleteProject(projectKey: string): Promise<number>;
}

/** Forge SQL `reportability_decision`, append-only (spec 2026-12-11): a person's decision per regime. */
export interface ReportabilityStore {
  insert(decision: ReportabilityDecision): Promise<void>;
  /** Every decision on the issue, oldest first (decidedAt, then id): its history. */
  forIssue(issueKey: string): Promise<ReportabilityDecision[]>;
  /** Every decision on these issues, oldest first (decidedAt, then id); read in chunks, no cap. */
  forIssues(issueKeys: string[]): Promise<ReportabilityDecision[]>;
  /** Remove demo data only: deletes the decisions of every issue of the project; returns the rows removed. */
  deleteProject(projectKey: string): Promise<number>;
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
  /** Counts one Night round scan on the day (spec §5.3: 3 a day). */
  addScan(day: string): Promise<void>;
  scansOn(day: string): Promise<number>;
  /** The days from `day` on that have a row (plan 6 Health tab); a day with no row is absent. */
  daysSince(
    day: string,
  ): Promise<{ day: string; llmCalls: number; inputTokens: number; outputTokens: number }[]>;
  add(
    day: string,
    usage: { calls: number; inputTokens: number; outputTokens: number },
  ): Promise<void>;
}

/** Forge SQL `health_count` and `app_error`: what the admin Health tab shows (Plan 6). */
export interface HealthPort {
  /** Adds each increment to its (day, metric) row, in one statement. */
  count(day: string, increments: Record<string, number>): Promise<void>;
  countsSince(day: string): Promise<{ day: string; metric: string; n: number }[]>;
  recordError(row: { id: string; at: string; source: string; kind: string }): Promise<void>;
  recentErrors(limit: number): Promise<{ at: string; source: string; kind: string }[]>;
  /** P3: deletes errors older than `before` (ISO). */
  pruneErrors(before: string): Promise<number>;
}

export type ScanStatus = 'running' | 'done' | 'partial' | 'failed';

/** Forge SQL `scan`: one Night round run (spec §6.2). */
export interface ScanRow {
  id: string;
  seq: number;
  projectKey: string;
  windowDays: number;
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  status: ScanStatus;
  issueIds: string[] | null;
  cursor: number;
  total: number | null;
  capped: boolean;
  reviewed: number;
  evaluated: number;
  candidates: number;
  /** Of the candidates, the ones held for a person (harm mentioned, model said unlikely). */
  held: number;
  /** Listed but not returned by the batch read (deleted, moved or refused since): never reviewed (R16). */
  skipped: number;
  llmCalls: number;
  error: string | null;
  updatedAt: string;
}

export interface ScanStore {
  /** seq = the highest seq + 1 (the "#12" of spec §6.2). */
  create(row: Omit<ScanRow, 'seq'>): Promise<ScanRow>;
  get(id: string): Promise<ScanRow | null>;
  latest(projectKey: string): Promise<ScanRow | null>;
  /** The newest scans over every project, newest first (the Health tab). */
  recent(limit: number): Promise<ScanRow[]>;
  update(id: string, patch: Partial<Omit<ScanRow, 'id' | 'seq'>>): Promise<void>;
  /** Remove demo data: deletes the project's scans; returns the rows removed. */
  deleteProject(projectKey: string): Promise<number>;
}

export type FindingStatus = 'open' | 'reopened' | 'dismissed';

/** Forge SQL `finding`: one request a scan flagged. Keys, dates, lots and short quotes only. */
export interface FindingRow {
  scanId: string;
  issueKey: string;
  position: number;
  score: number;
  verdict: 'likely' | 'possible';
  harmSignal: boolean;
  /** Harm mentioned, and the harm floor lifted the model's 'unlikely' (spec §15, §19 item 1). */
  held: boolean;
  evidence: Evidence[];
  categories: Category[];
  lots: string[];
  mode: 'hybrid' | 'rules-only';
  resolvedAt: string | null;
  closedBy: string | null;
  status: FindingStatus;
  actor: string | null;
  reason: string | null;
  updatedAt: string;
  /** The triage content hash the scan read; null on Plan 4 rows (R15). */
  contentHash: string | null;
  /** The round whose dismissal this finding carries; null when it was not carried (R15). */
  carriedFrom: number | null;
}

export interface FindingStore {
  /** INSERT IGNORE on (scan_id, issue_key): a retried batch never doubles a finding. */
  insert(row: FindingRow): Promise<void>;
  list(scanId: string): Promise<FindingRow[]>;
  /** Every finding of the issue across rounds, with the round number, newest round first. */
  forIssue(issueKey: string): Promise<{ row: FindingRow; seq: number }[]>;
  setStatus(
    scanId: string,
    issueKey: string,
    change: { status: FindingStatus; actor: string; reason: string | null; at: string },
  ): Promise<boolean>;
  /** Remove demo data: deletes the findings of every issue of the project; returns the rows removed. */
  deleteProject(projectKey: string): Promise<number>;
}

/** Forge SQL `complaint_index`: which lots each request mentions (the Lots tab). */
export interface LotIndexRow {
  issueKey: string;
  lot: string;
  udiDi: string | null;
  categories: Category[];
  receivedAt: string;
  outcome: Outcome;
}

export interface LotIndexPort {
  /** Deletes the issue's rows, then inserts these (R11). */
  replace(issueKey: string, rows: LotIndexRow[]): Promise<void>;
  /** COMPLAINT rows with receivedAt >= sinceDay (YYYY-MM-DD); `lots` filters when given. */
  complaintsSince(sinceDay: string, lots?: string[]): Promise<LotIndexRow[]>;
  /** Remove demo data: deletes the rows of every issue of the project; returns the rows removed. */
  deleteProject(projectKey: string): Promise<number>;
}

export interface DeviceInfo {
  products: { udiDi: string; name: string; model: string }[];
  lots: { lot: string; udiDi: string | null; productName: string | null; expiry: string | null }[];
}

export interface DeviceRegistry {
  lookup(query: { lots: string[]; udiDis: string[] }): Promise<DeviceInfo>;
  /** Writes the demo products and lots to the SQL registry, as the app; safe to repeat. */
  install(devices: DemoDevices): Promise<void>;
  /** Remove demo data: deletes exactly the products and lots `install` wrote. */
  clear(devices: DemoDevices): Promise<void>;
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
  /**
   * Replaces the whole `setup` value. Every wizard step reads it, changes its part and saves it,
   * with no lock. Parallel demo batches may lose each other's writes, which is safe because they
   * write only the lease and a counter nothing reads back (services/wizard.ts).
   */
  saveSetup(setup: Setup): Promise<void>;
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
  /** KVS `demo-seed:<seedId>`: the issue key the demo load made for a seed, or null. */
  demoSeed(seedId: string): Promise<string | null>;
  setDemoSeeds(entries: [seedId: string, issueKey: string][]): Promise<void>;
  /** Which of the seed IDs have their `demo-done:<seedId>` mark: the fill of that request finished. */
  demoDone(seedIds: string[]): Promise<Set<string>>;
  /** Written only after a request's fill fully succeeded; at most 25 keys a call. */
  markDemoDone(seedIds: string[]): Promise<void>;
  /** KVS `demo-batch-pending:<batch>`: set just before a batch is bulk-created, cleared once its marks are written. */
  batchPending(batch: number): Promise<boolean>;
  setBatchPending(batch: number, pending: boolean): Promise<void>;
  /** Which of batches 1 to `batches` have their KVS `demo-batch-done:<n>` mark (one batchGet). */
  batchesDone(batches: number): Promise<Set<number>>;
  /** Written only after every request of the batch got its done mark. */
  setBatchDone(batch: number): Promise<void>;
  /** kvs.batchSet of `seed:<key>`, at most 25 keys a call. */
  markSeeds(keys: string[]): Promise<void>;
  /** Remove demo data: deletes the `seed:`, `triage-hash:` and `demo-seed:`, `demo-done:`, `demo-batch-pending:` and `demo-batch-done:` entries of the project; returns the count. */
  clearProject(projectKey: string): Promise<number>;
}

export interface QueuePort {
  /** One job at a time per issue (concurrency key = issue key). */
  pushTriage(job: TriageJob): Promise<void>;
  pushEval(job: EvalJob): Promise<void>;
  /** One slice of a scan; no concurrency key, the scan's cursor keeps slices in order. */
  pushScan(job: ScanJob): Promise<void>;
}

/** KVS `eval:<runId>`: measurement reports, newest first. */
export interface ReportPort {
  save(report: EvalReport): Promise<void>;
  list(): Promise<EvalReport[]>;
}

export interface ProjectInfo {
  id: string;
  key: string;
  issueTypes: { id: string; name: string; subtask: boolean }[];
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

/**
 * The setup wizard's Jira and Assets calls, every one as the user (spec §3.2). The adapter is
 * Task 7's; the wizard services run against a fake.
 */
export interface DemoPort {
  /** Keeps subtask issue types in `issueTypes` (flagged), unlike the gate's reading. */
  project(key: string): Promise<ProjectInfo | null>;
  createProject(input: {
    key: string;
    name: string;
    template: string;
    leadAccountId: string;
  }): Promise<ProjectInfo>;
  /** DELETE /rest/api/3/project/{key}?enableUndo=true */
  deleteProject(key: string): Promise<void>;
  /** POST /rest/api/3/issue/bulk (at most 50); keys in input order; throws listing Jira's per-item errors. */
  bulkCreate(
    project: ProjectInfo,
    issueTypeId: string,
    items: { summary: string; description: string; seed: SeedProperty }[],
  ): Promise<string[]>;
  comment(issueKey: string, text: string, internal: boolean): Promise<void>;
  transitions(issueKey: string): Promise<TransitionOption[]>;
  /** Sends resolution "Done" when Jira asks for one (the Plan 3 tryTransition pattern). */
  transition(issueKey: string, transitionId: string): Promise<void>;
  setDetermination(issueKey: string, value: DeterminationProperty): Promise<void>;
  /**
   * As the user: the project's requests that carry a `nightround-seed` property, as seedId to
   * issue key (a paginated search). Finds requests a batch created before its marks were written.
   */
  seededKeys(projectKey: string): Promise<Map<string, string>>;
  /** As the user: how many comments the request has and whether its status category is Done. */
  progress(issueKey: string): Promise<{ comments: number; done: boolean }>;
  /** Assets as the user (R15); throws with the step that failed. */
  installAssets(
    devices: DemoDevices,
  ): Promise<{ schemaId: string; productTypeId: string; lotTypeId: string }>;
}

export interface AppPort {
  info(): { appId: string; environmentId: string; environmentType: string };
}

/** Logs carry keys, counts and reasons, never ticket text. */
export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

/** An issue as a scan reads it: the triage inputs plus the resolution date. */
export interface ScanIssue extends IssueSnapshot {
  resolved: string | null;
}

/** A closed request as a search as the user returns it. */
export interface ClosedRequest {
  key: string;
  summary: string;
  resolved: string | null;
  status: string;
}

/** Jira searches for the Night round (spec §6.2). */
export interface SearchPort {
  /** As the app: ids of the JQL's issues in its order, at most `limit` (R1). */
  closedIds(jql: string, limit: number): Promise<string[]>;
  /** As the app: the issues with summary, description, all comments, created, resolution date, status, properties. */
  readBatch(ids: string[]): Promise<ScanIssue[]>;
  /** As the app: who last moved the issue into a Done-category status, from its changelog. */
  closer(issueKey: string): Promise<string | null>;
  /** As the user: which of `keys` the caller can view, with summary, resolution date and status. */
  visible(
    keys: string[],
  ): Promise<Map<string, { summary: string; resolved: string | null; status: string }>>;
  /** As the user: the JQL's requests in its order, at most `limit` (R2, R4). */
  closedAsUser(jql: string, limit: number): Promise<ClosedRequest[]>;
}

/** What a scan publishes on the Realtime channel: counts and the scan ID only (spec §4.5). */
export interface ScanProgress {
  scanId: string;
  seq: number;
  status: ScanStatus;
  total: number | null;
  reviewed: number;
  evaluated: number;
  candidates: number;
  held: number;
  /** R16: requests listed but not read; an event from before Plan 5 has none, read as 0. */
  skipped: number;
}

export interface RealtimePort {
  publish(progress: ScanProgress): Promise<void>;
}

export interface Deps {
  issues: IssuePort;
  determinations: DeterminationStore;
  reportability: ReportabilityStore;
  triageCache: TriageCachePort;
  usage: UsagePort;
  health: HealthPort;
  llm: LlmPort;
  settings: SettingsPort;
  pending: PendingPort;
  marks: MarksPort;
  queue: QueuePort;
  reports: ReportPort;
  gates: GatePort;
  scans: ScanStore;
  findings: FindingStore;
  lotIndex: LotIndexPort;
  devices: DeviceRegistry;
  search: SearchPort;
  realtime: RealtimePort;
  demo: DemoPort;
  /** The personal data run's state, for the Health tab. */
  personalData: PersonalDataStatePort;
  app: AppPort;
  ids: () => string;
  clock: () => Date;
  log: Logger;
}

/** Every SQL column that holds an account ID (spec 2026-12-11, personal data reporting). */
export interface AccountStore {
  /** One entry per (column, account), with the newest time in that column's rows; not merged. */
  accounts(): Promise<{ accountId: string; updatedAt: string }[]>;
  /**
   * The determination rows that still name the account, by request then id. They define what is
   * left to erase: a run that stops partway resumes from them.
   */
  determinationRows(accountId: string): Promise<{ issueKey: string; id: string }[]>;
  /** Erases the account from one request's determination rows only; resolves to the rows changed. */
  eraseDetermination(accountId: string, issueKey: string): Promise<number>;
  /**
   * Replaces the account ID with the erasure marker in every account column but
   * determination.decided_by, which is erased request by request; only in the rows that hold it.
   * Resolves to the rows changed. A second call changes nothing.
   */
  eraseOthers(accountId: string): Promise<number>;
}

/** Atlassian's Personal data reporting API, called with at most REPORT_BATCH accounts. */
export interface AccountReporter {
  /** The accounts Atlassian answers for; rejects with the Response on a status but 200 or 204. */
  report(accounts: ReportedAccount[]): Promise<AccountUpdate[]>;
}

/** The determination issue property, as the app: the daily personal data run has no user. */
export interface DeterminationPropertyPort {
  /**
   * The property value; null on a 404, which means no property, no request, or a request the app
   * cannot see: it is not proof that the request was deleted.
   */
  determinationAsApp(issueKey: string): Promise<unknown>;
  /** Writes the property; false on a 404. */
  setDeterminationAsApp(issueKey: string, value: DeterminationProperty): Promise<boolean>;
}

/** KVS `personal-data:last-report` and `personal-data:pending-erasure`. */
export interface PersonalDataStatePort {
  lastReport(): Promise<Stored<LastReport | null>>;
  saveLastReport(report: LastReport): Promise<void>;
  erasure(): Promise<Stored<ErasureState>>;
  saveErasure(state: ErasureState): Promise<void>;
}

/** What the daily personal data run needs. */
export interface PersonalDataDeps {
  accounts: AccountStore;
  reporter: AccountReporter;
  properties: DeterminationPropertyPort;
  state: PersonalDataStatePort;
  settings: Pick<SettingsPort, 'settings' | 'saveSettings'>;
  health: HealthPort;
  ids: () => string;
  clock: () => Date;
  log: Logger;
}
