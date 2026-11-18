import { LEXICON } from './lexicon.js';
import type { LexiconEntry, Match, TextSegment } from './types.js';

const NEGATORS = new Set([
  'no',
  'not',
  'never',
  'without',
  'denies',
  'denied',
  'nor',
  'none',
  'dont',
  'didnt',
  'doesnt',
  'wasnt',
  'werent',
  'isnt',
  'arent',
  'hasnt',
  'havent',
  'hadnt',
  'cant',
  'couldnt',
  'wont',
]);
const SCOPE_BREAK =
  /[.;!?,:\n]|\s[-\u2013\u2014]\s|\b(?:but|however|although|though|except|when|while|because|after|before|until|which|who|and|so|then|why|how|whether|if|that|since|where|once)\b/i;
/** Phrasings that contain a negator but do not negate what follows. Applied to lowercase text. */
const NEUTRAL_FRAMES = new RegExp(
  [
    String.raw`\bno\s+(?:idea|clues?|doubts?)\b`,
    String.raw`\bnot\s+(?:sure|only)\b`,
    String.raw`\b(?:do|did|does)\s+not\s+know\b`,
    String.raw`\b(?:do|did|does)n't\s+know\b`,
    String.raw`\b(?:can|could)\s+not\s+believe\b`,
    String.raw`\bcannot\s+believe\b`,
    String.raw`\b(?:ca|could)n't\s+believe\b`,
    String.raw`\b(?:do|did|does|was|were)\s+not\s+expect(?:ed|ing)?\b`,
    String.raw`\b(?:do|did|does|was|were)n't\s+expect(?:ed|ing)?\b`,
    String.raw`\b(?:never|not|cannot|(?:do|did|does)\s+not|(?:has|had|is|was)\s+not|(?:do|did|does|would|could|wo|ca)n't|(?:has|had|have|is|was|are|were)n't)\s+(?:stop|stops|stopped|stopping)\b`,
    String.raw`\bwithout\s+(?:(?:a|any)\s+)?(?:warning|notice|reason)\b`,
    String.raw`\bno\s+(?=\d)`,
  ].join('|'),
  'g',
);
const WINDOW = 5;

export function isNegated(text: string, start: number): boolean {
  const before = text.slice(Math.max(0, start - 120), start);
  const clauses = before.split(new RegExp(SCOPE_BREAK.source, 'gi'));
  // Mask each frame word-for-word so the clause keeps its token count and the window does not reach back.
  const clause = (clauses[clauses.length - 1] ?? '')
    .toLowerCase()
    .replace(NEUTRAL_FRAMES, (frame) => frame.replace(/[a-z']+/g, 'x'));
  const tokens = clause.match(/[a-z']+/g) ?? [];
  return tokens.slice(-WINDOW).some((t) => NEGATORS.has(t.replace(/'/g, '')) || t.endsWith("n't"));
}

/**
 * Run normalizeSegments first; start/end index that segment's `text`; quote evidence from that same text only.
 * Each pattern is copied before matching, so lastIndex state on a caller's regex cannot hide matches.
 */
export function findMatches(
  segments: TextSegment[],
  lexicon: readonly LexiconEntry[] = LEXICON,
): Match[] {
  const matches: Match[] = [];
  for (const segment of segments) {
    for (const entry of lexicon) {
      for (const m of segment.text.matchAll(new RegExp(entry.pattern))) {
        const start = m.index ?? 0;
        matches.push({
          entryId: entry.id,
          kind: entry.kind,
          source: segment.source,
          start,
          end: start + m[0].length,
          text: m[0],
          negated: isNegated(segment.text, start),
        });
      }
    }
  }
  return matches;
}
