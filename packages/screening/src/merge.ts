import {
  type AeFacts,
  CATEGORIES,
  type Category,
  type Evidence,
  VERDICT_RANK,
  type Verdict,
} from '@nightround/contract';
import { evidenceFromMatches, verifyEvidence } from './evidence.js';
import type { LlmAssessment } from './llm.js';
import type { RuleResult } from './rules.js';
import type { TextSegment } from './types.js';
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
}

const maxVerdict = (a: Verdict, b: Verdict): Verdict =>
  VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;

export function mergeVerdicts(
  rules: RuleResult,
  llm: LlmAssessment | null,
  segments: TextSegment[],
  model: string | null,
  fallbackReason: FallbackReason = 'no-llm',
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
  });

  if (!llm) return rulesOnly(fallbackReason);
  const verified = verifyEvidence(llm.evidence, segments);
  if (llm.assessment !== 'unlikely' && verified.length === 0) return rulesOnly('llm-unverified');

  const floor: Verdict = rules.harmSignal || rules.verdict === 'likely' ? 'possible' : 'unlikely';
  const verdict = maxVerdict(llm.assessment, floor);
  const categories =
    verdict === 'unlikely'
      ? llm.categories
      : CATEGORIES.filter((c) => rules.categories.includes(c) || llm.categories.includes(c));
  return {
    ...base,
    verdict,
    categories,
    evidence: verified.length > 0 ? verified : evidenceFromMatches(rules.matches, segments),
    ae: llm.ae,
    rationale: llm.rationale || null,
    mode: 'hybrid',
    model,
    fallbackReason: null,
  };
}
