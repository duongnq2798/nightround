import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { meterTokens } from '../../static/app/src/admin/admin-labels';

// Found live in Task 11: the near-limit fill (warning bold, a light yellow) sat on its warning
// track at 1.44:1 in the light theme, so the bar showed no level at all. The text beside the meter
// carries the figures, but the fill must still stand apart from its track and the page: 3:1
// (WCAG 1.4.11), read from the ADS theme files Jira loads, in both themes.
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

describe('usage meter colours in both Jira themes', () => {
  for (const name of ['atlassian-light', 'atlassian-dark']) {
    const values = theme(name);
    const hex = (variable: string) => {
      const value = values.get(variable);
      expect(value, `--ds-${variable} in ${name}`).toBeDefined();
      return value as string;
    };
    const variable = (token: string) => token.replace(/^color\./, '').replaceAll('.', '-');
    for (const level of ['ok', 'near', 'reached'] as const) {
      it(`sets the ${level} fill apart from its track and the page in ${name} (3:1)`, () => {
        const { fill, track } = meterTokens(level);
        expect(contrast(hex(variable(fill)), hex(variable(track)))).toBeGreaterThanOrEqual(3);
        expect(contrast(hex(variable(fill)), hex('surface'))).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
