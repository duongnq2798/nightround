import type { TextSegment } from '@nightround/screening';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

const PATTERNS: { re: RegExp; read: (m: RegExpExecArray) => [number, number, number] }[] = [
  {
    re: /\b(20\d{2})-(\d{2})-(\d{2})\b/g,
    read: (m) => [Number(m[1]), Number(m[2]), Number(m[3])],
  },
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MONTH},? (20\\d{2})\\b`, 'gi'),
    read: (m) => [Number(m[3]), monthNumber(m[2] ?? ''), Number(m[1])],
  },
  {
    re: new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d{2})\\b`, 'gi'),
    read: (m) => [Number(m[3]), monthNumber(m[1] ?? ''), Number(m[2])],
  },
];

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function sourceLabel(source: string): string {
  if (source === 'summary') return 'the summary';
  if (source === 'description') return 'the description';
  if (source.startsWith('comment:')) return `comment ${source.slice('comment:'.length)}`;
  return source;
}

/**
 * Spec §6.1: day 0 defaults to the creation date, but an earlier date the ticket mentions is
 * suggested. Only dates before the creation day and at most 365 days before it count.
 */
export function suggestDayZero(
  segments: TextSegment[],
  created: string,
): { date: string; source: string } | null {
  const createdDay = created.slice(0, 10);
  const oldest = new Date(Date.parse(createdDay) - 365 * 86_400_000).toISOString().slice(0, 10);
  let best: { date: string; source: string } | null = null;
  for (const segment of segments) {
    for (const { re, read } of PATTERNS) {
      re.lastIndex = 0;
      for (let m = re.exec(segment.text); m; m = re.exec(segment.text)) {
        const [year, month, day] = read(m);
        const date = isoDate(year, month, day);
        if (!date || date >= createdDay || date < oldest) continue;
        if (!best || date < best.date) {
          best = { date, source: `Mentioned in ${sourceLabel(segment.source)}` };
        }
      }
    }
  }
  return best;
}
