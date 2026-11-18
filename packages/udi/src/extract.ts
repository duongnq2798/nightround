import { parseGs1 } from './gs1.js';
import { parseHibcc } from './hibcc.js';
import { findLotMentions } from './lot.js';
import type { ParsedUdi } from './types.js';

export interface DeviceIdentifiers {
  udis: ParsedUdi[];
  lots: string[];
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
  for (const lot of findLotMentions(text)) add(lot);
  return { udis, lots };
}
