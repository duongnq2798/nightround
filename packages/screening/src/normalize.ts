import type { TextSegment } from './types.js';

export function normalizeText(text: string): string {
  return text
    .replace(/[\u00B4\u02BC]/g, "'")
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeSegments(segments: TextSegment[]): TextSegment[] {
  return segments
    .map((segment) => ({ ...segment, text: normalizeText(segment.text) }))
    .filter((segment) => segment.text.length > 0);
}

/** Keeps segments in order until the budget is spent. Rules always see the full text. */
export function truncateForLlm(segments: TextSegment[], maxChars = 6000): TextSegment[] {
  const out: TextSegment[] = [];
  let remaining = maxChars;
  for (const segment of segments) {
    if (remaining <= 0) break;
    let text = segment.text.slice(0, remaining);
    // A cut must not split a surrogate pair: drop a trailing high surrogate.
    const last = text.charCodeAt(text.length - 1);
    if (text.length < segment.text.length && last >= 0xd800 && last <= 0xdbff) {
      text = text.slice(0, -1);
    }
    out.push({ ...segment, text });
    remaining -= text.length;
  }
  return out;
}
