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
  /[.;!?\n]|\b(?:but|however|although|though|except|when|while|because|after|before|until|which|who|and|so|then)\b/i;
const WINDOW = 5;

export function isNegated(text: string, start: number): boolean {
  const before = text.slice(Math.max(0, start - 120), start);
  const clauses = before.split(new RegExp(SCOPE_BREAK.source, 'gi'));
  const clause = clauses[clauses.length - 1] ?? '';
  const tokens = clause.toLowerCase().match(/[a-z']+/g) ?? [];
  return tokens.slice(-WINDOW).some((t) => NEGATORS.has(t.replace(/'/g, '')) || t.endsWith("n't"));
}

export function findMatches(
  segments: TextSegment[],
  lexicon: readonly LexiconEntry[] = LEXICON,
): Match[] {
  const matches: Match[] = [];
  for (const segment of segments) {
    for (const entry of lexicon) {
      for (const m of segment.text.matchAll(entry.pattern)) {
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
