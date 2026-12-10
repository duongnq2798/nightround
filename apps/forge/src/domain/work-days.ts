// Dates as 'YYYY-MM-DD' strings, read in UTC. No imports: the panel bundles this file.

const DAY_MS = 86_400_000;
const msOf = (date: string) => Date.parse(`${date}T00:00:00Z`);
const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (date: string) => new Date(msOf(date)).getUTCDay();
const ymd = (year: number, month: number, day: number) => dateOf(Date.UTC(year, month - 1, day));

export const addCalendarDays = (date: string, days: number) => dateOf(msOf(date) + days * DAY_MS);

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const dayDiff = (from: string, to: string) => Math.round((msOf(to) - msOf(from)) / DAY_MS);

/** The nth weekday (0 Sunday to 6 Saturday) of a month. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return ymd(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

function lastWeekday(year: number, month: number, weekday: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0));
  const back = (lastDay.getUTCDay() - weekday + 7) % 7;
  return dateOf(lastDay.getTime() - back * DAY_MS);
}

/** A fixed-date holiday on a Saturday is observed on the Friday before; on a Sunday, the Monday after. */
function observed(date: string): string {
  const weekday = weekdayOf(date);
  if (weekday === 6) return addCalendarDays(date, -1);
  if (weekday === 0) return addCalendarDays(date, 1);
  return date;
}

/** The 11 U.S. federal holidays of one year, as observed (5 U.S.C. 6103). */
function holidaysOf(year: number): string[] {
  return [
    observed(ymd(year, 1, 1)),
    nthWeekday(year, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(year, 2, 1, 3), // Washington's Birthday
    lastWeekday(year, 5, 1), // Memorial Day
    observed(ymd(year, 6, 19)), // Juneteenth
    observed(ymd(year, 7, 4)), // Independence Day
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 10, 1, 2), // Columbus Day
    observed(ymd(year, 11, 11)), // Veterans Day
    nthWeekday(year, 11, 4, 4), // Thanksgiving Day
    observed(ymd(year, 12, 25)), // Christmas Day
  ];
}

/**
 * The observed federal holidays that fall in a calendar year. New Year's Day on a Saturday is
 * observed on 31 December of the year before, so that date belongs to the earlier year.
 */
export function usFederalHolidays(year: number): string[] {
  return [...holidaysOf(year), ...holidaysOf(year + 1)]
    .filter((date) => date.startsWith(`${year}-`))
    .sort();
}

const holidayCache = new Map<number, Set<string>>();
function holidaySet(year: number): Set<string> {
  let set = holidayCache.get(year);
  if (!set) {
    set = new Set(usFederalHolidays(year));
    holidayCache.set(year, set);
  }
  return set;
}

/** Monday to Friday, excluding observed U.S. federal holidays: the work day of the 803.53 clock. */
export function isWorkDay(date: string): boolean {
  const weekday = weekdayOf(date);
  if (weekday === 0 || weekday === 6) return false;
  return !holidaySet(Number(date.slice(0, 4))).has(date);
}

/** The date `days` work days after `start`; `start` itself is not counted. */
export function addWorkDays(start: string, days: number): string {
  let date = start;
  for (let counted = 0; counted < days; ) {
    date = addCalendarDays(date, 1);
    if (isWorkDay(date)) counted += 1;
  }
  return date;
}
