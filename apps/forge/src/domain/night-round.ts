import type { DeterminationRecord, Evidence } from '@nightround/contract';
import type { LlmPolicy, TriageResult } from '@nightround/screening';
import type { FindingRow, ScanIssue, ScanRow, ScanStatus } from '../ports';
import { PROJECT_KEY_RE, SCAN_WINDOWS } from './settings';

/** Spec §5.3 and R1: a scan reviews at most this many requests. */
export const MAX_SCAN_ISSUES = 500;
/** Spec §5.3: scans per installation per UTC day. */
export const MAX_SCANS_PER_DAY = 3;
export const SCAN_BATCH = 50;
/** A progress event and a heartbeat every this many requests. */
export const PROGRESS_EVERY = 10;
/** One consumer invocation works this long, then hands the rest to the next part. */
export const JOB_BUDGET_MS = 600_000;
/** A running scan with no heartbeat for this long reads as partial. */
export const STALE_SCAN_MS = 15 * 60_000;
export const SCAN_CONCURRENCY = 4;

const MAX_EVIDENCE = 3;
const MAX_QUOTE = 300;

/** The closed requests of a project resolved in the last 1 to 365 days, newest first (R4). */
export function closedJql(projectKey: string, days: number): string {
  if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Not a project key.');
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('The window must be 1 to 365 days.');
  }
  return `project = "${projectKey}" AND statusCategory = Done AND resolved >= -${days}d ORDER BY resolved DESC`;
}

/** A scan's query: the same, for the three windows a round offers. */
export function scanJql(projectKey: string, windowDays: number): string {
  if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Not a project key.');
  if (!(SCAN_WINDOWS as readonly number[]).includes(windowDays)) {
    throw new Error('The window must be 30, 90 or 365 days.');
  }
  return closedJql(projectKey, windowDays);
}

/**
 * How a closed request is read: 'evaluated' ones keep the decision a person (or a fast review of
 * a hybrid triage) already made, so the scan counts them and does nothing else. A request never
 * decided, or one decided fast on the rules alone, goes to the LLM (R3).
 */
export function candidatePolicy(latest: DeterminationRecord | undefined): 'evaluated' | LlmPolicy {
  if (!latest) return 'when-flagged';
  if (latest.path === 'reviewer') return 'evaluated';
  return latest.triageMode === 'hybrid' ? 'evaluated' : 'always';
}

const dedupe = (items: string[]) => [...new Set(items)];

/** Harm mentioned, and the harm floor lifted the model's 'unlikely' to 'possible' (spec §15, §19 item 1). */
export function isHeldForPerson(result: TriageResult): boolean {
  return (
    result.mode === 'hybrid' &&
    result.harmSignal &&
    result.llmVerdict === 'unlikely' &&
    result.verdict === 'possible'
  );
}

/** null for 'unlikely'. Evidence is cut to three items of at most 300 characters. */
export function findingFrom(input: {
  scanId: string;
  issue: ScanIssue;
  position: number;
  result: TriageResult;
  lots: string[];
  closedBy: string | null;
  /** The triage content hash of the request as this scan read it (R15). */
  contentHash: string;
  now: string;
}): FindingRow | null {
  const { result, issue } = input;
  if (result.verdict === 'unlikely') return null;
  const evidence: Evidence[] = result.evidence.slice(0, MAX_EVIDENCE).map((item) => ({
    ...item,
    quote: item.quote.slice(0, MAX_QUOTE),
  }));
  return {
    scanId: input.scanId,
    issueKey: issue.key,
    position: input.position,
    score: result.score,
    verdict: result.verdict,
    harmSignal: result.harmSignal,
    held: isHeldForPerson(result),
    evidence,
    categories: result.categories,
    lots: dedupe(input.lots),
    mode: result.mode,
    resolvedAt: issue.resolved,
    closedBy: input.closedBy,
    status: 'open',
    actor: null,
    reason: null,
    updatedAt: input.now,
    contentHash: input.contentHash,
    carriedFrom: null,
  };
}

/** A finding of the request in some round, as FindingStore.forIssue returns it. */
export interface PriorFinding {
  row: FindingRow;
  seq: number;
}

export type CarriedDismissal = Pick<
  FindingRow,
  'status' | 'actor' | 'reason' | 'updatedAt' | 'carriedFrom'
>;

/**
 * R15: the newest finding of the request from an earlier round decides. It carries only when it
 * was dismissed, it stored a hash, and that hash equals the one this round read. Anything else
 * (changed text, a Plan 4 row, a reopen) leaves the new finding open. The round number is the
 * first round's, however often the dismissal was carried.
 */
export function carriedDismissal(
  history: PriorFinding[],
  currentSeq: number,
  hash: string,
): CarriedDismissal | null {
  const prior = history.filter((h) => h.seq < currentSeq).sort((a, b) => b.seq - a.seq)[0];
  if (prior?.row.status !== 'dismissed') return null;
  if (prior.row.contentHash === null || prior.row.contentHash !== hash) return null;
  return {
    status: 'dismissed',
    actor: prior.row.actor,
    reason: prior.row.reason,
    updatedAt: prior.row.updatedAt,
    carriedFrom: prior.row.carriedFrom ?? prior.seq,
  };
}

/** Held findings last; within each part, harm first, then score descending, then position. */
export function orderFindings(rows: FindingRow[]): FindingRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(a.held) - Number(b.held) ||
      Number(b.harmSignal) - Number(a.harmSignal) ||
      b.score - a.score ||
      a.position - b.position,
  );
}

/** A running scan whose updatedAt is older than STALE_SCAN_MS reads as 'partial'. */
export function effectiveStatus(scan: ScanRow, now: Date): ScanStatus {
  if (scan.status !== 'running') return scan.status;
  return now.getTime() - Date.parse(scan.updatedAt) > STALE_SCAN_MS ? 'partial' : 'running';
}

/** Runs `fn` over `items` with at most `limit` in flight; results keep the order of `items`. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const state: { failed: { error: unknown } | null } = { failed: null };
  const worker = async () => {
    while (!state.failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await fn(items[index] as T, index);
      } catch (error) {
        state.failed ??= { error };
        throw error;
      }
    }
  };
  // Once one item fails no new item starts; the first error is thrown after the running ones settle.
  await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (state.failed) throw state.failed.error;
  return results;
}
