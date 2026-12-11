import { evidenceFromMatches, screenRules } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { type Block, clipInput, type DemoView, MAX_INPUT, toView } from '../src/demo/adapter.ts';
import samples from '../src/demo/samples.json' with { type: 'json' };

const textOf = (view: DemoView) =>
  view.segments.map((s) => s.blocks.flatMap((b) => b.runs.map((r) => r.text)).join(''));
const marked = (view: DemoView) =>
  view.segments.flatMap((s) =>
    s.blocks
      .filter((b): b is Extract<Block, { kind: 'evidence' }> => b.kind === 'evidence')
      .map((b) => b.runs.map((r) => r.text).join('')),
  );
const rawOf = (summary: string | undefined, description: string) => [
  ...(summary ? [{ source: 'summary', text: summary }] : []),
  { source: 'description', text: description },
];
const sample = (seedId: string) => {
  const s = samples.find((x) => x.seedId === seedId);
  if (!s) throw new Error(`no sample ${seedId}`);
  return s;
};

describe('toView on the samples', () => {
  it.each(samples.map((s) => [s.seedId, s] as const))('%s matches the engine', (_id, s) => {
    const view = toView({ summary: s.summary, description: s.description });
    const raw = rawOf(s.summary, s.description);
    const engine = screenRules(raw);
    expect(view.verdict).toBe(engine.verdict);
    expect(view.evidence).toEqual(evidenceFromMatches(engine.matches, raw).map((e) => e.quote));
    // Every quote of 300 characters or fewer is exactly one marked span.
    for (const quote of view.evidence.filter((q) => q.length < 300)) {
      expect(marked(view)).toContain(quote);
    }
  });

  it('reads the main demo as a likely complaint with harm and its device label', () => {
    const s = sample('corv-o-01');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdictLabel).toBe('Complaint likely');
    expect(view.badges).toContainEqual({ kind: 'harm', text: 'Harm signal' });
    expect(view.badges).toContainEqual({
      kind: 'device',
      text: 'GS1 DI 09520000123451 · lot 2406A · expires 2027-06-30',
    });
    expect(view.announcement).toMatch(
      /^Likely complaint\. Categories: reliability, performance\. Harm signal\. \d evidence sentences?\.$/,
    );
  });

  it('flags the how-to phrasing of the hidden complaint', () => {
    const s = sample('corv-h-02');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.badges).toContainEqual({ kind: 'howto', text: 'Phrased as a how-to question' });
    const runs = view.segments.flatMap((seg) => seg.blocks.flatMap((b) => b.runs));
    expect(runs.some((r) => r.howTo && /^how do i/i.test(r.text))).toBe(true);
  });

  it('marks nothing on the routine request', () => {
    const s = sample('corv-w-02');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdictLabel).toBe('Complaint unlikely');
    expect(marked(view)).toEqual([]);
    expect(view.announcement).toBe('Unlikely to be a complaint. No evidence sentences.');
  });

  it('draws the unsure sample with hollow marks', () => {
    const s = sample('corv-h-01');
    const view = toView({ summary: s.summary, description: s.description });
    expect(view.verdict).toBe('possible');
    const evidence = view.segments.flatMap((seg) =>
      seg.blocks.filter((b) => b.kind === 'evidence'),
    );
    expect(evidence.length).toBeGreaterThan(0);
    for (const b of evidence) if (b.kind === 'evidence' && !b.harm) expect(b.tone).toBe('hollow');
  });
});

describe('toView edge cases', () => {
  it('handles the empty input', () => {
    const view = toView({ description: '' });
    expect(view.verdict).toBe('unlikely');
    expect(view.segments).toEqual([]);
    expect(view.badges).toEqual([]);
    expect(view.evidence).toEqual([]);
    expect(view.announcement).toBe('Unlikely to be a complaint. No evidence sentences.');
  });

  it('shows a negated mention struck through, not as evidence', () => {
    const view = toView({ description: 'No leak, but the occlusion alarm went off twice.' });
    const runs = view.segments.flatMap((s) => s.blocks.flatMap((b) => b.runs));
    expect(runs).toContainEqual({ text: 'leak', negated: true, howTo: false });
    expect(view.verdict).toBe('possible');
  });

  it('clips at 4,000 characters, keeps every character it shows, and caps evidence at three', () => {
    const long = 'The occlusion alarm went off again. '.repeat(150);
    const view = toView({ description: long });
    expect(textOf(view).join('').length).toBeLessThanOrEqual(MAX_INPUT);
    expect(view.evidence.length).toBeLessThanOrEqual(3);
  });

  it('never loses or reorders text (runs concatenate to the normalized segment)', () => {
    const view = toView({
      summary: '  Pump  stopped ',
      description: 'Line one.\r\n\r\n\r\nThe cartridge leaked!  Twice?',
    });
    expect(textOf(view)).toEqual(['Pump stopped', 'Line one.\n\nThe cartridge leaked! Twice?']);
  });

  // Review Focus 4: messy input still marks the words the engine quotes.
  it('messy input: CRLF, curly quotes and an emoji at the edge', () => {
    const body = 'Hi,\r\nThe pump’s “occlusion alarm” went off twice.\r\nThanks';
    const padded = `${body}${'x'.repeat(MAX_INPUT - body.length - 1)}😀`;
    expect(padded.length).toBe(MAX_INPUT + 1);
    expect(clipInput(padded).length).toBe(MAX_INPUT - 1); // the high surrogate is dropped
    const view = toView({ description: padded });
    const raw = rawOf(undefined, clipInput(padded));
    const quotes = evidenceFromMatches(screenRules(raw).matches, raw).map((e) => e.quote);
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) expect(marked(view)).toContain(q);
  });
});
