import { gs1DateToIso } from './dates.js';
import type { ParsedUdi } from './types.js';

type Ai = '01' | '10' | '11' | '17' | '21';
type Fields = Partial<Record<Ai, string>>;

const GS = '\u001d';
const PAREN_RE = /\(\s*01\s*\)\s*(\d+)((?:\s*\(\s*(?:10|11|17|21)\s*\)\s*[^\s()]+)*)/g;
const PAIR_RE = /\(\s*(10|11|17|21)\s*\)\s*([^\s()]+)/g;
const RAW_START_RE = /^(?:\](?:d2|C1|e0))?01\d{14}/;

export function gtinCheckDigit(body: string): number {
  if (!/^\d+$/.test(body)) throw new Error('GTIN body must contain digits only');
  let sum = 0;
  let weight = 3;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtin(gtin: string): boolean {
  return /^\d{14}$/.test(gtin) && gtinCheckDigit(gtin.slice(0, 13)) === Number(gtin[13]);
}

const trimTrailingPunctuation = (value: string) => value.replace(/[.,;:\]}>!?"'’”]+$/, '');

function toParsed(
  raw: string,
  fields: Fields,
  referenceYear: number,
  extraErrors: string[] = [],
): ParsedUdi {
  const errors: string[] = [...extraErrors];
  const di = fields['01'] ?? '';
  if (!/^\d{14}$/.test(di)) errors.push('GTIN must be 14 digits');
  else if (!isValidGtin(di)) errors.push('GTIN check digit mismatch');
  const udi: ParsedUdi = { issuer: 'GS1', raw, di, valid: false, errors };
  if (fields['10']) udi.lot = fields['10'];
  if (fields['21']) udi.serial = fields['21'];
  if (fields['17']) {
    const iso = gs1DateToIso(fields['17'], referenceYear);
    if (iso) udi.expiry = iso;
    else errors.push('Invalid expiry date');
  }
  if (fields['11']) {
    const iso = gs1DateToIso(fields['11'], referenceYear);
    if (iso) udi.manufactured = iso;
    else errors.push('Invalid manufacturing date');
  }
  for (const ai of ['10', '21'] as const) {
    const value = fields[ai];
    if (value && value.length > 20) errors.push(`AI (${ai}) is longer than 20 characters`);
  }
  udi.valid = errors.length === 0;
  return udi;
}

function parseRawToken(token: string, referenceYear: number): ParsedUdi | null {
  const s = trimTrailingPunctuation(token.replace(/^\](?:d2|C1|e0)/, ''));
  const fields: Fields = {};
  const extraErrors: string[] = [];
  let i = 0;
  while (i < s.length) {
    const ai = s.slice(i, i + 2);
    if (ai === '01') {
      fields['01'] = s.slice(i + 2, i + 16);
      i += 16;
    } else if (ai === '11' || ai === '17') {
      fields[ai] = s.slice(i + 2, i + 8);
      i += 8;
    } else if (ai === '10' || ai === '21') {
      const start = i + 2;
      const end = s.indexOf(GS, start);
      fields[ai] = s.slice(start, end === -1 ? s.length : end);
      i = end === -1 ? s.length : end + 1;
    } else {
      // Unsupported AI: keep the fields parsed so far and report the unparsed rest.
      extraErrors.push(`Unsupported GS1 data "${s.slice(i, i + 20)}"; not parsed`);
      break;
    }
  }
  const gtin = fields['01'];
  if (!gtin || !isValidGtin(gtin)) return null;
  return toParsed(token, fields, referenceYear, extraErrors);
}

function dedupe(udis: ParsedUdi[]): ParsedUdi[] {
  const seen = new Set<string>();
  return udis.filter((u) => {
    const key = `${u.issuer}|${u.di}|${u.lot ?? ''}|${u.serial ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function parseGs1(text: string, options: { referenceYear?: number } = {}): ParsedUdi[] {
  const referenceYear = options.referenceYear ?? new Date().getUTCFullYear();
  const found: ParsedUdi[] = [];
  for (const match of text.matchAll(PAREN_RE)) {
    const fields: Fields = { '01': match[1] ?? '' };
    for (const pair of (match[2] ?? '').matchAll(PAIR_RE)) {
      const ai = pair[1] as Ai;
      fields[ai] = trimTrailingPunctuation(pair[2] ?? '');
    }
    found.push(toParsed(match[0].trim(), fields, referenceYear));
  }
  // \s does not match U+001D (GS), so GS separators stay inside a raw token.
  for (const token of text.split(/\s+/)) {
    if (!RAW_START_RE.test(token)) continue;
    const udi = parseRawToken(token, referenceYear);
    if (udi) found.push(udi);
  }
  return dedupe(found);
}
