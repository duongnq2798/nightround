import type { Verdict } from '@nightround/contract';
import {
  type EvalCase,
  type EvalRow,
  normalizeSegments,
  screenRules,
  type TriageResult,
} from '@nightround/screening';

/** What the rules and the LLM each said about one flagged row, to explain a false alarm. */
export interface EvalDetail {
  rulesVerdict: Verdict;
  rulesHarm: boolean;
  /** The merged verdict when the row is hybrid (the triage result has no separate LLM verdict), else null. */
  llmVerdict: Verdict | null;
  rationale: string | null;
  quote: string | null;
}

export type DetailedRow = EvalRow & { detail?: EvalDetail };

const MAX_CHARS = 300;
const cut = (text: string | null): string | null =>
  text === null ? null : text.slice(0, MAX_CHARS);

/**
 * Adds `detail` to the flagged rows of the dev and dev2 sets. `rows`, `results` and `cases` are
 * index-aligned. The blind set returns the rows untouched.
 */
export function withDetail(
  rows: EvalRow[],
  results: TriageResult[],
  cases: EvalCase[],
  set: 'dev' | 'dev2' | 'blind',
): DetailedRow[] {
  if (set === 'blind') return rows;
  return rows.map((row, i) => {
    const result = results[i];
    const source = cases[i];
    if (!row.flagged || !result || !source) return row;
    const rules = screenRules(normalizeSegments(source.segments));
    const detail: EvalDetail = {
      rulesVerdict: rules.verdict,
      rulesHarm: rules.harmSignal,
      llmVerdict: result.mode === 'hybrid' ? result.verdict : null,
      rationale: cut(result.rationale),
      quote: cut(result.evidence[0]?.quote ?? null),
    };
    return { ...row, detail };
  });
}
