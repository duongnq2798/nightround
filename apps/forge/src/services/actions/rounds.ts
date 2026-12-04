import type { FindingView, ScanView } from '../../api-types';
import { LOT_WINDOW_DAYS, summarizeLots } from '../../domain/lots';
import { isProtected, projectKeyOf } from '../../domain/settings';
import type { Deps, FindingRow, ScanRow } from '../../ports';
import { UserError, userParse } from '../errors';
import { scanView, visibleFindings } from '../night-round-view';
import {
  ACTION_NOTE,
  capped,
  daysAgo,
  LotSummaryInput,
  projectForCaller,
  ResultsInput,
} from './input';
import type {
  LotItem,
  LotSummaryAnswer,
  NightRoundResultsAnswer,
  RoundFinding,
  RoundSummary,
} from './types';

export const NO_ROUND = 'That night round was not found. Leave scanId out for the latest round.';
const REQUESTS_PER_LOT = 20;

/** The rule the Lots tab and the panel apply; one definition (R6). */
export const capaRule = (threshold: number) =>
  `“Consider CAPA” appears when a lot has ${threshold} or more ${threshold === 1 ? 'complaint' : 'complaints'} in ${LOT_WINDOW_DAYS} days. It prompts a person to look; it is not a CAPA decision.`;

const roundOf = (view: ScanView): RoundSummary => ({
  scanId: view.id,
  round: view.seq,
  status: view.status,
  windowDays: view.windowDays,
  startedAt: view.startedAt,
  finishedAt: view.finishedAt,
  total: view.total,
  capped: view.capped,
  reviewed: view.reviewed,
  skipped: view.skipped,
  evaluated: view.evaluated,
  candidates: view.candidates,
  held: view.held,
});

/** The page's view without account IDs. */
const compact = (view: FindingView): RoundFinding => ({
  issueKey: view.issueKey,
  summary: view.summary,
  resolvedAt: view.resolvedAt,
  closedByName: view.closedByName,
  verdict: view.verdict,
  score: view.score,
  harmSignal: view.harmSignal,
  held: view.held,
  quote: view.quote,
  quoteSource: view.quoteSource,
  categories: view.categories,
  lots: view.lots,
  mode: view.mode,
  status: view.status,
  handledByName: view.status === 'open' ? null : view.actorName,
  handledAt: view.status === 'open' ? null : view.updatedAt,
  reason: view.reason,
  carriedFrom: view.carriedFrom,
});

/**
 * R4a: a round's counts go only to someone who can browse the project: a search as the user finds
 * at least one request there.
 */
async function requireBrowse(projectKey: string, deps: Deps): Promise<void> {
  const found = await deps.search.closedAsUser(`project = "${projectKey}"`, 1);
  if (found.length === 0) {
    throw new UserError(`You cannot view project ${projectKey}, or Nightround has no round there.`);
  }
}

/** R4: one round's findings that the caller can view; the latest round by default. */
export async function nightRoundResults(
  payload: unknown,
  deps: Deps,
): Promise<NightRoundResultsAnswer> {
  const input = userParse(ResultsInput, payload ?? {});
  const settings = await deps.settings.settings();
  let scan: ScanRow | null;
  if (input.scanId) {
    scan = await deps.scans.get(input.scanId);
    const shown =
      scan !== null &&
      isProtected(settings, scan.projectKey) &&
      (!input.projectKey || input.projectKey === scan.projectKey);
    if (!shown) throw new UserError(NO_ROUND);
    await requireBrowse((scan as ScanRow).projectKey, deps);
  } else {
    const projectKey = await projectForCaller(input.projectKey, settings, deps);
    await requireBrowse(projectKey, deps);
    scan = await deps.scans.latest(projectKey);
    if (!scan) {
      return {
        projectKey,
        round: null,
        findings: [],
        more: 0,
        notVisible: 0,
        note: `No night round has run in ${projectKey} yet. ${ACTION_NOTE}`,
      };
    }
  }
  const { views, notVisible } = await visibleFindings(scan as ScanRow, deps, 'user');
  const page = capped(views.map(compact));
  return {
    projectKey: (scan as ScanRow).projectKey,
    round: roundOf(scanView(scan as ScanRow, deps.clock())),
    findings: page.items,
    more: page.more,
    notVisible,
    note: ACTION_NOTE,
  };
}

/**
 * R6: complaints per lot in the asked window, over protected projects, on requests the caller can
 * view. "Consider CAPA" keeps its one definition: the 30-day count against the threshold.
 */
export async function lotSummary(payload: unknown, deps: Deps): Promise<LotSummaryAnswer> {
  const input = userParse(LotSummaryInput, payload ?? {});
  const settings = await deps.settings.settings();
  const days = input.days ?? LOT_WINDOW_DAYS;
  const since = daysAgo(deps, days);
  const since30 = daysAgo(deps, LOT_WINDOW_DAYS);
  const all = await deps.lotIndex.complaintsSince(
    // Both are YYYY-MM-DD strings, which sort in date order (Math.min would give NaN).
    [since, since30].sort()[0] as string,
    input.lot ? [input.lot] : undefined,
  );
  const inProjects = all.filter((row) => isProtected(settings, projectKeyOf(row.issueKey)));
  const seen =
    inProjects.length > 0
      ? await deps.search.visible([...new Set(inProjects.map((row) => row.issueKey))])
      : new Map();
  const rows = inProjects.filter((row) => seen.has(row.issueKey));

  const open: FindingRow[] = [];
  for (const projectKey of settings.protectedProjects) {
    const scan = await deps.scans.latest(projectKey);
    if (scan) open.push(...(await deps.findings.list(scan.id)).filter((f) => f.status === 'open'));
  }
  const openSeen =
    open.length > 0 ? await deps.search.visible(open.map((f) => f.issueKey)) : new Map();
  const findings = open.filter((f) => openSeen.has(f.issueKey));

  const inWindow = rows.filter((row) => row.receivedAt >= since);
  const last30 = rows.filter((row) => row.receivedAt >= since30);
  const devices = await deps.devices.lookup({
    lots: [...new Set(inWindow.map((row) => row.lot))],
    udiDis: [...new Set(inWindow.flatMap((row) => (row.udiDi ? [row.udiDi] : [])))],
  });
  const flags = summarizeLots({
    rows: last30,
    findings: [],
    threshold: settings.lotThreshold,
    devices,
  });
  const items: LotItem[] = summarizeLots({
    rows: inWindow,
    findings,
    threshold: settings.lotThreshold,
    devices,
  })
    .map((lot) => {
      const flag = flags.find((f) => f.lot === lot.lot);
      return {
        lot: lot.lot,
        udiDi: lot.udiDi,
        productName: lot.productName,
        complaints: lot.complaints,
        complaintsLast30Days: flag?.complaints ?? 0,
        considerCapa: flag?.considerCapa ?? false,
        openFindings: lot.openFindings,
        lastReceived: lot.lastReceived,
        requests: [
          ...new Set(
            inWindow
              .filter((row) => row.lot === lot.lot)
              .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
              .map((row) => row.issueKey),
          ),
        ].slice(0, REQUESTS_PER_LOT),
      };
    })
    .sort(
      (a, b) =>
        Number(b.considerCapa) - Number(a.considerCapa) ||
        b.complaints - a.complaints ||
        a.lot.localeCompare(b.lot),
    );
  const page = capped(items);
  return {
    days,
    lot: input.lot ?? null,
    capaRule: capaRule(settings.lotThreshold),
    lots: page.items,
    more: page.more,
    note: ACTION_NOTE,
  };
}
