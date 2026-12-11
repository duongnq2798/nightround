import { describe, expect, it } from 'vitest';
import { toView } from '../src/demo/adapter.ts';
import { esc, renderResult } from '../src/demo/render.ts';
import samples from '../src/demo/samples.json' with { type: 'json' };

describe('renderResult', () => {
  it('escapes every character that could open markup', () => {
    expect(esc(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  // Review Focus 2: pasted HTML shows as text.
  it('renders pasted HTML as text', () => {
    const html = renderResult(
      toView({ description: '<img src=x onerror=alert(1)> the pump leaked' }),
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('gives each evidence block one swept mark, and a glyph and a word for every state', () => {
    const s = samples.find((x) => x.seedId === 'corv-o-01');
    if (!s) throw new Error('no main demo sample');
    const view = toView({ summary: s.summary, description: s.description });
    const html = renderResult(view);
    const blocks = view.segments.flatMap((seg) => seg.blocks.filter((b) => b.kind === 'evidence'));
    expect(html.match(/data-sweep/g)?.length).toBe(blocks.length);
    expect(html).toContain('data-result-heading');
    expect(html).toContain('class="ledger"');
    expect(html).toMatch(/tag--harm"><svg[^>]*>.*?<\/svg>Harm</);
  });

  it('labels a negated mention and a hollow mark in words', () => {
    const html = renderResult(
      toView({ description: 'No leak, but the occlusion alarm went off twice.' }),
    );
    expect(html).toContain('<s class="neg">leak</s>');
    expect(html).toMatch(/tag--negated">.*?Negated</);
    expect(html).toMatch(/m--hollow" data-sweep>/);
    expect(html).toMatch(/tag--possible">.*?Possible</);
  });

  it('never prints undefined or null', () => {
    for (const s of samples) {
      const html = renderResult(toView({ summary: s.summary, description: s.description }));
      expect(html).not.toMatch(/undefined|null/);
    }
  });
});
