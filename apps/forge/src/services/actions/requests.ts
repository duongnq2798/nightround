import type { DeterminationRecord } from '@nightround/contract';
import { fullText, issueSegments, yearOf } from '../../domain/content';
import { daysSince } from '../../domain/determination';
import { contractIdentifiers } from '../../domain/identifiers';
import {
  candidatePolicy,
  closedJql,
  MAX_SCAN_ISSUES,
  orderFindings,
  SCAN_BATCH,
} from '../../domain/night-round';
import { REGIME_LABEL } from '../../domain/reporting';
import { trustedTriage } from '../../domain/triage-property';
import type { Deps } from '../../ports';
import { userParse } from '../errors';
import { cannotView } from './determinations';
import {
  ACTION_NOTE,
  capped,
  FindUnevaluatedInput,
  IssueKeyOnly,
  MAX_RATIONALE_CHARS,
  namesAsUser,
  projectForCaller,
  today,
} from './input';
import { reportingAnswer, withClocksNote } from './reporting';
import type { ComplaintFileAnswer, FindUnevaluatedAnswer, UnevaluatedItem } from './types';

export { MAX_RATIONALE_CHARS } from './input';
/** Other complaints on the same lots that a file lists. */
export const MAX_SAME_LOT = 20;
/** R1: each growing list gets its share of the 60,000 characters; the rest of the file needs about 20,000. */
const ROUNDS_CHARS = 20_000;
const REVISIONS_CHARS = 8_000;
const TIMELINE_CHARS = 8_000;

/** latestForKeys takes one IN list; the scan reads it 50 keys at a time, and so does this. */
async function latestInBatches(keys: string[], deps: Deps) {
  const latest = new Map<string, DeterminationRecord>();
  for (let at = 0; at < keys.length; at += SCAN_BATCH) {
    const part = await deps.determinations.latestForKeys(keys.slice(at, at + SCAN_BATCH));
    for (const [key, value] of part) latest.set(key, value);
  }
  return latest;
}

/**
 * R4, spec §8: closed requests in the window that no one evaluated, as the user. A request counts
 * as evaluated exactly as the scan counts it (candidatePolicy). Each carries the latest round's
 * finding; requests with a finding come first, in the page's order.
 */
export async function findUnevaluated(
  payload: unknown,
  deps: Deps,
): Promise<FindUnevaluatedAnswer> {
  const input = userParse(FindUnevaluatedInput, payload ?? {});
  const settings = await deps.settings.settings();
  const projectKey = await projectForCaller(input.projectKey, settings, deps);
  const days = input.days ?? settings.scanWindowDays;
  const found = await deps.search.closedAsUser(closedJql(projectKey, days), MAX_SCAN_ISSUES + 1);
  const listed = found.slice(0, MAX_SCAN_ISSUES);
  const latest = await latestInBatches(
    listed.map((r) => r.key),
    deps,
  );
  const open = listed.filter((r) => candidatePolicy(latest.get(r.key)) !== 'evaluated');
  const scan = await deps.scans.latest(projectKey);
  const rows = scan ? orderFindings(await deps.findings.list(scan.id)) : [];
  const rank = new Map(rows.map((row, index) => [row.issueKey, { row, index }]));
  const items: UnevaluatedItem[] = open
    .map((request, order) => ({ request, order, hit: rank.get(request.key) }))
    .sort(
      (a, b) =>
        (a.hit?.index ?? Number.MAX_SAFE_INTEGER) - (b.hit?.index ?? Number.MAX_SAFE_INTEGER) ||
        a.order - b.order,
    )
    .map(({ request, hit }) => ({
      issueKey: request.key,
      summary: request.summary,
      resolved: request.resolved,
      status: request.status,
      finding:
        hit && scan
          ? {
              round: scan.seq,
              verdict: hit.row.verdict,
              harmSignal: hit.row.harmSignal,
              held: hit.row.held,
              quote: hit.row.evidence[0]?.quote ?? null,
              status: hit.row.status,
            }
          : null,
    }));
  return {
    projectKey,
    days,
    searched: listed.length,
    capped: found.length > MAX_SCAN_ISSUES,
    evaluated: listed.length - open.length,
    latestRound: scan?.seq ?? null,
    ...capped(items),
    note: ACTION_NOTE,
  };
}

/**
 * Final review I1: Jira gives `created` and `resolutiondate` in the caller's offset
 * (`2026-11-30T09:15:00.000+0700`) and Nightround records its times in UTC, so the timeline turns
 * each into a UTC instant before it sorts them as text. A time that does not parse stays as it is.
 */
export function utcInstant(at: string): string {
  const ms = Date.parse(at.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(ms) ? at : new Date(ms).toISOString();
}

/**
 * R5: one request laid out for an audit, read as the user. It returns quotes and summaries only,
 * never the description or a comment (Review Focus 3).
 */
export async function complaintFile(payload: unknown, deps: Deps): Promise<ComplaintFileAnswer> {
  const { issueKey } = userParse(IssueKeyOnly, payload ?? {});
  if (!(await deps.search.visible([issueKey])).has(issueKey)) throw cannotView(issueKey);
  const issue = await deps.issues.read(issueKey, 'user');
  if (!issue) throw cannotView(issueKey);
  const [history, mark, rounds, decisions, settings] = await Promise.all([
    deps.determinations.historyFor(issueKey),
    deps.marks.triageHash(issueKey),
    deps.findings.forIssue(issueKey),
    deps.reportability.forIssue(issueKey),
    deps.settings.settings(),
  ]);
  const triage = trustedTriage(issue.properties.triage, mark);
  const parsed = triage
    ? { udis: triage.udis, lots: triage.lots }
    : contractIdentifiers(
        fullText(issueSegments(issue)),
        yearOf(issue.created, deps.clock().getUTCFullYear()),
      );
  const lots = [
    ...new Set([...parsed.lots, ...parsed.udis.flatMap((u) => (u.lot ? [u.lot] : []))]),
  ];
  const devices = await deps.devices.lookup({
    lots,
    udiDis: [...new Set(parsed.udis.map((u) => u.di))],
  });

  // Other complaints on these lots, all time, only on requests the caller can view.
  const neighbours =
    lots.length > 0
      ? (await deps.lotIndex.complaintsSince('1970-01-01', lots)).filter(
          (row) => row.issueKey !== issueKey,
        )
      : [];
  const seen =
    neighbours.length > 0
      ? await deps.search.visible([...new Set(neighbours.map((row) => row.issueKey))])
      : new Map();
  const sameLot = neighbours
    .filter((row) => seen.has(row.issueKey))
    .sort(
      (a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.issueKey.localeCompare(b.issueKey),
    )
    .map((row) => ({
      issueKey: row.issueKey,
      summary: seen.get(row.issueKey)?.summary ?? '',
      lot: row.lot,
      receivedAt: row.receivedAt,
    }));

  const names = await namesAsUser(
    [
      ...history.map((r) => r.decidedBy),
      ...rounds.map((r) => r.row.actor),
      ...decisions.map((d) => d.decidedBy),
    ],
    deps,
  );
  const nameOf = (account: string | null) => (account ? (names.get(account) ?? null) : null);
  const current = history.at(-1) ?? null;
  const reporting = await reportingAnswer(
    current,
    decisions,
    settings.reportingRegimes,
    today(deps),
    deps,
    names,
  );
  const closedAt = rounds.find((r) => r.row.resolvedAt)?.row.resolvedAt ?? null;
  const timeline = [
    { at: issue.created, event: 'Request created' },
    ...history.map((r) => ({ at: r.decidedAt, event: `Recorded ${r.outcome} (${r.path} path)` })),
    ...decisions.map((d) => ({
      at: d.decidedAt,
      event: `Recorded ${REGIME_LABEL[d.regime]} reportability: ${d.outcome}`,
    })),
    ...(closedAt ? [{ at: closedAt, event: 'Closed' }] : []),
    ...rounds
      .filter((r) => r.row.status !== 'open')
      .map((r) => ({
        at: r.row.updatedAt,
        event: `Night round #${r.seq} finding ${r.row.status}`,
      })),
  ]
    .map((item) => ({ ...item, at: utcInstant(item.at) }))
    .sort((a, b) => a.at.localeCompare(b.at));
  // The lists that grow with time keep their newest items, each within its share of the 60,000
  // characters (R1); `*More` says how many older ones were left out.
  const newestLast = <T>(items: T[], maxChars: number) => {
    const page = capped([...items].reverse(), maxChars);
    return { items: page.items.reverse(), more: page.more };
  };
  const revisions = newestLast(
    history.map((r) => ({
      outcome: r.outcome,
      path: r.path,
      decidedBy: nameOf(r.decidedBy),
      decidedAt: r.decidedAt,
      dayZero: r.dayZero,
    })),
    REVISIONS_CHARS,
  );
  const timelinePage = newestLast(timeline, TIMELINE_CHARS);
  const nightRounds = capped(
    rounds.map(({ row, seq }) => ({
      round: seq,
      verdict: row.verdict,
      harmSignal: row.harmSignal,
      held: row.held,
      quote: row.evidence[0]?.quote ?? null,
      status: row.status,
      handledByName: nameOf(row.actor),
      reason: row.reason,
      carriedFrom: row.carriedFrom,
    })),
    ROUNDS_CHARS,
  );

  return {
    issueKey,
    summary: issue.summary,
    status: issue.status.name,
    created: issue.created,
    determination: current && {
      outcome: current.outcome,
      path: current.path,
      decidedBy: nameOf(current.decidedBy),
      decidedAt: current.decidedAt,
      allegationQuote: current.allegationQuote,
      categories: current.categories,
      ae: current.ae,
      dayZero: current.dayZero,
      dayZeroSource: current.dayZeroSource,
      daysSinceDayZero: daysSince(current.dayZero, today(deps)),
      reportabilityNeeded: current.reportabilityFlag,
      rationale:
        current.rationale === null ? null : current.rationale.slice(0, MAX_RATIONALE_CHARS),
    },
    ...reporting,
    revisions: revisions.items,
    revisionsMore: revisions.more,
    triage: triage && {
      verdict: triage.verdict,
      score: triage.score,
      harmSignal: triage.harmSignal,
      categories: triage.categories,
      mode: triage.mode,
      quotes: triage.evidence,
      at: triage.at,
    },
    devices: {
      source: triage ? 'triage' : 'text',
      udis: parsed.udis.map((u) => ({
        issuer: u.issuer,
        di: u.di,
        lot: u.lot ?? null,
        valid: u.valid,
      })),
      lots: lots.map((lot) => {
        const known = devices.lots.find((entry) => entry.lot === lot);
        return {
          lot,
          udiDi: known?.udiDi ?? null,
          productName: known?.productName ?? null,
          expiry: known?.expiry ?? null,
        };
      }),
    },
    sameLot: sameLot.slice(0, MAX_SAME_LOT),
    sameLotMore: Math.max(0, sameLot.length - MAX_SAME_LOT),
    nightRounds: nightRounds.items,
    nightRoundsMore: nightRounds.more,
    timeline: timelinePage.items,
    timelineMore: timelinePage.more,
    note: withClocksNote(ACTION_NOTE, reporting.clocks),
  };
}
