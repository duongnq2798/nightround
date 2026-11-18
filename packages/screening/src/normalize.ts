import type { TextSegment } from './types.js';

export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(/[  -​  　]/g, ' ')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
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
    const text = segment.text.slice(0, remaining);
    out.push({ ...segment, text });
    remaining -= text.length;
  }
  return out;
}
