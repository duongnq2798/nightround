/**
 * Personal data reporting (spec 2026-12-11, personal data and listing). Nightround stores Atlassian
 * account IDs and nothing else about a person; once a week it reports them to Atlassian and erases
 * the ones Atlassian says are closed.
 */

import { z } from 'zod';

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

/** Atlassian's reporting cycle: an account is reported at most once in this many days. */
export const REPORT_CYCLE_DAYS = 7;

/** A daily run starts no new erasure work after this long; the function may run 15 minutes. */
export const ERASURE_BUDGET_MS = 10 * 60_000;

/**
 * Days a request's determination property may stay unreachable as the app (404, unreadable, or a
 * failed write) before its SQL rows are erased anyway, counted as an unreachable property.
 */
export const PROPERTY_GRACE_DAYS = 28;

const DAY_MS = 86_400_000;

export interface ReportCounts {
  /** Distinct accounts stored. */
  accounts: number;
  /** Accounts Atlassian answered for (200 or 204). */
  reported: number;
  closed: number;
  updated: number;
  failedBatches: number;
  /** The status of the last refused request; null when none was refused or it had no status. */
  status: number | null;
}

/** KVS `personal-data:last-report`. */
export interface LastReport {
  /** The last run in which Atlassian answered at least one request; null before the first. */
  reportedAt: string | null;
  /** The last run that reported, whatever the answer. */
  attemptedAt: string;
  result: ReportCounts;
}

const ReportCountsSchema = z.object({
  accounts: z.number().int().min(0),
  reported: z.number().int().min(0),
  closed: z.number().int().min(0),
  updated: z.number().int().min(0),
  failedBatches: z.number().int().min(0),
  status: z.number().int().nullable(),
});

const LastReportSchema = z.object({
  reportedAt: z.string().nullable(),
  attemptedAt: z.string(),
  result: ReportCountsSchema,
});

export function parseLastReport(value: unknown): LastReport | null {
  const parsed = LastReportSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A request whose determination property could not be handled as the app. */
export interface BlockedRequest {
  /** The first run that could not handle it. */
  since: string;
  retries: number;
}

/** A closed account still named somewhere in Nightround's storage. */
export interface PendingErasure {
  accountId: string;
  firstSeen: string;
  /** By issue key; those requests keep their SQL rows until the property is handled. */
  blocked: Record<string, BlockedRequest>;
}

/** KVS `personal-data:pending-erasure`: the work list, and what Health shows of past erasures. */
export interface ErasureState {
  accounts: PendingErasure[];
  /** Requests whose SQL rows were erased after PROPERTY_GRACE_DAYS with the property unreachable. */
  unreachableProperties: number;
  /** When an erasure last left the designated reviewers empty. */
  reviewersEmptiedAt: string | null;
}

const ErasureStateSchema = z.object({
  accounts: z
    .array(
      z.object({
        accountId: z.string().min(1),
        firstSeen: z.string(),
        blocked: z
          .record(z.string(), z.object({ since: z.string(), retries: z.number().int().min(0) }))
          .default({}),
      }),
    )
    .default([]),
  unreachableProperties: z.number().int().min(0).default(0),
  reviewersEmptiedAt: z.string().nullable().default(null),
});

export function parseErasureState(value: unknown): ErasureState {
  const parsed = ErasureStateSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : ErasureStateSchema.parse({});
}

/** True when no report succeeded yet, or the last one is a full cycle old. */
export function reportDue(last: LastReport | null, now: Date): boolean {
  const at = last?.reportedAt ? Date.parse(last.reportedAt) : Number.NaN;
  return !Number.isFinite(at) || now.getTime() - at >= REPORT_CYCLE_DAYS * DAY_MS;
}

/** Adds the closed accounts to the work list; an account already on it keeps its entry. */
export function addPending(state: ErasureState, closed: Iterable<string>, now: Date): ErasureState {
  const accounts = [...state.accounts];
  const known = new Set(accounts.map((a) => a.accountId));
  for (const accountId of closed) {
    if (known.has(accountId)) continue;
    known.add(accountId);
    accounts.push({ accountId, firstSeen: now.toISOString(), blocked: {} });
  }
  return { ...state, accounts };
}

/** True when a property first found unreachable at `since` has had its 28 days. */
export function graceOver(since: string, now: Date): boolean {
  const at = Date.parse(since);
  return !Number.isFinite(at) || now.getTime() - at >= PROPERTY_GRACE_DAYS * DAY_MS;
}

/** Whole days since an ISO time; 0 for an unreadable one. */
export function daysSince(iso: string, now: Date): number {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? Math.max(0, Math.floor((now.getTime() - at) / DAY_MS)) : 0;
}

/** The HTTP status of the Response that privacy.reportPersonalData rejects with; null otherwise. */
export function rejectionStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : null;
}
