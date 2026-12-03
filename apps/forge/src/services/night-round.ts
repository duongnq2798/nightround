import { RULES_VERSION, type TriageResult, triage } from '@nightround/screening';
import { llmAllowed, utcDay } from '../domain/budget';
import { cachePoliciesFor, isCacheable } from '../domain/cache';
import { contentHash, fullText, issueSegments, withSegmentTimes, yearOf } from '../domain/content';
import { triageMetrics } from '../domain/health';
import { contractIdentifiers } from '../domain/identifiers';
import type { ScanJob } from '../domain/jobs';
import {
  candidatePolicy,
  carriedDismissal,
  effectiveStatus,
  findingFrom,
  JOB_BUDGET_MS,
  MAX_SCAN_ISSUES,
  MAX_SCANS_PER_DAY,
  mapLimit,
  PROGRESS_EVERY,
  SCAN_BATCH,
  SCAN_CONCURRENCY,
  scanJql,
} from '../domain/night-round';
import { isProtected, SCAN_WINDOWS } from '../domain/settings';
import type { CountingLlm, Deps, ScanRow } from '../ports';
import { UserError } from './errors';
import { noteTriageCounts } from './health';
import { createLlm, MAX_LLM_CHARS } from './triage-job';

const ERROR_CHARS = 300;

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, ERROR_CHARS);

function windowFrom(input: unknown): number | null {
  if (typeof input !== 'object' || input === null) return null;
  const days = (input as { windowDays?: unknown }).windowDays;
  return (SCAN_WINDOWS as readonly number[]).includes(days as number) ? (days as number) : null;
}

/** Starts a Night round on the caller's project and queues its first part (spec §6.2). */
export async function startScan(
  ctx: { projectKey: string; accountId: string },
  input: unknown,
  deps: Deps,
): Promise<ScanRow> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, ctx.projectKey)) {
    throw new UserError('This project is not protected. Add it in Nightround settings first.');
  }
  const windowDays = windowFrom(input);
  if (windowDays === null) throw new UserError('Choose a window of 30, 90 or 365 days.');
  const now = deps.clock();
  const today = utcDay(now);
  if ((await deps.usage.scansOn(today)) >= MAX_SCANS_PER_DAY) {
    throw new UserError('Three night rounds ran today. The next one can start tomorrow (UTC).');
  }
  const latest = await deps.scans.latest(ctx.projectKey);
  if (latest && effectiveStatus(latest, now) === 'running') {
    throw new UserError('A night round is already running in this project.');
  }
  const stamp = now.toISOString();
  const scan = await deps.scans.create({
    id: deps.ids(),
    projectKey: ctx.projectKey,
    windowDays,
    startedBy: ctx.accountId,
    startedAt: stamp,
    finishedAt: null,
    status: 'running',
    issueIds: null,
    cursor: 0,
    total: null,
    capped: false,
    reviewed: 0,
    evaluated: 0,
    candidates: 0,
    skipped: 0,
    held: 0,
    llmCalls: 0,
    error: null,
    updatedAt: stamp,
  });
  await deps.usage.addScan(today);
  try {
    await deps.queue.pushScan({ scanId: scan.id, part: 0 });
  } catch (error) {
    const failedAt = deps.clock().toISOString();
    await deps.scans.update(scan.id, {
      status: 'failed',
      error: errorText(error),
      finishedAt: failedAt,
      updatedAt: failedAt,
    });
    throw error;
  }
  deps.log.info('scan started', { scanId: scan.id, projectKey: ctx.projectKey, windowDays });
  return scan;
}

/** After the last retry (the handler, Task 7): the scan keeps what it found and reads as partial. */
export async function markScanPartial(scanId: string, error: unknown, deps: Deps) {
  const stamp = deps.clock().toISOString();
  await deps.scans.update(scanId, {
    status: 'partial',
    error: errorText(error),
    finishedAt: stamp,
    updatedAt: stamp,
  });
  deps.log.warn('scan partial', { scanId });
}

export type ScanJobOutcome =
  | { status: 'skipped'; reason: 'not-found' | 'not-running' }
  | { status: 'continued' | 'done'; reviewed: number; llmCalls: number };

/**
 * One slice of a scan: reviews batches from the cursor until done or the time budget is used up.
 * The cursor and the counters are saved together after each batch, and a finding is inserted only
 * once per request, so a batch that runs twice neither counts nor files a request twice.
 */
export async function runScanJob(
  job: ScanJob,
  deps: Deps,
  startedAtMs: number = deps.clock().getTime(),
): Promise<ScanJobOutcome> {
  const scan = await deps.scans.get(job.scanId);
  if (!scan) return { status: 'skipped', reason: 'not-found' };
  if (scan.status !== 'running') return { status: 'skipped', reason: 'not-running' };
  const settings = await deps.settings.settings();
  const { id: scanId, seq } = scan;

  let ids = scan.issueIds;
  let total = scan.total ?? 0;
  if (ids === null) {
    const found = await deps.search.closedIds(
      scanJql(scan.projectKey, scan.windowDays),
      MAX_SCAN_ISSUES + 1,
    );
    ids = found.slice(0, MAX_SCAN_ISSUES);
    total = ids.length;
    await deps.scans.update(scanId, {
      issueIds: ids,
      total,
      capped: found.length > MAX_SCAN_ISSUES,
      updatedAt: deps.clock().toISOString(),
    });
  }

  let { cursor, evaluated, candidates, held, llmCalls, skipped } = scan;
  // R16: a listed request the batch did not return is skipped, never reviewed.
  let reviewed = cursor - skipped;
  const publish = async (status: ScanRow['status']) => {
    try {
      await deps.realtime.publish({
        scanId,
        seq,
        status,
        total,
        reviewed,
        evaluated,
        candidates,
        held,
        skipped,
      });
    } catch (error) {
      deps.log.warn('scan progress not published', { scanId, error: errorText(error) });
    }
  };

  // One client per job, made when the first request needs the LLM.
  // The promise is kept, so requests that run side by side share one client and one count.
  const llmHolder: { client: CountingLlm | null; pending: Promise<CountingLlm> | null } = {
    client: null,
    pending: null,
  };
  const getClient = () => {
    llmHolder.pending ??= createLlm(deps, scanId).then((made) => {
      llmHolder.client = made;
      return made;
    });
    return llmHolder.pending;
  };

  await publish('running');
  let first = true;
  while (cursor < total && (first || deps.clock().getTime() - startedAtMs < JOB_BUDGET_MS)) {
    first = false;
    const keys = ids.slice(cursor, cursor + SCAN_BATCH);
    const issues = new Map((await deps.search.readBatch(keys)).map((issue) => [issue.key, issue]));
    const latest = await deps.determinations.latestForKeys(keys);
    const day = utcDay(deps.clock());
    const usedAtStart = await deps.usage.callsOn(day);
    const before = {
      calls: llmHolder.client?.calls ?? 0,
      inputTokens: llmHolder.client?.inputTokens ?? 0,
      outputTokens: llmHolder.client?.outputTokens ?? 0,
    };
    const batchStart = { cursor, reviewed, skipped, evaluated, candidates, held };
    // Counted when a call starts, so requests running side by side share one cap.
    let started = 0;
    let batchEvaluated = 0;
    let batchCandidates = 0;
    let batchHeld = 0;
    let batchSkipped = 0;
    const batchCounts: Record<string, number> = {};
    let done = 0;
    const budgetNow = () =>
      llmAllowed({
        flag: deps.llm.flag(),
        usedToday: usedAtStart + started,
        cap: settings.dailyLlmCap,
      });
    const budgetLeft = () => budgetNow().allowed;
    const llmOpen = budgetLeft();

    const spend = async () => {
      const spent = {
        calls: (llmHolder.client?.calls ?? 0) - before.calls,
        inputTokens: (llmHolder.client?.inputTokens ?? 0) - before.inputTokens,
        outputTokens: (llmHolder.client?.outputTokens ?? 0) - before.outputTokens,
      };
      if (spent.calls > 0) {
        // Real spend, even when the batch failed: the day's cap and the scan both count it.
        await deps.usage.add(day, spent);
        llmCalls += spent.calls;
        await deps.scans.update(scanId, { llmCalls });
      }
    };
    try {
      await mapLimit(keys, SCAN_CONCURRENCY, async (key, index) => {
        const issue = issues.get(key);
        if (issue) {
          const policy = candidatePolicy(latest.get(key));
          if (policy === 'evaluated') {
            batchEvaluated += 1;
          } else {
            const segments = issueSegments(issue);
            const hash = contentHash(segments);
            const hit = await deps.triageCache.get(hash, cachePoliciesFor(policy), RULES_VERSION);
            let result: TriageResult | null = hit && withSegmentTimes(hit, segments);
            // The app's own refusal, when it withheld the LLM or stopped it at the cap (Health).
            let budget: 'cap' | 'kill-switch' | null = null;
            if (!result) {
              if (!llmOpen) budget = budgetNow().reason;
              const llm = llmOpen ? await getClient() : null;
              result = await triage(segments, {
                llm: llm && {
                  model: llm.model,
                  complete: async (request) => {
                    if (!budgetLeft()) {
                      budget = budgetNow().reason;
                      throw new Error('The daily LLM cap is used up.');
                    }
                    started += 1;
                    return llm.complete(request);
                  },
                },
                llmPolicy: policy,
                maxLlmChars: MAX_LLM_CHARS,
              });
              if (isCacheable(result)) {
                await deps.triageCache.put(hash, policy, result);
                // R4: a hybrid answer to a 'when-flagged' lookup is as good as an 'always' one.
                if (policy === 'when-flagged' && result.fallbackReason === null) {
                  await deps.triageCache.put(hash, 'always', result);
                }
              }
            }
            for (const metric of triageMetrics('night-round', {
              mode: result.mode,
              fallbackReason: result.fallbackReason,
              cached: hit !== null,
              budget,
            })) {
              batchCounts[metric] = (batchCounts[metric] ?? 0) + 1;
            }
            if (result.verdict !== 'unlikely') {
              const found = contractIdentifiers(
                fullText(segments),
                yearOf(issue.created, deps.clock().getUTCFullYear()),
              );
              const lots = [...found.lots, ...found.udis.flatMap((u) => (u.lot ? [u.lot] : []))];
              const row = findingFrom({
                scanId,
                issue,
                position: batchStart.cursor + index,
                result,
                lots,
                closedBy: await deps.search.closer(key),
                contentHash: hash,
                now: deps.clock().toISOString(),
              });
              if (row) {
                const carried = carriedDismissal(await deps.findings.forIssue(key), seq, hash);
                if (carried) {
                  deps.log.info('dismissal carried', {
                    scanId,
                    issueKey: key,
                    carriedFrom: carried.carriedFrom,
                  });
                }
                await deps.findings.insert(carried ? { ...row, ...carried } : row);
              }
              batchCandidates += 1;
              if (row?.held) batchHeld += 1;
            }
          }
        } else {
          // Deleted, moved, or no longer readable since the round listed it (R16).
          batchSkipped += 1;
          deps.log.warn('request not read', { scanId, issueKey: key });
        }
        done += 1;
        if (done % PROGRESS_EVERY === 0) {
          // Shown live only; the saved counters move with the cursor, after the batch.
          reviewed = batchStart.reviewed + done - batchSkipped;
          skipped = batchStart.skipped + batchSkipped;
          evaluated = batchStart.evaluated + batchEvaluated;
          candidates = batchStart.candidates + batchCandidates;
          held = batchStart.held + batchHeld;
          await deps.scans.update(scanId, { updatedAt: deps.clock().toISOString() });
          await publish('running');
        }
      });
    } finally {
      await spend();
    }
    // Once per batch, and only after it succeeded: a batch that fails and reruns counts once.
    await noteTriageCounts(deps, batchCounts);
    cursor = batchStart.cursor + keys.length;
    skipped = batchStart.skipped + batchSkipped;
    reviewed = cursor - skipped;
    evaluated = batchStart.evaluated + batchEvaluated;
    // Counted from the rows, so a batch that ran twice does not count its findings twice.
    const filed = await deps.findings.list(scanId);
    candidates = filed.length;
    held = filed.filter((finding) => finding.held).length;
    await deps.scans.update(scanId, {
      cursor,
      reviewed,
      evaluated,
      candidates,
      held,
      skipped,
      llmCalls,
      updatedAt: deps.clock().toISOString(),
    });
  }

  if (cursor >= total) {
    const finishedAt = deps.clock().toISOString();
    await deps.scans.update(scanId, { status: 'done', finishedAt, updatedAt: finishedAt });
    await publish('done');
    deps.log.info('scan finished', {
      scanId,
      total,
      reviewed,
      evaluated,
      candidates,
      held,
      skipped,
      llmCalls,
    });
    return { status: 'done', reviewed, llmCalls };
  }
  await deps.queue.pushScan({ scanId, part: job.part + 1 });
  await publish('running');
  return { status: 'continued', reviewed, llmCalls };
}
