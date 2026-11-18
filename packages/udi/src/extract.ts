import { parseGs1 } from './gs1.js';
import { parseHibcc } from './hibcc.js';
import { findLotMentions } from './lot.js';
import type { ParsedUdi } from './types.js';

export interface DeviceIdentifiers {
  udis: ParsedUdi[];
  lots: string[];
}

/**
 * Replaces every occurrence of each UDI's raw text with spaces of the same length, so the
 * free-text lot finder cannot read a lot inside a code ("(10)LOT2406A", a HIBCC check character).
 * Parsed UDIs carry no match span, so each distinct `raw` is located in the original text; the
 * spans are then merged and the blanked text is built once.
 */
function blankUdis(text: string, udis: ParsedUdi[]): string {
  const spans: [number, number][] = [];
  for (const raw of new Set(udis.map((u) => u.raw))) {
    if (!raw) continue;
    for (let at = text.indexOf(raw); at !== -1; at = text.indexOf(raw, at + raw.length)) {
      spans.push([at, at + raw.length]);
    }
  }
  if (spans.length === 0) return text;
  spans.sort((a, b) => a[0] - b[0]);
  const parts: string[] = [];
  let cursor = 0;
  for (const [start, end] of spans) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    parts.push(text.slice(cursor, from), ' '.repeat(end - from));
    cursor = end;
  }
  parts.push(text.slice(cursor));
  return parts.join('');
}

export function extractDeviceIdentifiers(
  text: string,
  options: { referenceYear?: number } = {},
): DeviceIdentifiers {
  const udis = [...parseGs1(text, options), ...parseHibcc(text)];
  const lots: string[] = [];
  const add = (lot: string) => {
    const upper = lot.toUpperCase();
    if (!lots.includes(upper)) lots.push(upper);
  };
  for (const udi of udis) if (udi.lot) add(udi.lot);
  for (const lot of findLotMentions(blankUdis(text, udis))) add(lot);
  return { udis, lots };
}
