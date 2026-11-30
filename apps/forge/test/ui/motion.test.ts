import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arrives } from '../../static/app/src/panel/motion';

const html = readFileSync(new URL('../../static/app/panel/index.html', import.meta.url), 'utf8');

describe('arrives (the one motion on the panel)', () => {
  it('keeps the result the panel opened with still, so the first paint is the final layout', () => {
    expect(arrives('2026-11-30T04:05:06.000Z', '2026-11-30T04:05:06.000Z')).toBe(false);
  });
  it('marks a result that arrives while the panel is open', () => {
    expect(arrives('2026-11-30T04:05:06.000Z', '2026-11-30T04:09:00.000Z')).toBe(true);
    expect(arrives(undefined, '2026-11-30T04:09:00.000Z')).toBe(true);
  });
});

describe('nr-arrive in the panel page (UI note budgets)', () => {
  it('moves only opacity and transform', () => {
    const keyframes = /@keyframes nr-arrive \{([\s\S]*?)\n {6}\}/.exec(html)?.[1] ?? '';
    const properties = [...keyframes.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
    expect(properties.length).toBeGreaterThan(0);
    expect(new Set(properties)).toEqual(new Set(['opacity', 'transform']));
  });
  it('is short, uses a custom curve and plays once', () => {
    const rule =
      /\.nr-arrive \{ animation: nr-arrive (\d+)ms (cubic-bezier\([^)]*\))[^;]*; \}/.exec(html);
    expect(rule).not.toBeNull();
    expect(Number(rule?.[1])).toBeLessThanOrEqual(300);
    expect(html).not.toMatch(/infinite/);
  });
  it('does not move at all with reduced motion', () => {
    expect(html).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.nr-arrive \{ animation: none; \}/,
    );
  });
});
