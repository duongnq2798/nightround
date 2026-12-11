import type { HealthState } from '../api-types';
import { utcDay } from '../domain/budget';
import { errorKind, type TriageSource, triageMetrics } from '../domain/health';
import { MAX_SCANS_PER_DAY } from '../domain/night-round';
import { daysSince, type ErasureState, type LastReport } from '../domain/personal-data';
import type { Deps } from '../ports';
import { requireAdmin } from './admin';
import { RateLimitError, UserError } from './errors';

/** P3: an error row older than this is deleted on the next write. */
export const ERROR_DAYS = 30;

/** P4: a Health write is best effort. It is logged on failure and never thrown. */
export async function noteTriage(
  deps: Pick<Deps, 'health' | 'clock' | 'log'>,
  source: TriageSource,
  result: {
    mode: 'hybrid' | 'rules-only';
    fallbackReason: string | null;
    cached: boolean;
    budget?: 'cap' | 'kill-switch' | null;
  },
): Promise<void> {
  await noteTriageCounts(
    deps,
    Object.fromEntries(triageMetrics(source, result).map((metric) => [metric, 1])),
  );
}

/** The same, for increments summed over a batch (the Night round writes once per batch). */
export async function noteTriageCounts(
  deps: Pick<Deps, 'health' | 'clock' | 'log'>,
  increments: Record<string, number>,
): Promise<void> {
  try {
    await deps.health.count(utcDay(deps.clock()), increments);
  } catch (error) {
    deps.log.warn('health not recorded', { what: 'triage', kind: errorKind(error) });
  }
}

/** Records the source and the kind of an unexpected error, never its message. */
export async function noteError(
  deps: Pick<Deps, 'health' | 'clock' | 'log' | 'ids'>,
  source: string,
  error: unknown,
): Promise<void> {
  // A refusal or a Jira 429 is not an error of the app.
  if (error instanceof UserError || error instanceof RateLimitError) return;
  await noteKind(deps, source, errorKind(error));
}

/** Records a kind the caller names (a notice, not a thrown error) in the Latest errors list. */
export async function noteKind(
  deps: Pick<Deps, 'health' | 'clock' | 'log' | 'ids'>,
  source: string,
  kind: string,
): Promise<void> {
  try {
    const now = deps.clock();
    await deps.health.recordError({
      id: deps.ids(),
      at: now.toISOString(),
      source,
      kind: kind.slice(0, 64),
    });
    await deps.health.pruneErrors(new Date(now.getTime() - ERROR_DAYS * 86_400_000).toISOString());
  } catch (failure) {
    deps.log.warn('health not recorded', { what: 'error', kind: errorKind(failure) });
  }
}

const HEALTH_DAYS = 7;
const DAY_MS = 86_400_000;
const FALLBACK_RE = /^triage\.(live|night-round)\.fallback\.(.+)$/;

/** The admin Health tab: the last 7 UTC days, the newest scans and errors. Counts and kinds only. */
export async function getHealth(deps: Deps): Promise<HealthState> {
  await requireAdmin(deps);
  const now = deps.clock();
  const today = utcDay(now);
  const from = utcDay(new Date(now.getTime() - (HEALTH_DAYS - 1) * DAY_MS));
  const [usage, counts, scans, errors, llmCalls, rounds, settings, lastReport, erasure] =
    await Promise.all([
      deps.usage.daysSince(from),
      deps.health.countsSince(from),
      deps.scans.recent(10),
      deps.health.recentErrors(20),
      deps.usage.callsOn(today),
      deps.usage.scansOn(today),
      deps.settings.settings(),
      deps.personalData.lastReport(),
      deps.personalData.erasure(),
    ]);
  const usageByDay = new Map(usage.map((u) => [u.day, u]));
  const metric = (day: string, name: string) =>
    counts.find((c) => c.day === day && c.metric === name)?.n ?? 0;
  const days = Array.from({ length: HEALTH_DAYS }, (_, i) => {
    const day = utcDay(new Date(now.getTime() - (HEALTH_DAYS - 1 - i) * DAY_MS));
    const used = usageByDay.get(day);
    return {
      day,
      llmCalls: used?.llmCalls ?? 0,
      inputTokens: used?.inputTokens ?? 0,
      outputTokens: used?.outputTokens ?? 0,
      triage: metric(day, 'triage.live') + metric(day, 'triage.night-round'),
      rulesOnly:
        metric(day, 'triage.live.mode.rules-only') +
        metric(day, 'triage.night-round.mode.rules-only'),
    };
  });
  const byReason = new Map<string, { live: number; nightRound: number }>();
  for (const { metric: name, n } of counts) {
    const match = FALLBACK_RE.exec(name);
    if (!match || match[2] === 'none') continue;
    const entry = byReason.get(match[2] as string) ?? { live: 0, nightRound: 0 };
    if (match[1] === 'live') entry.live += n;
    else entry.nightRound += n;
    byReason.set(match[2] as string, entry);
  }
  const fallbacks = [...byReason]
    .map(([reason, v]) => ({ reason, ...v }))
    .sort(
      (a, b) => b.live + b.nightRound - (a.live + a.nightRound) || a.reason.localeCompare(b.reason),
    );
  return {
    today: {
      day: today,
      llmCalls,
      llmCap: settings.dailyLlmCap,
      rounds,
      roundCap: MAX_SCANS_PER_DAY,
    },
    days,
    fallbacks,
    scans: scans.map((s) => ({
      seq: s.seq,
      projectKey: s.projectKey,
      status: s.status,
      startedAt: s.startedAt,
      seconds: s.finishedAt
        ? Math.round((Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 100) / 10
        : null,
      reviewed: s.reviewed,
      skipped: s.skipped,
      // Candidates include the held harm mentions; possible complaints are the rest (R19).
      possible: Math.max(0, s.candidates - s.held),
      held: s.held,
      llmCalls: s.llmCalls,
    })),
    errors,
    personalData: personalDataHealth(
      lastReport.value,
      erasure.value,
      settings.reviewers.length,
      now,
    ),
  };
}

/** The personal data run as counts and times, never an account ID or an issue key. */
export function personalDataHealth(
  last: LastReport | null,
  erasure: ErasureState,
  reviewers: number,
  now: Date,
): HealthState['personalData'] {
  const firstSeen = erasure.accounts.map((a) => a.firstSeen).sort();
  return {
    reportedAt: last?.reportedAt ?? null,
    lastAttempt: last?.attemptedAt ? { at: last.attemptedAt, ...last.result } : null,
    waitingAccounts: erasure.accounts.length,
    oldestWaitingDays: firstSeen[0] === undefined ? null : daysSince(firstSeen[0], now),
    waitingRequests: erasure.accounts.reduce((n, a) => n + a.blockedCount, 0),
    unreachableProperties: erasure.unreachableProperties,
    reviewersEmptied: erasure.reviewersEmptiedAt !== null && reviewers === 0,
  };
}
