import { readFileSync } from 'node:fs';
import { screenRules, type TextSegment } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

interface Case {
  id: string;
  label: 'complaint' | 'not_complaint';
  segments: TextSegment[];
}

const cases: Case[] = JSON.parse(
  readFileSync(new URL('../../../eval/dev/cases.json', import.meta.url), 'utf8'),
);

describe('dev set, rules only', () => {
  it.each(cases.filter((c) => c.label === 'complaint').map((c) => [c.id, c] as const))(
    'flags complaint %s',
    (_id, c) => {
      expect(screenRules(c.segments).verdict).not.toBe('unlikely');
    },
  );

  it.each([['D04'], ['D05'], ['D09']])('leaves routine ticket %s unflagged', (id) => {
    const c = cases.find((x) => x.id === id);
    expect(c && screenRules(c.segments).verdict).toBe('unlikely');
  });

  it.each([['D16'], ['D17'], ['D18']])(
    'leaves a supply count, a price surprise or a website fault (%s) unflagged',
    (id) => {
      const c = cases.find((x) => x.id === id);
      expect(c?.label).toBe('not_complaint');
      expect(c && screenRules(c.segments).verdict).toBe('unlikely');
    },
  );
});
