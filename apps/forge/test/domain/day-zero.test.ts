import { describe, expect, it } from 'vitest';
import { sourceLabel, suggestDayZero } from '../../src/domain/day-zero';

const created = '2026-11-30T09:15:00.000+0700';

describe('suggestDayZero (spec §6.1)', () => {
  it('suggests the earliest earlier date the ticket mentions, with its source', () => {
    const segments = [
      { source: 'description', text: 'It has been failing since Nov 20, 2026.' },
      { source: 'comment:10023', text: 'Actually it started on 14 November 2026.' },
    ];
    expect(suggestDayZero(segments, created)).toEqual({
      date: '2026-11-14',
      source: 'Mentioned in comment 10023',
    });
  });
  it('reads ISO dates and ignores later, impossible and very old dates', () => {
    const segments = [
      {
        source: 'description',
        text: 'Order 2026-12-01, 31 February 2026, 2025-06-01, then 2026-11-28 it broke.',
      },
    ];
    expect(suggestDayZero(segments, created)).toEqual({
      date: '2026-11-28',
      source: 'Mentioned in the description',
    });
  });
  it('returns null when the ticket names no earlier date', () => {
    expect(suggestDayZero([{ source: 'summary', text: 'Pump alarm' }], created)).toBeNull();
  });
});

describe('sourceLabel', () => {
  it('names each kind of source', () => {
    expect(sourceLabel('summary')).toBe('the summary');
    expect(sourceLabel('description')).toBe('the description');
    expect(sourceLabel('comment:7')).toBe('comment 7');
  });
});
