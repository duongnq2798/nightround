import { hashRecord } from '@nightround/contract/hash';
import { RULES_VERSION, triage } from '@nightround/screening';
import { extractDeviceIdentifiers } from '@nightround/udi';
import type { Op } from '../op';

const SEGMENTS = [
  { source: 'summary', text: 'Occlusion alarm keeps going off' },
  {
    source: 'description',
    text: "My patient's glucose went up to 320. UDI (01)09520000123451(17)271231(10)2406A",
  },
];

export const s9Ops: Record<string, Op> = {
  's9-bundle': async () => {
    const result = await triage(SEGMENTS);
    const devices = extractDeviceIdentifiers(SEGMENTS.map((s) => s.text).join('\n'));
    return {
      node: process.version,
      rulesVersion: RULES_VERSION,
      verdict: result.verdict,
      harmSignal: result.harmSignal,
      fallbackReason: result.fallbackReason,
      udis: devices.udis.map((u) => ({ di: u.di, lot: u.lot, expiry: u.expiry, valid: u.valid })),
      lots: devices.lots,
      hash: hashRecord({ probe: 1 }),
    };
  },
};
