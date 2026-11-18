import { CATEGORIES, type Category, type Verdict } from '@nightround/contract';
import { LEXICON } from './lexicon.js';
import { findMatches } from './match.js';
import { normalizeSegments } from './normalize.js';
import type { LexiconEntry, Match, MatchKind, TextSegment } from './types.js';

export const HOW_TO_RE =
  /\b(?:how\s+(?:do|can|should|would)\s+(?:i|we|you)|is\s+(?:it|there)\s+(?:possible|a\s+way)|can\s+(?:i|we|you)|where\s+(?:do|can)\s+(?:i|we)|what(?:'s|\s+is)\s+the\s+(?:best|right|correct)\s+way|any\s+tips)\b/i;

export interface RuleResult {
  score: number;
  harmSignal: boolean;
  howTo: boolean;
  categories: Category[];
  matches: Match[];
  verdict: Verdict;
}

export function screenRules(
  segments: TextSegment[],
  lexicon: readonly LexiconEntry[] = LEXICON,
): RuleResult {
  const normalized = normalizeSegments(segments);
  const matches = findMatches(normalized, lexicon);
  const counts = new Map<MatchKind, number>();
  for (const m of matches) if (!m.negated) counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1);

  let score = 0;
  const categories: Category[] = [];
  for (const category of CATEGORIES) {
    const n = counts.get(category) ?? 0;
    if (n === 0) continue;
    categories.push(category);
    score += Math.min(25 + 5 * (n - 1), 35);
  }
  const harmSignal = (counts.get('harm') ?? 0) > 0;
  if (harmSignal) score += 40;
  score = Math.min(100, score);

  let verdict: Verdict = score >= 50 ? 'likely' : score >= 25 ? 'possible' : 'unlikely';
  if (harmSignal && verdict === 'unlikely') verdict = 'possible';

  return {
    score,
    harmSignal,
    howTo: normalized.some((s) => HOW_TO_RE.test(s.text)),
    categories,
    matches,
    verdict,
  };
}
