import { batches, collectAccounts, REPORT_BATCH, rejectionStatus } from '../domain/personal-data';
import type { PersonalDataDeps } from '../ports';

export interface PersonalDataResult {
  /** Distinct accounts stored. */
  accounts: number;
  /** Accounts Atlassian answered for (200 or 204). */
  reported: number;
  closed: number;
  updated: number;
  /** Closed accounts erased from SQL. */
  erased: number;
  erasedRows: number;
  reviewersRemoved: number;
  eraseFailures: number;
  failedBatches: number;
  /** The status of the last refused request; null when none was refused or it had no status. */
  status: number | null;
}

/** Atlassian is limiting the app: the rest waits for next week's run. */
const RATE_LIMITED = 429;

/**
 * The weekly personal data report (spec 2026-12-11). Reports every stored account ID with the
 * newest time Nightround wrote it, then erases each account Atlassian says is closed: the marker
 * replaces it in SQL, and it leaves the reviewers. A refused request is retried by next week's
 * run. Logs hold counts and a status code, never an account ID.
 */
export async function reportPersonalData(deps: PersonalDataDeps): Promise<PersonalDataResult> {
  const now = deps.clock();
  const settings = await deps.settings.settings();
  const stored = await deps.accounts.accounts();
  // Settings keep no save time, so a reviewer is reported as written now.
  const reviewers = settings.reviewers.map((accountId) => ({
    accountId,
    updatedAt: now.toISOString(),
  }));
  const accounts = collectAccounts([...stored, ...reviewers], now);

  const result: PersonalDataResult = {
    accounts: accounts.length,
    reported: 0,
    closed: 0,
    updated: 0,
    erased: 0,
    erasedRows: 0,
    reviewersRemoved: 0,
    eraseFailures: 0,
    failedBatches: 0,
    status: null,
  };

  const closed = new Set<string>();
  let start = 0;
  for (const batch of batches(accounts, REPORT_BATCH)) {
    try {
      const answers = await deps.reporter.report(batch);
      result.reported += batch.length;
      const sent = new Set(batch.map((a) => a.accountId));
      for (const answer of answers) {
        if (!sent.has(answer.accountId)) continue;
        if (answer.status === 'closed') closed.add(answer.accountId);
        else if (answer.status === 'updated') result.updated += 1;
      }
    } catch (error) {
      const status = rejectionStatus(error);
      result.failedBatches += 1;
      result.status = status;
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
  result.closed = closed.size;

  const gone = new Set<string>();
  for (const accountId of closed) {
    try {
      result.erasedRows += await deps.accounts.erase(accountId);
      result.erased += 1;
      gone.add(accountId);
    } catch {
      // The rows still hold the account, so next week's report names it and erases it again.
      result.eraseFailures += 1;
    }
  }

  if (gone.size > 0) {
    // Read again: an admin may have saved Settings while the report ran.
    const current = await deps.settings.settings();
    const kept = current.reviewers.filter((id) => !gone.has(id));
    result.reviewersRemoved = current.reviewers.length - kept.length;
    if (result.reviewersRemoved > 0) {
      await deps.settings.saveSettings({ ...current, reviewers: kept });
    }
  }

  const { status: _status, ...counts } = result;
  deps.log.info('personal data reported', counts);
  return result;
}
