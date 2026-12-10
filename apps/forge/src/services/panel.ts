import {
  DeterminationInputSchema,
  type DeterminationRecord,
  type TriageProperty,
} from '@nightround/contract';
import { determinationHash } from '@nightround/contract/hash';
import type { TextSegment } from '@nightround/screening';
import { z } from 'zod';
import type { DeterminationForm, PanelState } from '../api-types';
import { llmEnabled, utcDay } from '../domain/budget';
import { contentHash, type IssueSnapshot, issueSegments } from '../domain/content';
import { suggestDayZero } from '../domain/day-zero';
import {
  authorizationError,
  buildRecord,
  fastPathEligible,
  fastPathInput,
  isTriageCurrent,
  toProperty,
  toView,
} from '../domain/determination';
import { LOT_WINDOW_DAYS, lotIndexRows, summarizeLots } from '../domain/lots';
import { reportingToday } from '../domain/reporting';
import {
  gateActiveFor,
  isProtected,
  isReviewer,
  projectKeyOf,
  type Settings,
} from '../domain/settings';
import { trustedTriage } from '../domain/triage-property';
import type { Deps } from '../ports';
import { UserError, userParse } from './errors';
import { queueTriage, verifyDetermination } from './events';
import { isTrustedSeed } from './marks';
import { recordReportability, reportingState } from './reporting';

/** Review Focus 2: at most one queued re-triage per issue in this window, however often the panel loads. */
export const PENDING_WINDOW_MS = 120_000;

export interface PanelContext {
  issueKey: string;
  accountId: string;
  /** The panel's local calendar date; the clocks use it within a day of UTC (fix round 1, I3). */
  localToday?: unknown;
}

const FastPayloadSchema = z.object({
  path: z.literal('fast'),
  rationale: z.string().max(2000).optional(),
});

/** Ruling R7: read as the app, the view the consumer hashed. */
async function readIssue(ctx: PanelContext, deps: Deps): Promise<IssueSnapshot> {
  const issue = await deps.issues.read(ctx.issueKey, 'app');
  if (!issue) throw new UserError('Nightround cannot read this request.');
  return issue;
}

/**
 * The pending marker, the mark of the triage Nightround wrote and the latest record of a request,
 * with the name of the person who decided it. `triageMark` is also exposed on its own, so the lot
 * read need not wait for the name.
 */
function readRecords(issueKey: string, deps: Deps) {
  const triageMark = deps.marks.triageHash(issueKey);
  const all = Promise.all([
    deps.pending.get(issueKey),
    triageMark,
    deps.determinations.latestFor(issueKey),
    deps.reportability.forIssue(issueKey),
  ]).then(async ([marker, mark, latest, decisions]) => ({
    marker,
    triageMark: mark,
    latest,
    decisions,
    decidedByName: latest ? await deps.issues.displayName(latest.decidedBy) : null,
  }));
  return { triageMark, all };
}

const DAY_MS = 86_400_000;

/**
 * The lots a trusted triage names, with their complaint counts of the last 30 days in the request's
 * project (the filter the Lots tab uses). A failed read gives no lots and never fails the panel.
 */
async function readLots(
  triage: TriageProperty | null,
  issue: { key: string; projectKey: string },
  settings: Settings,
  now: Date,
  deps: Deps,
): Promise<PanelState['lots']> {
  const named = [
    ...new Set([...(triage?.lots ?? []), ...(triage?.udis ?? []).flatMap((u) => u.lot ?? [])]),
  ];
  if (named.length === 0) return [];
  try {
    const since = utcDay(new Date(now.getTime() - LOT_WINDOW_DAYS * DAY_MS));
    const all = await deps.lotIndex.complaintsSince(since, named);
    const rows = all.filter((row) => projectKeyOf(row.issueKey) === issue.projectKey);
    const summaries = summarizeLots({
      rows,
      findings: [],
      threshold: settings.lotThreshold,
      devices: { products: [], lots: [] },
    });
    return named.map((lot) => {
      const found = summaries.find((s) => s.lot === lot);
      return {
        lot,
        complaints: found?.complaints ?? 0,
        considerCapa: found?.considerCapa ?? false,
      };
    });
  } catch (error) {
    deps.log.warn('lot index not read', {
      issueKey: issue.key,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 300),
    });
    return [];
  }
}

function formDefaults(
  issue: IssueSnapshot,
  segments: TextSegment[],
  triage: TriageProperty | null,
  latest: DeterminationRecord | null,
): DeterminationForm {
  const suggestedDayZero = suggestDayZero(segments, issue.created);
  if (latest) {
    return {
      allegationQuote: latest.allegationQuote ?? '',
      categories: latest.categories,
      ae: latest.ae,
      dayZero: latest.dayZero,
      dayZeroSource: latest.dayZeroSource,
      rationale: latest.rationale ?? '',
      suggestedDayZero,
    };
  }
  return {
    allegationQuote: triage?.evidence[0]?.quote ?? '',
    categories: triage?.categories ?? [],
    ae: triage?.ae ?? { death: 'UNKNOWN', seriousInjury: 'UNKNOWN', malfunction: 'UNKNOWN' },
    dayZero: issue.created.slice(0, 10),
    dayZeroSource: 'Ticket created',
    rationale: '',
    suggestedDayZero,
  };
}

export async function getPanelState(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const now = deps.clock();
  const today = utcDay(now);
  // The panel waits on this call before it shows anything (Task 12 Step 2b), so every read starts
  // beside the issue read; the records are read by the panel's key, and read again only if the
  // request has moved since the page loaded and the issue answers with another key.
  const issueRead = readIssue(ctx, deps);
  const settingsRead = deps.settings.settings();
  const records = readRecords(ctx.issueKey, deps);
  const recordsRead = records.all;
  // The lot line needs the trusted triage, so its read starts the moment the issue, the settings
  // and the triage mark are in, without waiting for the decider's name.
  const lotsRead = Promise.all([issueRead, settingsRead, records.triageMark]).then(
    async ([found, config, mark]) =>
      found.key === ctx.issueKey
        ? readLots(trustedTriage(found.properties.triage, mark), found, config, now, deps)
        : null,
  );
  const [issue, settings, gates, usedToday, early, earlyLots] = await Promise.all([
    issueRead,
    settingsRead,
    deps.settings.gates(),
    deps.usage.callsOn(today),
    recordsRead,
    lotsRead,
  ]);
  const { marker, triageMark, latest, decisions, decidedByName } =
    issue.key === ctx.issueKey ? early : await readRecords(issue.key, deps).all;
  const protectedProject = isProtected(settings, issue.projectKey);
  const segments = issueSegments(issue);
  // Final review I2: a triage property Nightround did not write is not shown and is triaged again.
  const triage = trustedTriage(issue.properties.triage, triageMark);
  const triageCurrent = isTriageCurrent(triage, contentHash(segments));
  const lots = earlyLots ?? (await readLots(triage, issue, settings, now, deps));

  let pending = marker !== null && now.getTime() - marker.at < PENDING_WINDOW_MS;
  if (protectedProject && !triageCurrent && !pending && !(await isTrustedSeed(issue, deps))) {
    // Spec §5.1 step 4: a stale triage queues a re-triage; the fast path stays hidden meanwhile.
    pending = await queueTriage(issue.key, 'stale', deps);
  }

  const mirror = await verifyDetermination(
    issue.key,
    issue.properties.determination,
    deps.determinations,
    latest,
  );
  const presence = {
    hasRecord: latest !== null,
    hasProperty: issue.properties.determination != null,
  };
  return {
    issueKey: issue.key,
    protectedProject,
    status: issue.status,
    triage,
    triageCurrent,
    pending,
    determination: latest ? toView(latest, decidedByName) : null,
    mirror,
    fastPath: fastPathEligible({ triage, current: triageCurrent, ...presence }),
    canReview: isReviewer(settings, ctx.accountId),
    form: formDefaults(issue, segments, triage, latest),
    gateActive: gateActiveFor(gates, issue.projectKey, issue.issueTypeId),
    llm: {
      enabled: llmEnabled(deps.llm.flag()),
      usedToday,
      cap: settings.dailyLlmCap,
    },
    lots,
    today,
    reporting: await reportingState(
      latest,
      decisions,
      settings.reportingRegimes,
      reportingToday(today, ctx.localToday),
      deps,
    ),
  };
}

/** The "Re-run triage" button: bypasses the cache (spec §5.1 step 2). */
export async function requestRetriage(ctx: PanelContext, deps: Deps): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  if (!isProtected(await deps.settings.settings(), issue.projectKey)) {
    throw new UserError('Nightround is not active for this project.');
  }
  const marker = await deps.pending.get(issue.key);
  if (marker && deps.clock().getTime() - marker.at < PENDING_WINDOW_MS) {
    throw new UserError('A triage is already running for this request.');
  }
  await queueTriage(issue.key, 'rerun', deps, ctx.accountId);
  return getPanelState(ctx, deps);
}

/**
 * Spec 2026-12-11: the Record reportability form. A designated reviewer appends one decision for a
 * regime; the panel answers with its new state, the clocks of that regime closed.
 */
export async function submitReportability(
  ctx: PanelContext,
  payload: unknown,
  deps: Deps,
): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  const settings = await deps.settings.settings();
  if (!isProtected(settings, issue.projectKey)) {
    throw new UserError('Nightround is not active for this project.');
  }
  await recordReportability(
    { issueKey: issue.key, accountId: ctx.accountId, localToday: ctx.localToday },
    payload,
    settings,
    deps,
  );
  return getPanelState(ctx, deps);
}

/**
 * Records a determination: the SQL record first (the source of truth), then the property as the
 * user (spec §3.2). The server decides the fast path again; the UI's view is not trusted.
 */
export async function submitDetermination(
  ctx: PanelContext,
  payload: unknown,
  deps: Deps,
): Promise<PanelState> {
  const issue = await readIssue(ctx, deps);
  const settings = await deps.settings.settings();
  if (!isProtected(settings, issue.projectKey)) {
    throw new UserError('Nightround is not active for this project.');
  }
  const isFast = (payload as { path?: unknown } | null)?.path === 'fast';
  const raw = isFast
    ? fastPathInput(issue.key, issue.created, userParse(FastPayloadSchema, payload).rationale)
    : { ...(payload as object), issueKey: issue.key, path: 'reviewer' };
  const input = userParse(DeterminationInputSchema, raw);

  const [triageMark, latest] = await Promise.all([
    deps.marks.triageHash(issue.key),
    deps.determinations.latestFor(issue.key),
  ]);
  const triage = trustedTriage(issue.properties.triage, triageMark);
  const current = isTriageCurrent(triage, contentHash(issueSegments(issue)));
  const fastPath = fastPathEligible({
    triage,
    current,
    hasRecord: latest !== null,
    hasProperty: issue.properties.determination != null,
  });
  const denied = authorizationError(input, {
    isReviewer: isReviewer(settings, ctx.accountId),
    fastPath,
  });
  if (denied) throw new UserError(denied);

  const record = buildRecord(input, {
    id: deps.ids(),
    decidedBy: ctx.accountId,
    decidedAt: deps.clock().toISOString(),
    triageMode: triage?.mode ?? 'rules-only',
    supersedesId: latest?.id ?? null,
  });
  await deps.determinations.insert(record, determinationHash(record));
  try {
    // The Lots tab counts this record; a failure here must not lose the determination.
    await deps.lotIndex.replace(issue.key, lotIndexRows(record, triage));
  } catch (error) {
    deps.log.warn('lot index not written', {
      issueKey: issue.key,
      recordId: record.id,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 300),
    });
  }
  try {
    await deps.issues.setDetermination(issue.key, toProperty(record));
  } catch (error) {
    deps.log.warn('determination property not written', {
      issueKey: issue.key,
      recordId: record.id,
      error: (error instanceof Error ? error.message : String(error)).slice(0, 300),
    });
    throw new UserError(
      'The determination was saved, but Nightround could not write it to the request. You may lack permission to edit it. A reviewer who can edit the request can record it again.',
    );
  }
  deps.log.info('determination recorded', {
    issueKey: issue.key,
    outcome: record.outcome,
    path: record.path,
    triageMode: record.triageMode,
  });
  return getPanelState(ctx, deps);
}
