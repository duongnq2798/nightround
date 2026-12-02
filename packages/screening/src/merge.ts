import {
  type AeFacts,
  CATEGORIES,
  type Category,
  type Evidence,
  VERDICT_RANK,
  type Verdict,
} from '@nightround/contract';
import { evidenceFromMatches, verifyEvidence } from './evidence.js';
import { type LlmAssessment, STEERING_RE } from './llm.js';
import type { RuleResult } from './rules.js';
import type { Match, TextSegment } from './types.js';
import { RULES_VERSION } from './version.js';

export type FallbackReason =
  | 'no-llm'
  | 'not-needed'
  | 'llm-error'
  | 'llm-unparseable'
  | 'llm-unverified';

export interface TriageResult {
  verdict: Verdict;
  score: number;
  harmSignal: boolean;
  howTo: boolean;
  categories: Category[];
  evidence: Evidence[];
  ae: AeFacts | null;
  rationale: string | null;
  mode: 'hybrid' | 'rules-only';
  model: string | null;
  rulesVersion: string;
  fallbackReason: FallbackReason | null;
  /** The model's own assessment before any floor; null when the model was not used (rules-only). */
  llmVerdict: Verdict | null;
}

const maxVerdict = (a: Verdict, b: Verdict): Verdict =>
  VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;

/**
 * True when a counted rule match lies outside the text the LLM was shown: its source is missing
 * from `sent`, or it ends beyond the kept prefix of that source.
 */
export function unseenByLlm(matches: Match[], sent: TextSegment[]): boolean {
  return matches.some((m) => {
    if (m.negated) return false;
    const seen = sent.find((s) => s.source === m.source);
    return !seen || m.end > seen.text.length;
  });
}

export function mergeVerdicts(
  rules: RuleResult,
  llm: LlmAssessment | null,
  segments: TextSegment[],
  model: string | null,
  fallbackReason: FallbackReason = 'no-llm',
  llmSegments: TextSegment[] = segments,
): TriageResult {
  const base = {
    score: rules.score,
    harmSignal: rules.harmSignal,
    howTo: rules.howTo,
    rulesVersion: RULES_VERSION,
  };
  const rulesOnly = (reason: FallbackReason): TriageResult => ({
    ...base,
    verdict: rules.verdict,
    categories: rules.categories,
    evidence: evidenceFromMatches(rules.matches, segments),
    ae: null,
    rationale: null,
    mode: 'rules-only',
    model: null,
    fallbackReason: reason,
    llmVerdict: null,
  });

  if (!llm) return rulesOnly(fallbackReason);
  const verified = verifyEvidence(llm.evidence, segments);
  if (llm.assessment !== 'unlikely' && verified.length === 0) return rulesOnly('llm-unverified');

  const steered =
    segments.some((s) => STEERING_RE.test(s.text)) && rules.matches.some((m) => !m.negated);
  const floor: Verdict =
    rules.harmSignal ||
    rules.verdict === 'likely' ||
    unseenByLlm(rules.matches, llmSegments) ||
    steered
      ? 'possible'
      : 'unlikely';
  const verdict = maxVerdict(llm.assessment, floor);
  const raised = VERDICT_RANK[verdict] > VERDICT_RANK[llm.assessment];
  const categories =
    verdict === 'unlikely'
      ? llm.categories
      : CATEGORIES.filter((c) => rules.categories.includes(c) || llm.categories.includes(c));
  return {
    ...base,
    verdict,
    categories,
    evidence:
      !raised && verified.length > 0 ? verified : evidenceFromMatches(rules.matches, segments),
    ae: raised ? null : llm.ae,
    rationale: llm.rationale || null,
    mode: 'hybrid',
    model,
    fallbackReason: null,
    llmVerdict: llm.assessment,
  };
}
