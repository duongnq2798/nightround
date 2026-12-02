import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ScanView } from '../../src/api-types';
import type { ScanProgress } from '../../src/ports';
import {
  currentCounts,
  freshMarks,
  MARK_MS,
  markStates,
  STAGGER_MS,
  SWEEP_SURFACE,
  SWEEP_TOKENS,
  staggerMs,
} from '../../static/app/src/queue/sweep';

const scan = (over: Partial<ScanView> = {}): ScanView => ({
  id: 'scan-1',
  seq: 3,
  status: 'running',
  windowDays: 90,
  startedAt: '2026-12-01T14:00:00.000Z',
  finishedAt: null,
  total: 412,
  capped: false,
  reviewed: 50,
  skipped: 0,
  evaluated: 1,
  candidates: 2,
  held: 0,
  llmCalls: 3,
  error: null,
  ...over,
});

const event = (over: Partial<ScanProgress> = {}): ScanProgress => ({
  scanId: 'scan-1',
  seq: 3,
  status: 'running',
  total: 412,
  reviewed: 60,
  evaluated: 1,
  candidates: 3,
  held: 1,
  skipped: 0,
  ...over,
});

describe('the sweep marks (ruling 3)', () => {
  it('draws one mark per request, in scan order, lit only at real finding positions', () => {
    const states = markStates(8, 5, [
      { position: 1, held: false },
      { position: 3, held: true },
    ]);
    expect(states).toEqual([
      'quiet',
      'complaint',
      'quiet',
      'held',
      'quiet',
      'pending',
      'pending',
      'pending',
    ]);
  });

  it('lights a finding even when the saved counters have not reached its position yet', () => {
    expect(markStates(4, 0, [{ position: 2, held: false }])).toEqual([
      'pending',
      'pending',
      'complaint',
      'pending',
    ]);
  });

  it('draws nothing while the total is unknown and ignores positions outside the window', () => {
    expect(markStates(null, 0, [{ position: 0, held: false }])).toEqual([]);
    expect(markStates(2, 2, [{ position: 5, held: false }])).toEqual(['quiet', 'quiet']);
  });

  it('moves only the marks that changed, and none on the first paint', () => {
    const before = markStates(6, 2, []);
    const after = markStates(6, 4, [{ position: 3, held: false }]);
    expect(freshMarks(null, after)).toEqual([]);
    expect(freshMarks(before, after)).toEqual([2, 3]);
    expect(freshMarks(after, after)).toEqual([]);
    expect(freshMarks([], after)).toEqual([]);
  });

  it('keeps every change, stagger included, within 300 ms', () => {
    expect(staggerMs(0, 1)).toBe(0);
    expect(staggerMs(0, 10)).toBe(0);
    expect(staggerMs(9, 10)).toBe(STAGGER_MS);
    expect(staggerMs(40, 50)).toBeLessThanOrEqual(STAGGER_MS);
    expect(MARK_MS + STAGGER_MS).toBeLessThanOrEqual(300);
  });
});

describe('the counts shown while a round runs', () => {
  it('takes skipped from the saved scan and from a live event ahead of it', () => {
    const saved = scan({ reviewed: 50, skipped: 1 });
    expect(currentCounts(saved, null).skipped).toBe(1);
    expect(currentCounts(saved, event({ reviewed: 58, skipped: 2 })).skipped).toBe(2);
  });

  it('takes a newer Realtime event for the same scan over the saved counters', () => {
    expect(currentCounts(scan(), event())).toEqual({
      total: 412,
      reviewed: 60,
      skipped: 0,
      evaluated: 1,
      candidates: 3,
      held: 1,
    });
  });

  it('keeps the saved counters for another scan, an older event or a finished scan', () => {
    const saved = { total: 412, reviewed: 50, skipped: 0, evaluated: 1, candidates: 2, held: 0 };
    expect(currentCounts(scan(), event({ scanId: 'scan-2' }))).toEqual(saved);
    expect(currentCounts(scan(), event({ reviewed: 40 }))).toEqual(saved);
    expect(currentCounts(scan(), null)).toEqual(saved);
    expect(currentCounts(scan({ status: 'done', reviewed: 412 }), event())).toEqual({
      ...saved,
      reviewed: 412,
    });
  });
});

// The sweep's tones against the surface it sits on, from the ADS theme files Jira loads, in both
// themes (as test/ui/meter-contrast.test.ts does for the usage meter). The two highlights must
// stand apart from the surface and from the settled marks (WCAG 1.4.11, 3:1). The pending tone
// must stand apart from the surface, so the strip's extent shows before the round passes.
const tokens = dirname(createRequire(import.meta.url).resolve('@atlaskit/tokens/package.json'));

function theme(name: string): Map<string, string> {
  const css = readFileSync(join(tokens, 'dist/cjs/artifacts/themes', `${name}.js`), 'utf8');
  return new Map(
    [...css.matchAll(/--ds-([a-z0-9-]+):\s*#([0-9a-fA-F]{6})(?![0-9a-fA-F])/g)].map((m) => [
      m[1] as string,
      m[2] as string,
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('sweep tones in both Jira themes', () => {
  for (const name of ['atlassian-light', 'atlassian-dark']) {
    const values = theme(name);
    const hex = (token: string) => {
      const variable = token.replace(/^(color|elevation)\./, '').replaceAll('.', '-');
      const value = values.get(variable);
      expect(value, `--ds-${variable} in ${name}`).toBeDefined();
      return value as string;
    };
    const surface = hex(SWEEP_SURFACE);

    for (const role of ['complaint', 'held'] as const) {
      // Against the settled marks a highlight also differs in height, and a 2px surface gap
      // separates every mark, so 2:1 is the floor there; against the surface it is 3:1.
      it(`sets the ${role} mark apart from the surface (3:1) and the settled marks (2:1) in ${name}`, () => {
        expect(contrast(hex(SWEEP_TOKENS[role]), surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(hex(SWEEP_TOKENS[role]), hex(SWEEP_TOKENS.quiet))).toBeGreaterThanOrEqual(
          2,
        );
      });
    }

    it(`sets the not-yet-reviewed marks apart from the surface in ${name} (3:1)`, () => {
      expect(contrast(hex(SWEEP_TOKENS.pending), surface)).toBeGreaterThanOrEqual(3);
    });

    it(`keeps the settled marks quieter than the ones not yet reviewed in ${name}`, () => {
      expect(contrast(hex(SWEEP_TOKENS.quiet), surface)).toBeLessThan(
        contrast(hex(SWEEP_TOKENS.pending), surface),
      );
    });
  }
});
