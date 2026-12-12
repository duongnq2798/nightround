import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from '../../forge/fixtures/corvane/hand-written.json' with { type: 'json' };
import { pickSamples } from '../scripts/pick-samples.ts';

const committed = JSON.parse(
  readFileSync(new URL('../src/demo/samples.json', import.meta.url), 'utf8'),
) as unknown;

describe('pickSamples', () => {
  it('matches the committed samples.json (run `npm run samples -w @nightround/site` after a rules change)', () => {
    expect(pickSamples(fixture)).toEqual(committed);
  });

  it('picks the main demo, the how-to complaint, the refund request and the first unsure hidden complaint', () => {
    expect(pickSamples(fixture).map((s) => s.seedId)).toEqual([
      'corv-o-01',
      'corv-h-02',
      'corv-w-02',
      'corv-h-01',
    ]);
  });

  it('takes every sample verbatim from the fixture', () => {
    for (const sample of pickSamples(fixture)) {
      const ticket = fixture.find((t) => t.seedId === sample.seedId);
      expect(ticket?.summary).toBe(sample.summary);
      expect(ticket?.description).toBe(sample.description);
    }
  });

  it('falls back to the first trap when every hidden complaint scores likely', () => {
    const likelyOnly = fixture.filter(
      (t) => t.role !== 'hidden-complaint' || ['corv-h-02', 'corv-h-03'].includes(t.seedId),
    );
    const fourth = pickSamples(likelyOnly)[3];
    expect(fourth?.seedId).toBe('corv-t-01');
    expect(fourth?.label).toBe('Trap');
  });

  it('fails loudly when the fixture loses the main demo', () => {
    expect(() => pickSamples(fixture.filter((t) => t.role !== 'main-demo'))).toThrow(/main-demo/);
  });
});
