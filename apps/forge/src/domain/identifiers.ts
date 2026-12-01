import { type UdiRef, UdiRefSchema } from '@nightround/contract';
import { extractDeviceIdentifiers, type ParsedUdi } from '@nightround/udi';

/** Contract limits on nightround-triage (packages/contract/src/schemas.ts). */
export const MAX_UDIS = 5;
export const MAX_LOTS = 5;
export const MAX_ID_CHARS = 40;

/**
 * One parsed UDI as the contract stores it. A lot or serial over 40 characters is dropped; an
 * expiry the contract rejects is dropped; a device identifier over 40 characters drops the UDI.
 * An invalid reading keeps `valid: false` so the panel shows it as low confidence.
 */
export function toUdiRef(udi: ParsedUdi): UdiRef | null {
  const ref: Record<string, unknown> = { issuer: udi.issuer, di: udi.di, valid: udi.valid };
  if (udi.lot && udi.lot.length <= MAX_ID_CHARS) ref.lot = udi.lot;
  if (udi.serial && udi.serial.length <= MAX_ID_CHARS) ref.serial = udi.serial;
  if (udi.expiry) ref.expiry = udi.expiry;
  const first = UdiRefSchema.safeParse(ref);
  if (first.success) return first.data;
  delete ref.expiry;
  const second = UdiRefSchema.safeParse(ref);
  return second.success ? second.data : null;
}

export function capLots(lots: string[]): string[] {
  return lots.filter((lot) => lot.length > 0 && lot.length <= MAX_ID_CHARS).slice(0, MAX_LOTS);
}

/** The ParsedUdi to contract mapper (Plan 1 handoff): valid readings first, then the caps. */
export function contractIdentifiers(
  text: string,
  referenceYear: number,
): { udis: UdiRef[]; lots: string[] } {
  const found = extractDeviceIdentifiers(text, { referenceYear });
  const refs = found.udis.map(toUdiRef).filter((ref): ref is UdiRef => ref !== null);
  const ordered = [...refs.filter((r) => r.valid), ...refs.filter((r) => !r.valid)];
  return { udis: ordered.slice(0, MAX_UDIS), lots: capLots(found.lots) };
}
