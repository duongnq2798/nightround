const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > lastDay) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** GS1 General Specifications: pick the century that keeps YY within -49..+50 years of today. */
export function resolveCentury(yy: number, referenceYear: number): number {
  const century = Math.floor(referenceYear / 100) * 100;
  const diff = yy - (referenceYear % 100);
  if (diff >= 51) return century - 100 + yy;
  if (diff <= -50) return century + 100 + yy;
  return century + yy;
}

/** GS1 YYMMDD to ISO. Day 00 means the last day of the month. */
export function gs1DateToIso(
  yymmdd: string,
  referenceYear = new Date().getUTCFullYear(),
): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const month = Number(yymmdd.slice(2, 4));
  const dayRaw = Number(yymmdd.slice(4, 6));
  if (month < 1 || month > 12) return null;
  const year = resolveCentury(yy, referenceYear);
  const day = dayRaw === 0 ? lastDayOfMonth(year, month) : dayRaw;
  return isoDate(year, month, day);
}

const num = (s: string, from: number, to: number) => Number(s.slice(from, to));

/** HIBCC YYMMDD. HIBCC dates are 21st century. */
export function hibccYymmdd(digits: string): string | null {
  if (!/^\d{6}$/.test(digits)) return null;
  return isoDate(2000 + num(digits, 0, 2), num(digits, 2, 4), num(digits, 4, 6));
}

/** HIBCC MMDDYY. */
export function hibccMmddyy(digits: string): string | null {
  if (!/^\d{6}$/.test(digits)) return null;
  return isoDate(2000 + num(digits, 4, 6), num(digits, 0, 2), num(digits, 2, 4));
}

/** HIBCC MMYY: expires at the end of the month. */
export function hibccMmyy(digits: string): string | null {
  if (!/^\d{4}$/.test(digits)) return null;
  const year = 2000 + num(digits, 2, 4);
  const month = num(digits, 0, 2);
  if (month < 1 || month > 12) return null;
  return isoDate(year, month, lastDayOfMonth(year, month));
}
