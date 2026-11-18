import { hibccMmddyy, hibccMmyy, hibccYymmdd } from './dates.js';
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

function safeCheckChar(data: string): string | null {
  try {
    return hibccCheckChar(data);
  } catch {
    return null;
  }
}

interface Secondary {
  lot?: string;
  expiry?: string;
  error?: string;
}

const withLot = (lot: string): Secondary => (lot ? { lot } : {});

function parseSecondary(secondary: string): Secondary {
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

function parseToken(token: string): ParsedUdi | null {
  const match = TOKEN_RE.exec(token);
  if (!match) return null;
  const [, lic, pcn, unit, secondary, check] = match;
  if (!lic || !pcn || !unit || !check) return null;
  const expected = safeCheckChar(token.slice(0, -1));
  if (expected === null) return null;
  const errors: string[] = [];
  if (expected !== check) errors.push('HIBCC check character mismatch');
  const udi: ParsedUdi = {
    issuer: 'HIBCC',
    raw: token,
    di: `${lic}${pcn}${unit}`,
    valid: false,
    errors,
  };
  if (secondary) {
    const parsed = parseSecondary(secondary);
    if (parsed.lot) udi.lot = parsed.lot;
    if (parsed.expiry) udi.expiry = parsed.expiry;
    if (parsed.error) errors.push(parsed.error);
  }
  udi.valid = errors.length === 0;
  return udi;
}

export function parseHibcc(text: string): ParsedUdi[] {
  const found: ParsedUdi[] = [];
  for (const rawToken of text.split(/\s+/)) {
    if (!rawToken.startsWith('+')) continue;
    let token = rawToken;
    while (token.length > 1 && !CHARSET.includes(token.charAt(token.length - 1))) {
      token = token.slice(0, -1);
    }
    const candidates = token.endsWith('.') ? [token, token.slice(0, -1)] : [token];
    const parsed = candidates.map(parseToken).filter((u): u is ParsedUdi => u !== null);
    const best = parsed.find((u) => u.valid) ?? parsed[0];
    if (best) found.push(best);
  }
  return found;
}
