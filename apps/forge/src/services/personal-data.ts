import { parseDeterminationProperty } from '../domain/determination';
import { errorKind } from '../domain/health';
import {
  addPending,
  batches,
  collectAccounts,
  ERASED_ACCOUNT,
  ERASURE_BUDGET_MS,
  type ErasureState,
  graceOver,
  type LastReport,
  type PendingErasure,
  REPORT_BATCH,
  type ReportCounts,
  rejectionStatus,
  reportDue,
} from '../domain/personal-data';
import type { PersonalDataDeps } from '../ports';
import { RateLimitError, UserError } from './errors';
import { noteKind } from './health';

/** The source name of this run's rows in the Health tab's Latest errors. */
export const HEALTH_SOURCE = 'personalData';

/** The Health kind of a KVS state value that does not fit its shape (N6). */
export const STATE_UNREADABLE = 'PersonalDataStateUnreadable';

const NO_COUNTS: ReportCounts = {
  accounts: 0,
  reported: 0,
  closed: 0,
  updated: 0,
  failedBatches: 0,
  status: null,
};

export interface ErasureCounts {
  /** Closed accounts erased everywhere and taken off the work list. */
  accountsDone: number;
  /** Closed accounts still on the work list after this run. */
  accountsWaiting: number;
  /** Determination issue properties whose decidedBy now holds the marker. */
  propertiesErased: number;
  /** Properties that mirror another record or name someone else, so they were left as they are. */
  propertiesLeft: number;
  /** Requests whose property could not be handled; their determination rows wait for a later run. */
  propertiesBlocked: number;
  /** Requests erased after 28 days with their property still unreachable. */
  unreachable: number;
  erasedRows: number;
  reviewersRemoved: number;
  failures: number;
  /** The run stopped on its time budget or a Jira rate limit; the next daily run goes on. */
  deferred: boolean;
}

export interface PersonalDataRun {
  /** The counts of the report cycle; null when no cycle is open and the last is under 7 days old. */
  report: ReportCounts | null;
  erasure: ErasureCounts;
}

/**
 * The daily personal data run (spec 2026-12-11, fix rounds). A report cycle sends every stored
 * account ID, with the newest time Nightround wrote it, in account ID order. A 429, a 5xx or no
 * answer stops the day, and the next daily run resumes at that request; another 4xx skips it. Each account Atlassian says is closed goes
 * on a work list in KVS. Seven days after a cycle completes, the next one starts. Every day the
 * run works through the list within a time budget. Logs and Health hold counts, kinds and a status
 * code, never an account ID or an issue key; Health gets at most one row per kind per run (N7).
 */
export async function runPersonalData(deps: PersonalDataDeps): Promise<PersonalDataRun> {
  const start = deps.clock();
  const deadline = start.getTime() + ERASURE_BUDGET_MS;
  const notes = new Map<string, number>();
  const note = (kind: string, n = 1) => notes.set(kind, (notes.get(kind) ?? 0) + n);

  const stored = await deps.state.erasure();
  let state = stored.value;
  const lastRead = await deps.state.lastReport();
  if (stored.unreadable || lastRead.unreadable) {
    note(STATE_UNREADABLE);
    deps.log.warn('personal data state unreadable', {
      lastReport: lastRead.unreadable,
      workList: stored.unreadable,
    });
  }
  // Replaced at once, so the next run reads it.
  if (stored.unreadable) await deps.state.saveErasure(state);

  let report: ReportCounts | null = null;
  if (lastRead.unreadable) {
    // Read as reported now: no report today, and none daily because of it (N6).
    await deps.state.saveLastReport({
      reportedAt: start.toISOString(),
      attemptedAt: null,
      result: NO_COUNTS,
      cycle: null,
    });
  } else if (reportDue(lastRead.value, start)) {
    const cycle = await reportAccounts(deps, start, lastRead.value, note);
    report = cycle.counts;
    state = addPending(state, cycle.closed, start);
    // The work list first: a closed account must not be lost if the run stops later.
    await deps.state.saveErasure(state);
    await deps.state.saveLastReport({
      reportedAt: cycle.complete ? start.toISOString() : (lastRead.value?.reportedAt ?? null),
      attemptedAt: cycle.sent ? start.toISOString() : (lastRead.value?.attemptedAt ?? null),
      result: report,
      cycle: cycle.complete ? null : { startedAt: cycle.startedAt, after: cycle.after },
    });
    const { status: _status, ...counts } = report;
    deps.log.info('personal data reported', { ...counts, complete: cycle.complete });
  }
  const erasure = await eraseClosed(deps, state, deadline, note);
  deps.log.info('personal data erasure', { ...erasure });
  for (const [kind, n] of notes) {
    await noteKind(deps, HEALTH_SOURCE, n === 1 ? kind : `${kind} x${n}`);
  }
  return { report, erasure };
}

interface CycleRun {
  counts: ReportCounts;
  closed: string[];
  startedAt: string;
  after: string | null;
  /** Every request of the cycle has been answered, or skipped after a 4xx. */
  complete: boolean;
  /** This run sent at least one request. */
  sent: boolean;
  /** A refusal stopped the day; the next daily run resumes at the refused request. */
  stopped: boolean;
}

/**
 * True for a 4xx other than 429 (a malformed request, 401, 403): the same request would be refused
 * again, so the cycle goes on without it. A 429, a 5xx or no answer may pass by tomorrow.
 */
export function skipsRequest(status: number | null): boolean {
  return status !== null && status >= 400 && status < 500 && status !== 429;
}

/**
 * Sends the requests of the open cycle, or of a new one, in account ID order (N3). A 429, a 5xx
 * or no answer stops the day: the next daily run resumes at that request, so no account is sent
 * twice in a cycle. Another 4xx skips that request, noted in Health; its accounts are reported
 * again by the next cycle. An account stored after the cursor passed its place waits for the next
 * cycle.
 */
async function reportAccounts(
  deps: PersonalDataDeps,
  now: Date,
  last: LastReport | null,
  note: (kind: string) => void,
): Promise<CycleRun> {
  const open = last?.cycle ?? null;
  const settings = await deps.settings.settings();
  const stored = await deps.accounts.accounts();
  // Settings keep no save time, so a reviewer is reported as written now.
  const reviewers = settings.reviewers.map((accountId) => ({
    accountId,
    updatedAt: now.toISOString(),
  }));
  const accounts = collectAccounts([...stored, ...reviewers], now);
  const after = open?.after ?? null;
  const pending = after === null ? accounts : accounts.filter((a) => a.accountId > after);
  const counts: ReportCounts = {
    ...(open && last ? last.result : NO_COUNTS),
    accounts: accounts.length,
  };
  const run: CycleRun = {
    counts,
    closed: [],
    startedAt: open?.startedAt ?? now.toISOString(),
    after,
    complete: false,
    sent: false,
    stopped: false,
  };
  const closed = new Set<string>();
  let done = 0;
  for (const batch of batches(pending, REPORT_BATCH)) {
    run.sent = true;
    try {
      const answers = await deps.reporter.report(batch);
      counts.reported += batch.length;
      const sent = new Set(batch.map((a) => a.accountId));
      for (const answer of answers) {
        if (!sent.has(answer.accountId)) continue;
        if (answer.status === 'closed') closed.add(answer.accountId);
        else if (answer.status === 'updated') counts.updated += 1;
      }
      run.after = batch[batch.length - 1]?.accountId ?? run.after;
      done += batch.length;
    } catch (error) {
      const status = rejectionStatus(error);
      counts.failedBatches += 1;
      counts.status = status;
      note(`ReportRefused ${status ?? 'network'}`);
      const skip = skipsRequest(status);
      deps.log.warn('personal data report refused', {
        status,
        batch: batch.length,
        notReported: skip ? batch.length : pending.length - done,
      });
      if (!skip) {
        run.stopped = true;
        break;
      }
      // Sending the same request again would be refused again: the cycle goes on without it.
      run.after = batch[batch.length - 1]?.accountId ?? run.after;
      done += batch.length;
    }
  }
  counts.closed += closed.size;
  run.closed = [...closed];
  run.complete = !run.stopped;
  return run;
}

/** Thrown inside the work loop when the run must stop for the day. */
class StopForToday extends Error {}

async function eraseClosed(
  deps: PersonalDataDeps,
  initial: ErasureState,
  deadline: number,
  note: (kind: string, n?: number) => void,
): Promise<ErasureCounts> {
  const counts: ErasureCounts = {
    accountsDone: 0,
    accountsWaiting: 0,
    propertiesErased: 0,
    propertiesLeft: 0,
    propertiesBlocked: 0,
    unreachable: 0,
    erasedRows: 0,
    reviewersRemoved: 0,
    failures: 0,
    deferred: false,
  };
  const state: ErasureState = structuredClone(initial);
  for (const entry of [...state.accounts]) {
    try {
      const done = await eraseAccount(deps, state, entry, deadline, counts, note);
      if (done) {
        state.accounts = state.accounts.filter((a) => a.accountId !== entry.accountId);
        counts.accountsDone += 1;
      }
    } catch (error) {
      if (error instanceof StopForToday) {
        counts.deferred = true;
        break;
      }
      counts.failures += 1;
      if (!(error instanceof UserError || error instanceof RateLimitError)) {
        note(errorKind(error));
      }
    } finally {
      // Saved after every account, so a later failure keeps what this one achieved.
      await deps.state.saveErasure(state);
    }
  }
  if (counts.unreachable > 0) note('PropertyUnreachable', counts.unreachable);
  counts.accountsWaiting = state.accounts.length;
  return counts;
}

/**
 * One closed account: request by request, its determination property then that request's
 * determination rows; then every other account column and the reviewers, whatever requests are
 * still blocked (N4). Resolves true when nothing names the account any more. The determination
 * rows that still hold the ID are what is left, so a run that stops partway resumes from them.
 * The 28 days run per account, from the first run that found one of its requests blocked (N2).
 */
async function eraseAccount(
  deps: PersonalDataDeps,
  state: ErasureState,
  entry: PendingErasure,
  deadline: number,
  counts: ErasureCounts,
  note: (kind: string) => void,
): Promise<boolean> {
  // N5: an account with no determination rows still costs SQL and settings calls.
  if (deps.clock().getTime() >= deadline) throw new StopForToday();
  const { accountId } = entry;
  const ids = new Map<string, Set<string>>();
  for (const row of await deps.accounts.determinationRows(accountId)) {
    const set = ids.get(row.issueKey) ?? new Set<string>();
    set.add(row.id);
    ids.set(row.issueKey, set);
  }
  const graceDone = entry.blockedSince !== null && graceOver(entry.blockedSince, deps.clock());

  let blocked = 0;
  for (const [issueKey, recordIds] of ids) {
    if (deps.clock().getTime() >= deadline) throw new StopForToday();
    const handled = await eraseProperty(deps, accountId, issueKey, recordIds, counts);
    if (!handled) {
      if (!graceDone) {
        blocked += 1;
        entry.blockedSince ??= deps.clock().toISOString();
        counts.propertiesBlocked += 1;
        continue;
      }
      // 28 days without reaching the property: the rows are erased anyway.
      counts.unreachable += 1;
      state.unreachableProperties += 1;
    }
    counts.erasedRows += await deps.accounts.eraseDetermination(accountId, issueKey);
  }

  counts.erasedRows += await deps.accounts.eraseOthers(accountId);
  const settings = await deps.settings.settings();
  if (settings.reviewers.includes(accountId)) {
    const reviewers = settings.reviewers.filter((id) => id !== accountId);
    await deps.settings.saveSettings({ ...settings, reviewers });
    counts.reviewersRemoved += 1;
    if (reviewers.length === 0) {
      state.reviewersEmptiedAt = deps.clock().toISOString();
      note('NoReviewers');
    }
  }
  entry.blockedCount = blocked;
  if (blocked === 0) entry.blockedSince = null;
  return blocked === 0;
}

/**
 * The determination property of one request. Read as the app immediately before the write, and
 * rewritten only when it names the account and mirrors one of the records being erased (M1), with
 * its hash kept. Resolves false when the app could not handle it: a 404 (no property, no request,
 * or one the app cannot see), an unreadable property, a failed write, or any Jira failure but a
 * rate limit, which stops the run for the day.
 */
async function eraseProperty(
  deps: PersonalDataDeps,
  accountId: string,
  issueKey: string,
  recordIds: Set<string>,
  counts: ErasureCounts,
): Promise<boolean> {
  try {
    const parsed = parseDeterminationProperty(await deps.properties.determinationAsApp(issueKey));
    if (!parsed) return false;
    if (parsed.decidedBy !== accountId || !recordIds.has(parsed.recordId)) {
      counts.propertiesLeft += 1;
      return true;
    }
    const written = await deps.properties.setDeterminationAsApp(issueKey, {
      ...parsed,
      decidedBy: ERASED_ACCOUNT,
    });
    if (!written) return false;
    counts.propertiesErased += 1;
    return true;
  } catch (error) {
    if (error instanceof RateLimitError) throw new StopForToday();
    return false;
  }
}
