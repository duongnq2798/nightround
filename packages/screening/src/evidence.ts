import type { Evidence } from '@nightround/contract';
import { normalizeText } from './normalize.js';
import type { Match, TextSegment } from './types.js';

const MAX_QUOTE = 300;
const MAX_EVIDENCE = 3;

const toEvidence = (quote: string, segment: TextSegment): Evidence => {
  const evidence: Evidence = { quote, source: segment.source };
  if (segment.author) evidence.author = segment.author;
  if (segment.at) evidence.at = segment.at;
  return evidence;
};

export function verifyEvidence(
  candidates: { quote: string; source: string }[],
  segments: TextSegment[],
): Evidence[] {
  const out: Evidence[] = [];
  for (const candidate of candidates) {
    const quote = normalizeText(candidate.quote.replace(/‹/g, '<').replace(/›/g, '>'));
    if (quote.length < 8 || quote.length > MAX_QUOTE) continue;
    if (out.some((e) => e.quote === quote)) continue;
    const preferred = segments.find((s) => s.source === candidate.source && s.text.includes(quote));
    const segment = preferred ?? segments.find((s) => s.text.includes(quote));
    if (!segment) continue;
    out.push(toEvidence(quote, segment));
    if (out.length === MAX_EVIDENCE) break;
  }
  return out;
}

const SENTENCE_STOPS = ['.', '!', '?', '\n'];

function sentenceAround(text: string, start: number, end: number): string {
  const left = Math.max(...SENTENCE_STOPS.map((c) => text.lastIndexOf(c, start - 1))) + 1;
  const stops = SENTENCE_STOPS.map((c) => text.indexOf(c, end)).filter((i) => i !== -1);
  const right = stops.length > 0 ? Math.min(...stops) + 1 : text.length;
  let sentence = text.slice(left, right).trim();
  if (sentence.length > MAX_QUOTE) {
    const from = Math.max(0, start - left - 120);
    sentence = sentence.slice(from, from + MAX_QUOTE).trim();
  }
  return sentence;
}

export function evidenceFromMatches(matches: Match[], segments: TextSegment[]): Evidence[] {
  const ordered = matches
    .filter((m) => !m.negated)
    .sort((a, b) => Number(b.kind === 'harm') - Number(a.kind === 'harm'));
  const out: Evidence[] = [];
  for (const match of ordered) {
    const segment = segments.find((s) => s.source === match.source);
    if (!segment) continue;
    const quote = sentenceAround(segment.text, match.start, match.end);
    if (!quote || out.some((e) => e.quote === quote)) continue;
    out.push(toEvidence(quote, segment));
    if (out.length === MAX_EVIDENCE) break;
  }
  return out;
}
