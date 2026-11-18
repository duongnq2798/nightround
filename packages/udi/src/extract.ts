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
 * Parsed UDIs carry no match span, so each `raw` is located in the original text.
 */
function blankUdis(text: string, udis: ParsedUdi[]): string {
  let blanked = text;
  for (const { raw } of udis) {
    if (!raw) continue;
    for (let at = text.indexOf(raw); at !== -1; at = text.indexOf(raw, at + raw.length)) {
      blanked = blanked.slice(0, at) + ' '.repeat(raw.length) + blanked.slice(at + raw.length);
    }
  }
  return blanked;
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
