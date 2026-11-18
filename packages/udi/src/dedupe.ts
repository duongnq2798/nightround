import type { ParsedUdi } from './types.js';

export function dedupeUdis(udis: ParsedUdi[]): ParsedUdi[] {
  const seen = new Set<string>();
  return udis.filter((u) => {
    const key = `${u.issuer}|${u.di}|${u.lot ?? ''}|${u.serial ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
