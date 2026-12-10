import { parseDeterminationProperty } from '../domain/determination';
import {
  addPending,
  batches,
  collectAccounts,
  ERASED_ACCOUNT,
  ERASURE_BUDGET_MS,
  type ErasureState,
  graceOver,
  type PendingErasure,
  REPORT_BATCH,
  type ReportCounts,
  rejectionStatus,
  reportDue,
} from '../domain/personal-data';
import type { PersonalDataDeps } from '../ports';
import { RateLimitError } from './errors';
import { noteError, noteKind } from './health';

/** The source name of this run's rows in the Health tab's Latest errors. */
export const HEALTH_SOURCE = 'personalData';

/** Atlassian is limiting the app: the rest of the report waits for the next daily run. */
const RATE_LIMITED = 429;

export interface ErasureCounts {
  /** Closed accounts erased everywhere and taken off the work list. */
  accountsDone: number;
  /** Closed accounts still on the work list after this run. */
  accountsWaiting: number;
  /** Determination issue properties whose decidedBy now holds the marker. */
  propertiesErased: number;
  /** Properties that mirror another record or name someone else, so they were left as they are. */
  propertiesLeft: number;
  /** Requests whose property could not be handled; their SQL rows wait for a later run. */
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
  /** null when the last successful report is less than 7 days old. */
  report: ReportCounts | null;
  erasure: ErasureCounts;
}

/**
 * The daily personal data run (spec 2026-12-11, fix round). Once a 7-day cycle it reports every
 * stored account ID with the newest time Nightround wrote it, and puts each account Atlassian
 * says is closed on a work list in KVS. Every day it works through that list within a time
 * budget. Logs and Health hold counts, kinds and a status code, never an account ID or an issue key.
 */
export async function runPersonalData(deps: PersonalDataDeps): Promise<PersonalDataRun> {
  const start = deps.clock();
  const deadline = start.getTime() + ERASURE_BUDGET_MS;
  let state = await deps.state.erasure();
  let report: ReportCounts | null = null;
  const last = await deps.state.lastReport();
  if (reportDue(last, start)) {
    const reported = await reportAccounts(deps, start);
    report = reported.counts;
    state = addPending(state, reported.closed, start);
    // The work list first: a closed account must not be lost if the run stops later.
    await deps.state.saveErasure(state);
    await deps.state.saveLastReport({
      reportedAt:
        report.reported > 0 || report.accounts === 0
          ? start.toISOString()
          : (last?.reportedAt ?? null),
      attemptedAt: start.toISOString(),
      result: report,
    });
    const { status: _status, ...counts } = report;
    deps.log.info('personal data reported', counts);
    if (report.failedBatches > 0) {
      await noteKind(deps, HEALTH_SOURCE, `ReportRefused ${report.status ?? 'network'}`);
    }
  }
  const erasure = await eraseClosed(deps, state, deadline);
  deps.log.info('personal data erasure', { ...erasure });
  return { report, erasure };
}

async function reportAccounts(
  deps: PersonalDataDeps,
  now: Date,
): Promise<{ counts: ReportCounts; closed: string[] }> {
  const settings = await deps.settings.settings();
  const stored = await deps.accounts.accounts();
  // Settings keep no save time, so a reviewer is reported as written now.
  const reviewers = settings.reviewers.map((accountId) => ({
    accountId,
    updatedAt: now.toISOString(),
  }));
  const accounts = collectAccounts([...stored, ...reviewers], now);
  const counts: ReportCounts = {
    accounts: accounts.length,
    reported: 0,
    closed: 0,
    updated: 0,
    failedBatches: 0,
    status: null,
  };
  const closed = new Set<string>();
  let start = 0;
  for (const batch of batches(accounts, REPORT_BATCH)) {
    try {
      const answers = await deps.reporter.report(batch);
      counts.reported += batch.length;
      const sent = new Set(batch.map((a) => a.accountId));
      for (const answer of answers) {
        if (!sent.has(answer.accountId)) continue;
        if (answer.status === 'closed') closed.add(answer.accountId);
        else if (answer.status === 'updated') counts.updated += 1;
      }
    } catch (error) {
      const status = rejectionStatus(error);
      counts.failedBatches += 1;
      counts.status = status;
      const stop = status === RATE_LIMITED;
      deps.log.warn('personal data report refused', {
        status,
        batch: batch.length,
        notReported: stop ? accounts.length - start : batch.length,
      });
      if (stop) break;
    }
    start += batch.length;
  }
  counts.closed = closed.size;
  return { counts, closed: [...closed] };
}

/** Thrown inside the work loop when the run must stop for the day. */
class StopForToday extends Error {}

async function eraseClosed(
  deps: PersonalDataDeps,
  initial: ErasureState,
  deadline: number,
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
      const done = await eraseAccount(deps, state, entry, deadline, counts);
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
      await noteError(deps, HEALTH_SOURCE, error);
    } finally {
      // Saved after every account, so a later failure keeps what this one achieved.
      await deps.state.saveErasure(state);
    }
  }
  counts.accountsWaiting = state.accounts.length;
  return counts;
}

/**
 * One closed account: request by request, its determination property then that request's SQL
 * rows; then every other account column and the reviewers. Resolves true when nothing names the
 * account any more. The SQL rows that still hold the ID are what is left, so a run that stops
 * partway resumes from them.
 */
async function eraseAccount(
  deps: PersonalDataDeps,
  state: ErasureState,
  entry: PendingErasure,
  deadline: number,
  counts: ErasureCounts,
): Promise<boolean> {
  const { accountId } = entry;
  const ids = new Map<string, Set<string>>();
  for (const row of await deps.accounts.determinationRows(accountId)) {
    const set = ids.get(row.issueKey) ?? new Set<string>();
    set.add(row.id);
    ids.set(row.issueKey, set);
  }
  // A request blocked earlier whose rows are gone needs nothing more.
  for (const issueKey of Object.keys(entry.blocked)) {
    if (!ids.has(issueKey)) delete entry.blocked[issueKey];
  }

  for (const [issueKey, recordIds] of ids) {
    if (deps.clock().getTime() >= deadline) throw new StopForToday();
    const handled = await eraseProperty(deps, accountId, issueKey, recordIds, counts);
    if (!handled) {
      const now = deps.clock();
      const blocked = entry.blocked[issueKey];
      const since = blocked?.since ?? now.toISOString();
      if (!graceOver(since, now)) {
        entry.blocked[issueKey] = { since, retries: (blocked?.retries ?? 0) + 1 };
        counts.propertiesBlocked += 1;
        continue;
      }
      // 28 days without reaching the property: the SQL rows are erased anyway.
      counts.unreachable += 1;
      state.unreachableProperties += 1;
      await noteKind(deps, HEALTH_SOURCE, 'PropertyUnreachable');
    }
    delete entry.blocked[issueKey];
    counts.erasedRows += await deps.accounts.eraseDetermination(accountId, issueKey);
  }
  if (Object.keys(entry.blocked).length > 0) return false;

  counts.erasedRows += await deps.accounts.erase(accountId);
  const settings = await deps.settings.settings();
  if (settings.reviewers.includes(accountId)) {
    const reviewers = settings.reviewers.filter((id) => id !== accountId);
    await deps.settings.saveSettings({ ...settings, reviewers });
    counts.reviewersRemoved += 1;
    if (reviewers.length === 0) {
      state.reviewersEmptiedAt = deps.clock().toISOString();
      await noteKind(deps, HEALTH_SOURCE, 'NoReviewers');
    }
  }
  return true;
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
