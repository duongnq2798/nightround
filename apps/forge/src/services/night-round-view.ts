import { z } from 'zod';
import type {
  FindingsPage,
  FindingView,
  NightRoundState,
  ReopenResult,
  ScanView,
} from '../api-types';
import { llmEnabled, utcDay } from '../domain/budget';
import { findingsCsv } from '../domain/csv-export';
import { LOT_WINDOW_DAYS, type LotSummary, summarizeLots } from '../domain/lots';
import {
  effectiveStatus,
  MAX_SCAN_ISSUES,
  MAX_SCANS_PER_DAY,
  mapLimit,
  orderFindings,
} from '../domain/night-round';
import { reopenNote } from '../domain/note';
import { pickReopenTransition } from '../domain/safety-net';
import { ISSUE_KEY_RE, isProtected, isReviewer, projectKeyOf } from '../domain/settings';
import type { Deps, FindingRow, Identity, ScanRow } from '../ports';
import { UserError, userParse } from './errors';
import { queueTriage } from './events';

export interface QueueContext {
  projectKey: string;
  accountId: string;
}

/** Bulk reopen and name lookups work through this many requests at once. */
const CONCURRENCY = 4;
/**
 * One reopen call takes at most this many keys: each costs about 9 sequential calls, so 10 fit the
 * 25 s resolver limit. The page sends its selection (up to 50) in chunks of this size.
 */
export const MAX_REOPEN_KEYS = 10;
const MAX_REASON = 300;
const ERROR_CHARS = 120;
const DAY_MS = 86_400_000;

const NOT_ACTIVE = 'Nightround is not active for this project.';
const NO_SCAN = 'That night round was not found. Reload the page.';
const ALREADY_OPEN = 'Already open in Jira; marked reopened.';
const NOT_VISIBLE = 'You cannot view this request, so Nightround left it alone.';

const ReopenSchema = z.object({
  scanId: z.string().min(1).max(64),
  issueKeys: z
    .array(z.string().regex(ISSUE_KEY_RE, 'Not a request key.'))
    .min(1, 'Choose at least one request.')
    .max(MAX_REOPEN_KEYS, `Reopen at most ${MAX_REOPEN_KEYS} requests at a time.`),
});

const DismissSchema = z.object({
  scanId: z.string().min(1).max(64),
  issueKey: z.string().regex(ISSUE_KEY_RE, 'Not a request key.'),
  reason: z
    .string()
    .trim()
    .min(1, 'Give a reason for dismissing this finding.')
    .max(MAX_REASON, `Keep the reason within ${MAX_REASON} characters.`),
});

const FindingsSchema = z.object({ scanId: z.string().min(1).max(64) });

const ExportSchema = z.object({ scanId: z.string().min(1).max(64) });

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, ERROR_CHARS);

export function scanView(scan: ScanRow, now: Date): ScanView {
  return {
    id: scan.id,
    seq: scan.seq,
    status: effectiveStatus(scan, now),
    windowDays: scan.windowDays,
    startedAt: scan.startedAt,
    finishedAt: scan.finishedAt,
    total: scan.total,
    capped: scan.capped,
    reviewed: scan.reviewed,
    skipped: scan.skipped,
    evaluated: scan.evaluated,
    candidates: scan.candidates,
    held: scan.held,
    llmCalls: scan.llmCalls,
    error: scan.error,
  };
}

/** The scan, when it belongs to the caller's project. */
async function ownScan(ctx: QueueContext, scanId: string, deps: Deps): Promise<ScanRow> {
  const scan = await deps.scans.get(scanId);
  if (!scan || scan.projectKey !== ctx.projectKey) throw new UserError(NO_SCAN);
  return scan;
}

/**
 * Review Focus 2: the findings as the caller may see them. The scan read as the app, so each key
 * is checked with a search as the user; a request that was deleted, moved or hidden is dropped
 * and counted. Summaries are read here and never stored. `as` names the identity of the name
 * reads: the page reads them as the app, the actions as the user (R2).
 */
export async function visibleFindings(
  scan: ScanRow,
  deps: Deps,
  as: Identity = 'app',
): Promise<{ views: FindingView[]; notVisible: number }> {
  const rows = orderFindings(await deps.findings.list(scan.id));
  const seen = await deps.search.visible(rows.map((row) => row.issueKey));
  const shown = rows.filter((row) => seen.has(row.issueKey));
  const accounts = [
    ...new Set(
      shown.flatMap((row) => [row.closedBy, row.actor]).filter((a): a is string => a !== null),
    ),
  ];
  const names = new Map<string, string | null>(
    await mapLimit(accounts, CONCURRENCY, async (id) => {
      const name = await deps.issues.displayName(id, as).catch(() => null);
      return [id, name] as const;
    }),
  );
  const nameOf = (account: string | null) => (account ? (names.get(account) ?? null) : null);
  const views = shown.map((row): FindingView => {
    const found = seen.get(row.issueKey);
    return {
      issueKey: row.issueKey,
      summary: found?.summary ?? '',
      resolvedAt: row.resolvedAt ?? found?.resolved ?? null,
      closedBy: row.closedBy,
      closedByName: nameOf(row.closedBy),
      verdict: row.verdict,
      score: row.score,
      harmSignal: row.harmSignal,
      held: row.held,
      quote: row.evidence[0]?.quote ?? null,
      quoteSource: row.evidence[0]?.source ?? null,
      categories: row.categories,
      lots: row.lots,
      mode: row.mode,
      status: row.status,
      actorName: nameOf(row.actor),
      reason: row.reason,
      updatedAt: row.updatedAt,
      position: row.position,
      carriedFrom: row.carriedFrom,
    };
  });
  return { views, notVisible: rows.length - shown.length };
}

/**
 * The latest Night round of the project and what the caller may do with it. With `light`, the
 * page's first call (R17): the settings, the day's usage and the scan only, so the page paints
 * before the findings' JQL search and name reads; getFindings brings those next.
 */
export async function getNightRound(
  ctx: QueueContext,
  deps: Deps,
  options: { light?: boolean } = {},
): Promise<NightRoundState> {
  const now = deps.clock();
  const today = utcDay(now);
  const [settings, usedToday, scansToday] = await Promise.all([
    deps.settings.settings(),
    deps.usage.callsOn(today),
    deps.usage.scansOn(today),
  ]);
  const base = {
    projectKey: ctx.projectKey,
    protectedProject: isProtected(settings, ctx.projectKey),
    canDismiss: isReviewer(settings, ctx.accountId),
    windowDays: settings.scanWindowDays,
    scansToday,
    maxScansPerDay: MAX_SCANS_PER_DAY,
    maxIssues: MAX_SCAN_ISSUES,
    lotThreshold: settings.lotThreshold,
    lotWindowDays: LOT_WINDOW_DAYS,
    llm: { enabled: llmEnabled(deps.llm.flag()), usedToday, cap: settings.dailyLlmCap },
    today,
  };
  const none = { scan: null, findings: [], notVisible: 0, findingsLoaded: true };
  if (!base.protectedProject) return { ...base, ...none };
  const scan = await deps.scans.latest(ctx.projectKey);
  if (!scan) return { ...base, ...none };
  if (options.light) {
    return {
      ...base,
      scan: scanView(scan, now),
      findings: [],
      notVisible: 0,
      findingsLoaded: false,
    };
  }
  const { views, notVisible } = await visibleFindings(scan, deps);
  return { ...base, scan: scanView(scan, now), findings: views, notVisible, findingsLoaded: true };
}

/** The findings of one round of the caller's project, as the full call shows them (R17). */
export async function getFindings(
  ctx: QueueContext,
  payload: unknown,
  deps: Deps,
): Promise<FindingsPage> {
  const input = userParse(FindingsSchema, payload);
  if (!isProtected(await deps.settings.settings(), ctx.projectKey)) throw new UserError(NOT_ACTIVE);
  const scan = await ownScan(ctx, input.scanId, deps);
  const { views, notVisible } = await visibleFindings(scan, deps);
  return { scanId: scan.id, findings: views, notVisible };
}

async function reopenOne(
  ctx: QueueContext,
  scan: ScanRow,
  key: string,
  row: FindingRow | undefined,
  visible: boolean,
  deps: Deps,
): Promise<ReopenResult> {
  const fail = (message: string): ReopenResult => ({ issueKey: key, ok: false, message });
  if (!row) return fail('This request is not in the night round.');
  if (row.status !== 'open') return fail('This finding was already handled. Reload the page.');
  if (!visible) return fail(NOT_VISIBLE);

  // A retry after a cut-off call finds the request already moved: never move or comment twice.
  let alreadyOpen = false;
  try {
    const current = await deps.issues.read(key, 'user');
    if (current && current.status.category !== 'done') {
      alreadyOpen = true;
    } else {
      const target = pickReopenTransition(await deps.issues.transitionsAsUser(key));
      if (!target) return fail('No transition back to an open status.');
      await deps.issues.transitionAsUser(key, target.id);
    }
  } catch (error) {
    deps.log.warn('reopen failed', { issueKey: key, error: errorText(error) });
    return fail(errorText(error));
  }

  // The request has moved: from here on nothing may leave the finding open.
  let message: string | null = alreadyOpen ? ALREADY_OPEN : null;
  if (!alreadyOpen) {
    try {
      const note = await deps.issues.addInternalCommentAsUser(key, reopenNote(scan.seq));
      if (note.public) {
        deps.log.warn('reopen note came back public', { issueKey: key });
        try {
          await deps.issues.deleteCommentAsUser(key, note.id);
          message = 'Reopened. The note came back public, so Nightround deleted it.';
        } catch {
          message =
            'Reopened, but the note is visible to the customer and could not be deleted. Delete it from the request.';
        }
      }
    } catch (error) {
      deps.log.warn('reopen note not written', { issueKey: key, error: errorText(error) });
      message = 'Reopened, but the note could not be added. You may lack permission to comment.';
    }
  }
  try {
    await deps.marks.clearSeed(key);
    await queueTriage(key, 'reopened', deps, ctx.accountId);
  } catch (error) {
    deps.log.warn('triage not queued after reopen', { issueKey: key, error: errorText(error) });
  }
  try {
    const moved = await deps.findings.setStatus(scan.id, key, {
      status: 'reopened',
      actor: ctx.accountId,
      reason: null,
      at: deps.clock().toISOString(),
    });
    // Someone else handled the finding while this reopen ran; the request has moved all the same.
    if (!moved) message = 'Reopened, but the finding was handled by someone else. Reload the page.';
  } catch (error) {
    deps.log.warn('finding not marked reopened', { issueKey: key, error: errorText(error) });
    message = 'Reopened, but the finding was not updated. Reload the page.';
  }
  deps.log.info('finding reopened', { issueKey: key, scanId: scan.id });
  return { issueKey: key, ok: true, message };
}

/** Bulk reopen, as the user. Each key has its own result; a failure never stops the others. */
export async function reopenFindings(
  ctx: QueueContext,
  payload: unknown,
  deps: Deps,
): Promise<{ results: ReopenResult[]; state: NightRoundState }> {
  const input = userParse(ReopenSchema, payload);
  if (!isProtected(await deps.settings.settings(), ctx.projectKey)) throw new UserError(NOT_ACTIVE);
  const scan = await ownScan(ctx, input.scanId, deps);
  const keys = [...new Set(input.issueKeys)];
  const rows = new Map((await deps.findings.list(scan.id)).map((row) => [row.issueKey, row]));
  const seen = await deps.search.visible(keys);
  const results = await mapLimit(keys, CONCURRENCY, (key) =>
    reopenOne(ctx, scan, key, rows.get(key), seen.has(key), deps),
  );
  deps.log.info('night round reopen', {
    scanId: scan.id,
    requested: keys.length,
    reopened: results.filter((result) => result.ok).length,
  });
  return { results, state: await getNightRound(ctx, deps) };
}

/** A reviewer sets a finding aside, with a reason. Only open findings can be dismissed. */
export async function dismissFinding(
  ctx: QueueContext,
  payload: unknown,
  deps: Deps,
): Promise<NightRoundState> {
  const settings = await deps.settings.settings();
  if (!isReviewer(settings, ctx.accountId)) {
    throw new UserError('Only complaint reviewers can dismiss a finding.');
  }
  const input = userParse(DismissSchema, payload);
  if (!isProtected(settings, ctx.projectKey)) throw new UserError(NOT_ACTIVE);
  const scan = await ownScan(ctx, input.scanId, deps);
  const row = (await deps.findings.list(scan.id)).find((r) => r.issueKey === input.issueKey);
  if (!row) throw new UserError('This request is not in the night round.');
  if (row.status !== 'open') {
    throw new UserError('Only open findings can be dismissed. Reload the page.');
  }
  if (!(await deps.search.visible([input.issueKey])).has(input.issueKey)) {
    throw new UserError(NOT_VISIBLE);
  }
  const dismissed = await deps.findings.setStatus(scan.id, input.issueKey, {
    status: 'dismissed',
    actor: ctx.accountId,
    reason: input.reason,
    at: deps.clock().toISOString(),
  });
  if (!dismissed) throw new UserError('Only open findings can be dismissed. Reload the page.');
  deps.log.info('finding dismissed', { issueKey: input.issueKey, scanId: scan.id });
  return getNightRound(ctx, deps);
}

/** The findings the caller may see, as CSV. */
export async function exportFindings(
  ctx: QueueContext,
  payload: unknown,
  deps: Deps,
): Promise<{ filename: string; csv: string }> {
  const input = userParse(ExportSchema, payload);
  if (!isProtected(await deps.settings.settings(), ctx.projectKey)) throw new UserError(NOT_ACTIVE);
  const scan = await ownScan(ctx, input.scanId, deps);
  const { views } = await visibleFindings(scan, deps);
  deps.log.info('night round exported', { scanId: scan.id, rows: views.length });
  return {
    filename: `nightround-${scan.projectKey}-${scan.seq}.csv`,
    csv: findingsCsv(scan, views),
  };
}

/** The Lots tab: complaints per lot over the last 30 days in this project, with open findings. */
export async function getLots(ctx: QueueContext, deps: Deps): Promise<LotSummary[]> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, ctx.projectKey)) return [];
  const since = utcDay(new Date(deps.clock().getTime() - LOT_WINDOW_DAYS * DAY_MS));
  const [all, scan] = await Promise.all([
    deps.lotIndex.complaintsSince(since),
    deps.scans.latest(ctx.projectKey),
  ]);
  const rows = all.filter((row) => projectKeyOf(row.issueKey) === ctx.projectKey);
  if (rows.length === 0) return [];
  // Only open findings on requests the caller can view count towards a lot.
  const open = scan ? (await deps.findings.list(scan.id)).filter((f) => f.status === 'open') : [];
  const seen = open.length > 0 ? await deps.search.visible(open.map((f) => f.issueKey)) : null;
  const findings = open.filter((f) => seen?.has(f.issueKey));
  const devices = await deps.devices.lookup({
    lots: [...new Set(rows.map((row) => row.lot))],
    udiDis: [...new Set(rows.flatMap((row) => (row.udiDi ? [row.udiDi] : [])))],
  });
  return summarizeLots({ rows, findings, threshold: settings.lotThreshold, devices });
}
