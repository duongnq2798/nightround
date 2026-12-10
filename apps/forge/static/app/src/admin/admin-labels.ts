import type { EvalRow } from '@nightround/screening';
import type {
  AdminState,
  BlockAttempt,
  BlockCheck,
  EvalReport,
  GateChange,
  GateState,
  ProjectGate,
  WorkflowGate,
  WorkflowGateState,
} from '../../../../src/api-types';
import { LOT_WINDOW_DAYS } from '../../../../src/domain/lots';
import type { Regime } from '../../../../src/domain/reporting';
import { type Appearance, shortTime } from '../shared/labels';

/** domain/jobs.ts EVAL_SETS, without zod at run time; the test keeps them in step. */
export const EVAL_SET_NAMES = ['dev', 'dev2', 'blind'] as const;

export const GATE_STATE_TEXT: Record<WorkflowGateState, string> = {
  gated: 'Gated',
  'partly-gated': 'Partly gated',
  'not-gated': 'Not gated',
  'not-editable': 'Cannot be edited (managed by Jira)',
  shared: 'Shared with other projects',
};

export const gateAppearance = (state: WorkflowGateState | GateState): Appearance =>
  state === 'gated' ? 'success' : state === 'partly-gated' ? 'moved' : 'removed';

export const canCheck = (workflow: WorkflowGate) =>
  workflow.state === 'gated' || workflow.state === 'partly-gated';

/** What happens on a workflow the gate does not cover, said under its row. */
export const workflowNote = (workflow: WorkflowGate) =>
  canCheck(workflow)
    ? null
    : 'Resolve is not blocked here: the safety net reopens a request resolved without a determination.';

/** domain/settings.ts SCAN_WINDOWS, without zod at run time; the test keeps the two in step. */
export const SCAN_WINDOW_OPTIONS = [30, 90, 365] as const;

/** Plan 4 R12: the Night round fields of the Settings card. */
export const SETTINGS_COPY = {
  windowLegend: 'Night round window (the default on the Night round page)',
  windowOption: (days: number) => `${days} days`,
  thresholdLabel: `Consider CAPA at (complaints on one lot in ${LOT_WINDOW_DAYS} days)`,
} as const;

/** Spec 2026-12-11: the Reporting regimes setting, both by default. */
export const REGIME_OPTIONS: readonly { id: string; label: string; regimes: readonly Regime[] }[] =
  [
    { id: 'both', label: 'FDA and EU MDR', regimes: ['FDA', 'EU_MDR'] },
    { id: 'fda', label: 'FDA only', regimes: ['FDA'] },
    { id: 'eu', label: 'EU MDR only', regimes: ['EU_MDR'] },
  ];

export const REGIMES_LEGEND =
  'Reporting regimes (the reporting clocks and reportability decisions Nightround shows)';

/** The option a saved list matches; both when it matches none. */
export function regimeOption(regimes: readonly Regime[]): string {
  const key = [...regimes].sort().join(',');
  return REGIME_OPTIONS.find((o) => [...o.regimes].sort().join(',') === key)?.id ?? 'both';
}

const THRESHOLD_PROBLEM = 'The lot threshold is a whole number from 1 to 50.';

/** services/admin.ts accepts 1 to 50; the same words, before the call. */
export function lotThresholdProblem(text: string): string | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return THRESHOLD_PROBLEM;
  const value = Number(trimmed);
  return value >= 1 && value <= 50 ? null : THRESHOLD_PROBLEM;
}

/** Why a reviewer search cannot run yet; findUsers needs two characters too. */
export const searchProblem = (query: string) =>
  query.trim().length < 2 ? 'Type at least 2 letters of a name.' : null;

/** Said to screen readers when a gate read finishes (WCAG 4.1.3). */
export function gateReadText(gate: ProjectGate): string {
  const n = gate.workflows.length;
  const count = n === 0 ? 'no workflows' : n === 1 ? '1 workflow' : `${n} workflows`;
  return `Gate status for ${gate.projectKey}: ${GATE_STATE_TEXT[gate.state]}, ${count}.`;
}

/** Said to screen readers when a reviewer search finishes, including when it finds nobody. */
export const searchResultText = (count: number) =>
  count === 0
    ? 'Nobody found. Try another name.'
    : count === 1
      ? '1 person found.'
      : `${count} people found.`;

export function parseProjectKeys(text: string): string[] {
  const keys = text
    .split(/[\s,;]+/)
    .map((key) => key.trim().toUpperCase())
    .filter((key) => key.length > 0);
  return [...new Set(keys)];
}

export const percent = (value: number | null) =>
  value === null ? 'n/a' : `${Math.round(value * 1000) / 10}%`;

export function llmLine(llm: AdminState['llm']): string {
  const state = llm.enabled ? 'LLM on' : 'LLM switched off (NIGHTROUND_LLM_ENABLED)';
  return `${state} · ${llm.model ?? 'model unknown'} · ${llm.usedToday} of ${llm.cap} calls used today (UTC)`;
}

/** Usage against the daily cap (spec §5.3): near from 80%, reached at the cap. */
export function usageLevel(
  used: number,
  cap: number,
): { level: 'ok' | 'near' | 'reached'; ratio: number; note: string | null } {
  if (cap <= 0 || used >= cap) {
    return {
      level: 'reached',
      ratio: 1,
      note: 'Daily LLM limit reached: triage runs on rules only until it resets at 00:00 UTC.',
    };
  }
  const ratio = used / cap;
  if (ratio >= 0.8) return { level: 'near', ratio, note: `${cap - used} LLM calls left today.` };
  return { level: 'ok', ratio, note: null };
}

// The near fill is the chart token: warning bold is a light yellow that sat on its own track at
// 1.44:1 in the light theme (test/ui/meter-contrast.test.ts).
const METER = {
  ok: { track: 'color.background.brand.subtlest', fill: 'color.background.brand.bold' },
  near: { track: 'color.background.warning', fill: 'color.chart.warning.bold' },
  reached: { track: 'color.background.danger', fill: 'color.background.danger.bold' },
} as const;

/** dataviz meter: the fill carries the level; the track is a lighter step of the same hue. */
export const meterTokens = (level: ReturnType<typeof usageLevel>['level']) => METER[level];

export { cssVar } from '../shared/labels';

/** Why a gate change left a workflow alone, in the words the workflow rows use. */
const SKIP_REASON: Record<WorkflowGateState, string> = {
  gated: 'already gated',
  'partly-gated': 'partly gated',
  'not-gated': 'not gated',
  'not-editable': 'managed by Jira',
  shared: 'shared with other projects',
};

export function changeSummary(change: GateChange): string {
  const parts: string[] = [];
  if (change.changed.length > 0) parts.push(`Changed: ${change.changed.join(', ')}.`);
  if (change.skipped.length > 0) {
    const left = change.skipped.map((w) => `${w.name} (${SKIP_REASON[w.state]})`);
    parts.push(`Left alone: ${left.join(', ')}.`);
  }
  if (change.errors.length > 0) parts.push(`Jira refused: ${change.errors.join(' ')}`);
  return parts.join(' ') || 'Nothing to change.';
}

export function attemptLine(attempt: BlockAttempt): string {
  const result = attempt.blockedByGate
    ? 'blocked by the gate'
    : attempt.httpStatus < 300
      ? 'went through'
      : 'refused for another reason';
  return `${attempt.from} → ${attempt.to} via "${attempt.transition}": HTTP ${attempt.httpStatus}, ${result}`;
}

/** S2: every Done transition must be refused by the gate, and a determination must let one pass. */
export function blockCheckSummary(check: BlockCheck): { ok: boolean; text: string } {
  if (check.error) return { ok: false, text: `The check stopped: ${check.error}` };
  if (check.leaked) {
    return {
      ok: false,
      text: 'A Done transition went through without a determination. The gate does not hold on this workflow.',
    };
  }
  if (check.attempts.length === 0) {
    return { ok: false, text: 'No Done transition was reachable from the test request.' };
  }
  const allBlocked = check.attempts.every((a) => a.blockedByGate);
  const passed = check.passedWithDetermination === true;
  return {
    ok: allBlocked && passed,
    text: `${check.attempts.length} Done transitions tried: ${allBlocked ? 'all were blocked by the gate' : 'some were refused for another reason'}. With a determination the request ${passed ? 'resolved' : 'did not resolve'}.`,
  };
}

export function deletionNote(check: BlockCheck): string {
  if (!check.issueKey) return 'No test request was created.';
  return check.deleted
    ? `The test request ${check.issueKey} was deleted.`
    : `Delete the test request ${check.issueKey} by hand: Nightround could not.`;
}

/** One line per false alarm that carries detail: rules view, merged verdict, rationale, quote. */
export function falseAlarmLines(rows: EvalReport['rows']): string[] {
  if (!rows) return [];
  return rows
    .filter((r) => r.label === 'not_complaint' && r.flagged && r.detail)
    .map((r) => {
      const d = r.detail;
      if (!d) return r.id;
      const parts = [
        `${r.id}: rules ${d.rulesVerdict}${d.rulesHarm ? ' (harm signal)' : ''}`,
        d.llmVerdict
          ? `merged ${d.llmVerdict}`
          : `no LLM verdict (${r.fallbackReason ?? 'rules only'})`,
      ];
      if (d.rationale) parts.push(`rationale: ${d.rationale}`);
      if (d.quote) parts.push(`quote: "${d.quote}"`);
      return parts.join('; ');
    });
}

export function missedIds(
  rows: EvalRow[] | undefined,
): { missed: string[]; falseAlarms: string[] } | null {
  if (!rows) return null;
  return {
    missed: rows.filter((r) => r.label === 'complaint' && !r.flagged).map((r) => r.id),
    falseAlarms: rows.filter((r) => r.label === 'not_complaint' && r.flagged).map((r) => r.id),
  };
}

export function reportLines(report: EvalReport): { title: string; body: string[] } {
  const m = report.metrics;
  const p95 = report.p95CallMs === null ? 'n/a' : `${(report.p95CallMs / 1000).toFixed(1)} s`;
  const fallbacks = Object.entries(report.fallbacks)
    .map(([reason, count]) => `${reason} ${count}`)
    .join(', ');
  const body = [
    `${m.total} tickets (${m.complaints} complaints): recall ${percent(m.recall)}, harm recall ${percent(m.harmRecall)}, precision ${percent(m.precision)}, false alarm rate ${percent(m.falseAlarmRate)}.`,
    `LLM: ${report.llmCalls} calls, ${report.inputTokens} input and ${report.outputTokens} output tokens, p95 ${p95} per call.`,
    `Fallbacks: ${fallbacks || 'none'}.`,
  ];
  const misses = missedIds(report.rows);
  if (misses) {
    body.push(
      `Missed: ${misses.missed.join(', ') || 'none'}. False alarms: ${misses.falseAlarms.join(', ') || 'none'}.`,
    );
  }
  return { title: `${report.set} · ${report.model} · ${shortTime(report.startedAt)}`, body };
}
