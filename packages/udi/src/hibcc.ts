import { hibccMmddyy, hibccMmyy, hibccYymmdd } from './dates.js';
import { dedupeUdis } from './dedupe.js';
import type { ParsedUdi } from './types.js';

const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
const TOKEN_RE = /^\+([A-Z][A-Z0-9]{3})([A-Z0-9]{1,18})(\d)(?:\/(.+))?(.)$/;

export function hibccCheckChar(data: string): string {
  let sum = 0;
  for (const ch of data) {
    const value = CHARSET.indexOf(ch);
    if (value === -1) throw new Error(`Invalid HIBCC character: ${ch}`);
    sum += value;
  }
  return CHARSET.charAt(sum % 43);
}

interface Secondary {
  lot?: string;
  serial?: string;
  expiry?: string;
  error?: string;
}

// A lot or serial ends at the first extra "/" delimiter; fields after it are not read.
const firstField = (value: string) => value.split('/')[0] ?? '';

const withLot = (lot: string): Secondary => {
  const value = firstField(lot);
  return value ? { lot: value } : {};
};

function parseSecondary(secondary: string): Secondary {
  if (secondary.startsWith('$+')) {
    const serial = firstField(secondary.slice(2));
    return serial ? { serial } : {};
  }
  if (secondary.startsWith('$$')) {
    const rest = secondary.slice(2);
    const flag = rest.charAt(0);
    if (flag === '7') return withLot(rest.slice(1));
    if (flag === '2' || flag === '3') {
      const digits = rest.slice(1, 7);
      const expiry = flag === '3' ? hibccYymmdd(digits) : hibccMmddyy(digits);
      return expiry
        ? { ...withLot(rest.slice(7)), expiry }
        : { error: 'Invalid HIBCC expiry date' };
    }
    if (flag === '0' || flag === '1') {
      const expiry = hibccMmyy(rest.slice(0, 4));
      return expiry
        ? { ...withLot(rest.slice(4)), expiry }
        : { error: 'Invalid HIBCC expiry date' };
    }
    return { error: `Unsupported HIBCC date format flag "${flag}"` };
  }
  if (secondary.startsWith('$')) return withLot(secondary.slice(1));
  return { error: 'Unsupported HIBCC secondary data' };
}

// Drops trailing quotes, parentheses and sentence punctuation that cannot end a code.
function trimToCharset(candidate: string): string {
  let end = candidate.length;
  while (end > 1 && !CHARSET.includes(candidate.charAt(end - 1).toUpperCase())) end--;
  return candidate.slice(0, end);
}

// Parses the candidate as uppercased text; `raw` keeps the text exactly as written.
function parseToken(original: string): ParsedUdi | null {
  const token = original.toUpperCase();
  const match = TOKEN_RE.exec(token);
  if (!match) return null;
  const [, lic, pcn, unit, secondary, check] = match;
  if (!lic || !pcn || !unit || !check) return null;
  const errors: string[] = [];
  const offending = [...token].find((ch) => !CHARSET.includes(ch));
  if (offending !== undefined) {
    errors.push(`Invalid HIBCC character "${offending}"`);
  } else if (hibccCheckChar(token.slice(0, -1)) !== check) {
    errors.push('HIBCC check character mismatch');
  }
  const udi: ParsedUdi = {
    issuer: 'HIBCC',
    raw: original,
    di: `${lic}${pcn}${unit}`,
    valid: false,
    errors,
  };
  if (secondary) {
    const parsed = parseSecondary(secondary);
    if (parsed.lot) udi.lot = parsed.lot;
    if (parsed.serial) udi.serial = parsed.serial;
    if (parsed.expiry) udi.expiry = parsed.expiry;
    if (parsed.error) errors.push(parsed.error);
  }
  udi.valid = errors.length === 0;
  return udi;
}

export function parseHibcc(text: string): ParsedUdi[] {
  const found: ParsedUdi[] = [];
  for (const rawToken of text.split(/\s+/)) {
    const start = rawToken.indexOf('+');
    if (start === -1) continue;
    const candidate = trimToCharset(rawToken.slice(start));
    const variants = candidate.endsWith('.') ? [candidate, candidate.slice(0, -1)] : [candidate];
    // A candidate not written in capitals is kept only when it parses as valid.
    const parsed = variants
      .map(parseToken)
      .filter((u): u is ParsedUdi => u !== null)
      .filter((u) => u.valid || u.raw === u.raw.toUpperCase());
    const best = parsed.find((u) => u.valid) ?? parsed[0];
    if (best) found.push(best);
  }
  return dedupeUdis(found);
}
