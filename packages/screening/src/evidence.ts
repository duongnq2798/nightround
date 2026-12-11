import type { Evidence } from '@nightround/contract';
import { normalizeSegments, normalizeText } from './normalize.js';
import type { Match, TextSegment } from './types.js';

const MAX_QUOTE = 300;
const MAX_EVIDENCE = 3;

/** Clips to a length limit without leaving a lone high surrogate at the end. */
const clip = (value: string, max: number): string => {
  const cut = value.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

const toEvidence = (quote: string, segment: TextSegment): Evidence => {
  const evidence: Evidence = { quote, source: clip(segment.source, 64) };
  if (segment.author) evidence.author = clip(segment.author, 128);
  if (segment.at) evidence.at = clip(segment.at, 40);
  return evidence;
};

const escapeChar = (ch: string): string => {
  if (ch === '<') return '[<‹]';
  if (ch === '>') return '[>›]';
  return ch.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
};

/**
 * Whitespace in the quote matches any run of whitespace, the angle brackets also match their
 * sanitized forms, and letter case is ignored. Punctuation is matched literally.
 */
const quotePattern = (quote: string): RegExp =>
  new RegExp(
    quote
      .split(/\s+/)
      .map((word) => [...word].map(escapeChar).join(''))
      .join('\\s+'),
    'i',
  );

/** The quote must sit inside one segment. The source segment is preferred. */
function locate(
  pattern: RegExp,
  source: string,
  segments: TextSegment[],
): { segment: TextSegment; text: string } | null {
  const ordered = [
    ...segments.filter((s) => s.source === source),
    ...segments.filter((s) => s.source !== source),
  ];
  for (const segment of ordered) {
    const text = segment.text.match(pattern)?.[0];
    if (text !== undefined) return { segment, text };
  }
  return null;
}

/** Accepts raw segments: they are normalized here, so quotes come from normalized text. */
export function verifyEvidence(
  candidates: { quote: string; source: string }[],
  rawSegments: TextSegment[],
): Evidence[] {
  const segments = normalizeSegments(rawSegments);
  const out: Evidence[] = [];
  for (const candidate of candidates) {
    const quote = normalizeText(candidate.quote.replace(/‹/g, '<').replace(/›/g, '>'));
    if (quote.length < 8 || quote.length > MAX_QUOTE) continue;
    const located = locate(quotePattern(quote), candidate.source, segments);
    if (!located || located.text.length > MAX_QUOTE) continue;
    if (out.some((e) => e.quote === located.text)) continue;
    out.push(toEvidence(located.text, located.segment));
    if (out.length === MAX_EVIDENCE) break;
  }
  return out;
}

const SENTENCE_STOPS = ['.', '!', '?', '\n'];

/** The untrimmed sentence around [start, end): after the last stop before it, through the first stop at or after its end. */
function rawSentence(text: string, start: number, end: number): { left: number; right: number } {
  const left = Math.max(...SENTENCE_STOPS.map((c) => text.lastIndexOf(c, start - 1))) + 1;
  const stops = SENTENCE_STOPS.map((c) => text.indexOf(c, end)).filter((i) => i !== -1);
  const right = stops.length > 0 ? Math.min(...stops) + 1 : text.length;
  return { left, right };
}

/**
 * The sentence around a match, as offsets into the same normalized text the match indexes, without
 * surrounding whitespace. evidenceFromMatches quotes this span, clipped to 300 characters.
 */
export function sentenceBounds(
  text: string,
  start: number,
  end: number,
): { start: number; end: number } {
  let { left, right } = rawSentence(text, start, end);
  while (left < right && /\s/.test(text.charAt(left))) left++;
  while (right > left && /\s/.test(text.charAt(right - 1))) right--;
  return { start: left, end: right };
}

function sentenceAround(text: string, start: number, end: number): string {
  const { left, right } = rawSentence(text, start, end);
  let sentence = text.slice(left, right).trim();
  if (sentence.length > MAX_QUOTE) {
    const from = Math.max(0, start - left - 120);
    sentence = sentence.slice(from, from + MAX_QUOTE).trim();
  }
  return sentence;
}

/**
 * Accepts raw segments: they are normalized here, as screenRules normalizes before matching, so
 * match offsets index the same text.
 */
export function evidenceFromMatches(matches: Match[], rawSegments: TextSegment[]): Evidence[] {
  const segments = normalizeSegments(rawSegments);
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
