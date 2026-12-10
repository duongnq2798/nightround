/**
 * Personal data reporting (spec 2026-12-11, personal data and listing). Nightround stores Atlassian
 * account IDs and nothing else about a person; once a week it reports them to Atlassian and erases
 * the ones Atlassian says are closed.
 */

/** What replaces a closed account's ID in every SQL column that held it. */
export const ERASED_ACCOUNT = 'erased-account';

/** How the app names the recorder of a row whose account was erased. */
export const ERASED_ACCOUNT_NAME = 'a deleted account';

/** Accounts per request to POST /app/report-accounts (the API's limit). */
export const REPORT_BATCH = 90;

/** An ID the app writes when Jira names no one; it is not an account, so it is never reported. */
const NOT_ACCOUNTS = new Set(['unknown', ERASED_ACCOUNT]);

export interface ReportedAccount {
  accountId: string;
  /** RFC 3339: the newest time Nightround wrote this account ID. */
  updatedAt: string;
}

export interface AccountUpdate {
  accountId: string;
  status: 'updated' | 'closed';
}

export function isReportableAccount(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && !NOT_ACCOUNTS.has(value);
}

/**
 * Every reportable account once, with the newest time it was written, sorted by ID. A time that is
 * missing, unreadable or in the future reads as now.
 */
export function collectAccounts(
  found: readonly { accountId: unknown; updatedAt: unknown }[],
  now: Date,
): ReportedAccount[] {
  const newest = new Map<string, number>();
  for (const { accountId, updatedAt } of found) {
    if (!isReportableAccount(accountId)) continue;
    const parsed = typeof updatedAt === 'string' ? Date.parse(updatedAt) : Number.NaN;
    const at = Number.isFinite(parsed) ? Math.min(parsed, now.getTime()) : now.getTime();
    const seen = newest.get(accountId);
    if (seen === undefined || at > seen) newest.set(accountId, at);
  }
  return [...newest]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([accountId, at]) => ({ accountId, updatedAt: new Date(at).toISOString() }));
}

export function batches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

/** The HTTP status of the Response that privacy.reportPersonalData rejects with; null otherwise. */
export function rejectionStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : null;
}
