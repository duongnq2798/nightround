import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  addWorkDays,
  dayDiff,
  isWorkDay,
  usFederalHolidays,
} from '../../src/domain/work-days';

describe('usFederalHolidays (spec 2026-12-11: the 803.53 work-day calendar)', () => {
  it('lists the 11 holidays of 2026 as observed: 4 July, a Saturday, on Friday 3 July', () => {
    expect(usFederalHolidays(2026)).toEqual([
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-05-25',
      '2026-06-19',
      '2026-07-03',
      '2026-09-07',
      '2026-10-12',
      '2026-11-11',
      '2026-11-26',
      '2026-12-25',
    ]);
  });

  it('moves 2027 Saturdays to the Friday before and Sundays to the Monday after', () => {
    expect(usFederalHolidays(2027)).toEqual([
      '2027-01-01',
      '2027-01-18',
      '2027-02-15',
      '2027-05-31',
      '2027-06-18',
      '2027-07-05',
      '2027-09-06',
      '2027-10-11',
      '2027-11-11',
      '2027-11-25',
      '2027-12-24',
      // New Year's Day 2028 is a Saturday, so it is observed on Friday 31 December 2027.
      '2027-12-31',
    ]);
  });

  it('gives 2028 no New Year date of its own, and Veterans Day on Friday 10 November', () => {
    expect(usFederalHolidays(2028)).toEqual([
      '2028-01-17',
      '2028-02-21',
      '2028-05-29',
      '2028-06-19',
      '2028-07-04',
      '2028-09-04',
      '2028-10-09',
      '2028-11-10',
      '2028-11-23',
      '2028-12-25',
    ]);
  });
});

describe('isWorkDay', () => {
  it('is Monday to Friday, less the observed holidays', () => {
    expect(isWorkDay('2026-12-11')).toBe(true); // Friday
    expect(isWorkDay('2026-12-12')).toBe(false); // Saturday
    expect(isWorkDay('2026-12-13')).toBe(false); // Sunday
    expect(isWorkDay('2026-07-03')).toBe(false); // observed Independence Day
    expect(isWorkDay('2026-07-04')).toBe(false); // the Saturday itself
    expect(isWorkDay('2027-12-31')).toBe(false); // observed New Year's Day 2028
    expect(isWorkDay('2026-10-12')).toBe(false); // Columbus Day
  });
});

describe('addWorkDays (day 0 is not counted)', () => {
  it('skips the weekend and a holiday Monday after a Friday day 0', () => {
    // Memorial Day 2026 is Monday 25 May.
    expect(addWorkDays('2026-05-22', 5)).toBe('2026-06-01');
    // Martin Luther King Jr. Day 2026 is Monday 19 January.
    expect(addWorkDays('2026-01-16', 5)).toBe('2026-01-26');
  });

  it('skips Christmas and New Year across the turn of the year', () => {
    expect(addWorkDays('2026-12-24', 5)).toBe('2027-01-04');
    expect(addWorkDays('2027-12-23', 5)).toBe('2028-01-03');
  });

  it('counts from a day 0 that is itself a weekend day', () => {
    expect(addWorkDays('2026-12-12', 1)).toBe('2026-12-14');
    expect(addWorkDays('2026-12-11', 0)).toBe('2026-12-11');
  });
});

describe('addCalendarDays and dayDiff', () => {
  it('adds calendar days in UTC, across months and a leap day', () => {
    expect(addCalendarDays('2026-12-11', 30)).toBe('2027-01-10');
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2026-03-07', 2)).toBe('2026-03-09');
  });

  it('counts whole days from one date to another, negative when the second is earlier', () => {
    expect(dayDiff('2026-12-11', '2026-12-26')).toBe(15);
    expect(dayDiff('2026-12-11', '2026-12-10')).toBe(-1);
    expect(dayDiff('2026-12-11', '2026-12-11')).toBe(0);
  });
});
