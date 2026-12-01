import type {
  DeterminationProperty,
  DeterminationRecord,
  TriageProperty,
} from '@nightround/contract';
import type { LlmPolicy, LlmRequest, TriageResult } from '@nightround/screening';
import type { EvalReport, UserOption } from '../src/api-types';
import type { IssueSnapshot } from '../src/domain/content';
import { GATE_ERROR_MESSAGE } from '../src/domain/copy';
import type { WorkflowBundle, WorkflowUsage } from '../src/domain/gate';
import type { EvalJob, ScanJob, TriageJob } from '../src/domain/jobs';
import type { Json } from '../src/domain/json';
import type { TransitionOption } from '../src/domain/safety-net';
import {
  type GateRecord,
  parseSettings,
  parseSetup,
  type Settings,
  type Setup,
} from '../src/domain/settings';
import type {
  ApplyResult,
  CountingLlm,
  Deps,
  DeterminationStore,
  DeviceInfo,
  DeviceRegistry,
  FindingRow,
  FindingStatus,
  FindingStore,
  GatePort,
  Identity,
  IssuePort,
  LlmPort,
  Logger,
  LotIndexPort,
  LotIndexRow,
  MarksPort,
  PendingPort,
  ProjectInfo,
  QueuePort,
  RealtimePort,
  ReportPort,
  ScanIssue,
  ScanProgress,
  ScanRow,
  ScanStore,
  SearchPort,
  SettingsPort,
  TriageCachePort,
  UsagePort,
} from '../src/ports';

export class FakeIssues implements IssuePort {
  issues = new Map<string, IssueSnapshot>();
  reads: { key: string; as: Identity }[] = [];
  triageWrites: { key: string; value: TriageProperty }[] = [];
  determinationWrites: { key: string; value: DeterminationProperty }[] = [];
  options = new Map<string, TransitionOption[]>();
  moves: { key: string; id: string }[] = [];
  failTransition = false;
  failDetermination = false;
  commentPublic = false;
  comments: { key: string; id: string; text: string; public: boolean }[] = [];
  deletedComments: { key: string; id: string }[] = [];
  names = new Map<string, string>();

  add(issue: IssueSnapshot) {
    this.issues.set(issue.key, structuredClone(issue));
  }
  async read(key: string, as: Identity) {
    this.reads.push({ key, as });
    const issue = this.issues.get(key);
    return issue ? structuredClone(issue) : null;
  }
  async setTriage(key: string, value: TriageProperty) {
    this.triageWrites.push({ key, value });
    const issue = this.issues.get(key);
    if (issue) issue.properties.triage = structuredClone(value);
  }
  async setDetermination(key: string, value: DeterminationProperty) {
    if (this.failDetermination) throw new Error('HTTP 403');
    this.determinationWrites.push({ key, value });
    const issue = this.issues.get(key);
    if (issue) issue.properties.determination = structuredClone(value);
  }
  async transitions(key: string) {
    return this.options.get(key) ?? [];
  }
  async transition(key: string, id: string) {
    if (this.failTransition) throw new Error('HTTP 400 Transition refused');
    this.moves.push({ key, id });
    const target = (this.options.get(key) ?? []).find((t) => t.id === id);
    const issue = this.issues.get(key);
    if (issue && target) issue.status = { name: target.toName, category: target.toCategory };
  }
  async addInternalComment(key: string, text: string) {
    const id = String(20000 + this.comments.length);
    this.comments.push({ key, id, text, public: this.commentPublic });
    return { id, public: this.commentPublic };
  }
  async deleteComment(key: string, id: string) {
    this.deletedComments.push({ key, id });
  }
  /** Keys whose transition as the user throws, whatever the list says. */
  failUserTransition = new Set<string>();
  failUserComment = new Set<string>();
  userMoves: { key: string; id: string }[] = [];
  userComments: { key: string; id: string; text: string; public: boolean }[] = [];
  userDeletedComments: { key: string; id: string }[] = [];
  /** Keys whose comment as the user comes back public. */
  publicUserComment = new Set<string>();
  async transitionsAsUser(key: string) {
    return this.options.get(key) ?? [];
  }
  async transitionAsUser(key: string, id: string) {
    if (this.failUserTransition.has(key)) throw new Error('HTTP 400 Transition refused');
    this.userMoves.push({ key, id });
    const target = (this.options.get(key) ?? []).find((t) => t.id === id);
    const issue = this.issues.get(key);
    if (issue && target) issue.status = { name: target.toName, category: target.toCategory };
  }
  async addInternalCommentAsUser(key: string, text: string) {
    if (this.failUserComment.has(key)) throw new Error('HTTP 403 No permission to comment');
    const id = String(30000 + this.userComments.length);
    const isPublic = this.publicUserComment.has(key);
    this.userComments.push({ key, id, text, public: isPublic });
    return { id, public: isPublic };
  }
  async deleteCommentAsUser(key: string, id: string) {
    this.userDeletedComments.push({ key, id });
  }
  async displayName(accountId: string) {
    return this.names.get(accountId) ?? null;
  }
  async findUsers(query: string): Promise<UserOption[]> {
    return [...this.names]
      .filter(([, name]) => name.toLowerCase().includes(query.toLowerCase()))
      .map(([accountId, displayName]) => ({ accountId, displayName }));
  }
}

export class FakeDeterminations implements DeterminationStore {
  rows: { record: DeterminationRecord; hash: string }[] = [];
  async insert(record: DeterminationRecord, hash: string) {
    this.rows.push({ record: structuredClone(record), hash });
  }
  async byId(id: string) {
    return this.rows.find((r) => r.record.id === id)?.record ?? null;
  }
  async latestFor(issueKey: string) {
    const records = this.rows.map((r) => r.record).filter((r) => r.issueKey === issueKey);
    records.sort((a, b) =>
      a.decidedAt === b.decidedAt
        ? b.id.localeCompare(a.id)
        : b.decidedAt.localeCompare(a.decidedAt),
    );
    return records[0] ?? null;
  }
  async latestForKeys(keys: string[]) {
    const latest = new Map<string, DeterminationRecord>();
    for (const key of keys) {
      const record = await this.latestFor(key);
      if (record) latest.set(key, record);
    }
    return latest;
  }
}

export class FakeCache implements TriageCachePort {
  rows = new Map<string, TriageResult>();
  async get(contentHash: string, policies: LlmPolicy[], rulesVersion: string) {
    for (const policy of policies) {
      const row = this.rows.get(`${contentHash}:${policy}`);
      if (row && row.rulesVersion === rulesVersion) return structuredClone(row);
    }
    return null;
  }
  async put(contentHash: string, policy: LlmPolicy, result: TriageResult) {
    this.rows.set(`${contentHash}:${policy}`, structuredClone(result));
  }
}

export class FakeUsage implements UsagePort {
  days = new Map<string, { calls: number; inputTokens: number; outputTokens: number }>();
  scans = new Map<string, number>();
  async callsOn(day: string) {
    return this.days.get(day)?.calls ?? 0;
  }
  async addScan(day: string) {
    this.scans.set(day, (this.scans.get(day) ?? 0) + 1);
  }
  async scansOn(day: string) {
    return this.scans.get(day) ?? 0;
  }
  async add(day: string, usage: { calls: number; inputTokens: number; outputTokens: number }) {
    const now = this.days.get(day) ?? { calls: 0, inputTokens: 0, outputTokens: 0 };
    this.days.set(day, {
      calls: now.calls + usage.calls,
      inputTokens: now.inputTokens + usage.inputTokens,
      outputTokens: now.outputTokens + usage.outputTokens,
    });
  }
}

/** A Haiku reply in the shape SYSTEM_PROMPT asks for. */
export function reply(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    assessment: 'unlikely',
    categories: [],
    evidence: [],
    ae: { death: 'no', serious_injury: 'no', malfunction: 'no' },
    rationale: 'A how-to question.',
    ...overrides,
  });
}

export class FakeLlm implements CountingLlm {
  readonly model = 'claude-haiku-5-5';
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  callMs: number[] = [];
  requests: LlmRequest[] = [];
  constructor(private readonly replies: (string | Error)[]) {}
  async complete(request: LlmRequest) {
    this.requests.push(request);
    this.calls += 1;
    this.inputTokens += 100;
    this.outputTokens += 50;
    this.callMs.push(1000);
    const next = this.replies.shift() ?? new Error('No reply left');
    if (next instanceof Error) throw next;
    return next;
  }
}

export class FakeLlmPort implements LlmPort {
  flagValue: string | undefined = undefined;
  created: FakeLlm[] = [];
  replies: () => (string | Error)[] = () => [reply()];
  /** Makes create() reject, as when the model list cannot be read. */
  failCreate = false;
  flag() {
    return this.flagValue;
  }
  async create() {
    if (this.failCreate) throw new Error('model list unavailable');
    const llm = new FakeLlm(this.replies());
    this.created.push(llm);
    return llm;
  }
  async model() {
    return 'claude-haiku-5-5';
  }
  get calls() {
    return this.created.reduce((n, llm) => n + llm.calls, 0);
  }
}

export class FakeSettings implements SettingsPort {
  value: Settings = parseSettings({ protectedProjects: ['NRT'], reviewers: ['acc-reviewer'] });
  setupValue: Setup = parseSetup({});
  gateRecords: Record<string, GateRecord> = {};
  async settings() {
    return structuredClone(this.value);
  }
  async saveSettings(settings: Settings) {
    this.value = structuredClone(settings);
  }
  async setup() {
    return structuredClone(this.setupValue);
  }
  async gates() {
    return structuredClone(this.gateRecords);
  }
  async saveGate(projectKey: string, record: GateRecord) {
    this.gateRecords[projectKey] = structuredClone(record);
  }
}

export class FakePending implements PendingPort {
  markers = new Map<string, number>();
  async get(issueKey: string) {
    const at = this.markers.get(issueKey);
    return at === undefined ? null : { at };
  }
  async set(issueKey: string, at: number) {
    this.markers.set(issueKey, at);
  }
  async clear(issueKey: string) {
    this.markers.delete(issueKey);
  }
}

export class FakeMarks implements MarksPort {
  seeds = new Set<string>();
  triage = new Map<string, string>();
  async isSeed(issueKey: string) {
    return this.seeds.has(issueKey);
  }
  async markSeed(issueKey: string) {
    this.seeds.add(issueKey);
  }
  async clearSeed(issueKey: string) {
    this.seeds.delete(issueKey);
  }
  async triageHash(issueKey: string) {
    return this.triage.get(issueKey) ?? null;
  }
  async setTriageHash(issueKey: string, hash: string) {
    this.triage.set(issueKey, hash);
  }
}

export class FakeQueue implements QueuePort {
  triage: TriageJob[] = [];
  evals: EvalJob[] = [];
  scans: ScanJob[] = [];
  async pushTriage(job: TriageJob) {
    this.triage.push(structuredClone(job));
  }
  async pushEval(job: EvalJob) {
    this.evals.push(structuredClone(job));
  }
  async pushScan(job: ScanJob) {
    this.scans.push(structuredClone(job));
  }
}

export class FakeScans implements ScanStore {
  rows = new Map<string, ScanRow>();
  async create(row: Omit<ScanRow, 'seq'>) {
    const seq = Math.max(0, ...[...this.rows.values()].map((r) => r.seq)) + 1;
    const created: ScanRow = structuredClone({ ...row, seq });
    this.rows.set(created.id, created);
    return structuredClone(created);
  }
  async get(id: string) {
    const row = this.rows.get(id);
    return row ? structuredClone(row) : null;
  }
  async latest(projectKey: string) {
    const rows = [...this.rows.values()]
      .filter((r) => r.projectKey === projectKey)
      .sort((a, b) =>
        a.startedAt === b.startedAt ? b.seq - a.seq : b.startedAt.localeCompare(a.startedAt),
      );
    return rows[0] ? structuredClone(rows[0]) : null;
  }
  async update(id: string, patch: Partial<Omit<ScanRow, 'id' | 'seq'>>) {
    const row = this.rows.get(id);
    if (row) this.rows.set(id, { ...row, ...structuredClone(patch) });
  }
}

export class FakeFindings implements FindingStore {
  rows: FindingRow[] = [];
  async insert(row: FindingRow) {
    const exists = this.rows.some((r) => r.scanId === row.scanId && r.issueKey === row.issueKey);
    if (!exists) this.rows.push(structuredClone(row));
  }
  async list(scanId: string) {
    return structuredClone(
      this.rows
        .filter((r) => r.scanId === scanId)
        .sort((a, b) => a.position - b.position || a.issueKey.localeCompare(b.issueKey)),
    );
  }
  async setStatus(
    scanId: string,
    issueKey: string,
    change: { status: FindingStatus; actor: string; reason: string | null; at: string },
  ) {
    const row = this.rows.find((r) => r.scanId === scanId && r.issueKey === issueKey);
    if (row?.status !== 'open') return false;
    row.status = change.status;
    row.actor = change.actor;
    row.reason = change.reason;
    row.updatedAt = change.at;
    return true;
  }
}

export class FakeLotIndex implements LotIndexPort {
  rows: LotIndexRow[] = [];
  async replace(issueKey: string, rows: LotIndexRow[]) {
    this.rows = this.rows.filter((r) => r.issueKey !== issueKey);
    this.rows.push(...structuredClone(rows));
  }
  async complaintsSince(sinceDay: string, lots?: string[]) {
    return structuredClone(
      this.rows.filter(
        (r) =>
          r.outcome === 'COMPLAINT' && r.receivedAt >= sinceDay && (!lots || lots.includes(r.lot)),
      ),
    );
  }
}

export class FakeDevices implements DeviceRegistry {
  info: DeviceInfo = { products: [], lots: [] };
  lookups: { lots: string[]; udiDis: string[] }[] = [];
  async lookup(query: { lots: string[]; udiDis: string[] }) {
    this.lookups.push(structuredClone(query));
    const lots = this.info.lots.filter((l) => query.lots.includes(l.lot));
    const wanted = new Set([...query.udiDis, ...lots.flatMap((l) => (l.udiDi ? [l.udiDi] : []))]);
    return structuredClone({
      products: this.info.products.filter((p) => wanted.has(p.udiDi)),
      lots,
    });
  }
}

export class FakeSearch implements SearchPort {
  issues: ScanIssue[] = [];
  jqls: string[] = [];
  closerAccount: string | null = 'acc-closer';
  async closedIds(jql: string, limit: number) {
    this.jqls.push(jql);
    return this.issues.slice(0, limit).map((i) => i.key);
  }
  async readBatch(ids: string[]) {
    const wanted = new Set(ids);
    return structuredClone(this.issues.filter((i) => wanted.has(i.key)));
  }
  async closer(_issueKey: string) {
    return this.closerAccount;
  }
  async visible(keys: string[]) {
    const seen = new Map<string, { summary: string; resolved: string | null; status: string }>();
    for (const issue of this.issues) {
      if (keys.includes(issue.key)) {
        seen.set(issue.key, {
          summary: issue.summary,
          resolved: issue.resolved,
          status: issue.status.name,
        });
      }
    }
    return seen;
  }
}

export class FakeRealtime implements RealtimePort {
  published: ScanProgress[] = [];
  fail = false;
  async publish(progress: ScanProgress) {
    if (this.fail) throw new Error('realtime down');
    this.published.push(structuredClone(progress));
  }
}

export class FakeReports implements ReportPort {
  reports: EvalReport[] = [];
  async save(report: EvalReport) {
    this.reports.unshift(structuredClone(report));
  }
  async list() {
    return structuredClone(this.reports);
  }
}

/** A JSM-like test workflow: Waiting for support → In progress → Resolved, Cancel from both. */
const cancel: TransitionOption = {
  id: '31',
  name: 'Cancel request',
  toName: 'Canceled',
  toCategory: 'done',
};
const MACHINE: Record<string, TransitionOption[]> = {
  'Waiting for support': [
    { id: '11', name: 'Start work', toName: 'In progress', toCategory: 'indeterminate' },
    cancel,
  ],
  'In progress': [
    { id: '21', name: 'Resolve this issue', toName: 'Resolved', toCategory: 'done' },
    cancel,
  ],
};

export class FakeGates implements GatePort {
  admin = true;
  projects = new Map<string, ProjectInfo>([
    [
      'NRT',
      {
        id: '10000',
        key: 'NRT',
        issueTypes: [
          { id: '10001', name: 'Get IT help' },
          { id: '10005', name: 'Task' },
        ],
      },
    ],
  ]);
  bundle: WorkflowBundle = { statuses: [], workflows: [] };
  usages = new Map<string, WorkflowUsage>();
  applied: Json[] = [];
  applyResult: ApplyResult = { ok: true, errors: [] };
  gateOn = true;
  created: { key: string; issueTypeId: string }[] = [];
  status = new Map<string, string>();
  determined = new Set<string>();
  deleted: string[] = [];

  async callerIsAdmin() {
    return this.admin;
  }
  async project(projectKey: string) {
    return this.projects.get(projectKey) ?? null;
  }
  async workflows() {
    return structuredClone(this.bundle);
  }
  async usage(workflowId: string) {
    return this.usages.get(workflowId) ?? { otherProjects: null, issueTypeIds: [] };
  }
  async apply(payload: Json) {
    this.applied.push(structuredClone(payload));
    if (this.applyResult.ok) {
      const updated = payload.workflows as Json[];
      this.bundle.workflows = this.bundle.workflows.map((wf) => ({
        ...wf,
        ...updated.find((u) => u.id === wf.id),
      }));
    }
    return this.applyResult;
  }
  async createTestIssue(project: ProjectInfo, issueTypeId: string) {
    const key = `${project.key}-${900 + this.created.length}`;
    this.created.push({ key, issueTypeId });
    this.status.set(key, 'Waiting for support');
    return key;
  }
  async statusOf(issueKey: string) {
    return this.status.get(issueKey) ?? 'Unknown';
  }
  async transitionsOf(issueKey: string) {
    return MACHINE[this.status.get(issueKey) ?? ''] ?? [];
  }
  async move(issueKey: string, transitionId: string) {
    const target = (await this.transitionsOf(issueKey)).find((t) => t.id === transitionId);
    if (!target) throw new Error('No such transition');
    this.status.set(issueKey, target.toName);
  }
  async tryTransition(issueKey: string, transitionId: string) {
    const target = (await this.transitionsOf(issueKey)).find((t) => t.id === transitionId);
    if (!target) return { status: 400, message: 'No such transition' };
    if (target.toCategory === 'done' && this.gateOn && !this.determined.has(issueKey)) {
      return { status: 400, message: GATE_ERROR_MESSAGE };
    }
    this.status.set(issueKey, target.toName);
    return { status: 204, message: '' };
  }
  async setTestDetermination(issueKey: string) {
    this.determined.add(issueKey);
  }
  deleteResult = true;
  async deleteIssue(issueKey: string) {
    this.deleted.push(issueKey);
    return this.deleteResult;
  }
}

export class MemoryLog implements Logger {
  lines: { level: 'info' | 'warn'; message: string; data?: Record<string, unknown> }[] = [];
  info(message: string, data?: Record<string, unknown>) {
    this.lines.push({ level: 'info', message, data });
  }
  warn(message: string, data?: Record<string, unknown>) {
    this.lines.push({ level: 'warn', message, data });
  }
}

export class FakeClock {
  now = new Date('2026-11-30T03:00:00.000Z');
  tick(ms: number) {
    this.now = new Date(this.now.getTime() + ms);
  }
}

export function fakeDeps() {
  const fakes = {
    issues: new FakeIssues(),
    determinations: new FakeDeterminations(),
    triageCache: new FakeCache(),
    usage: new FakeUsage(),
    llm: new FakeLlmPort(),
    settings: new FakeSettings(),
    pending: new FakePending(),
    marks: new FakeMarks(),
    queue: new FakeQueue(),
    reports: new FakeReports(),
    gates: new FakeGates(),
    scans: new FakeScans(),
    findings: new FakeFindings(),
    lotIndex: new FakeLotIndex(),
    devices: new FakeDevices(),
    search: new FakeSearch(),
    realtime: new FakeRealtime(),
    log: new MemoryLog(),
    time: new FakeClock(),
  };
  let next = 0;
  const deps: Deps = {
    issues: fakes.issues,
    determinations: fakes.determinations,
    triageCache: fakes.triageCache,
    usage: fakes.usage,
    llm: fakes.llm,
    settings: fakes.settings,
    pending: fakes.pending,
    marks: fakes.marks,
    queue: fakes.queue,
    reports: fakes.reports,
    gates: fakes.gates,
    scans: fakes.scans,
    findings: fakes.findings,
    lotIndex: fakes.lotIndex,
    devices: fakes.devices,
    search: fakes.search,
    realtime: fakes.realtime,
    log: fakes.log,
    app: {
      info: () => ({ appId: 'app-1', environmentId: 'env-1', environmentType: 'DEVELOPMENT' }),
    },
    ids: () => `rec-${++next}`,
    clock: () => fakes.time.now,
  };
  return { ...fakes, deps };
}
