import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

function token(name: string): string {
  const value = new RegExp(`(?<![\\w-])${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css)?.[1];
  if (!value) throw new Error(`tokens.css has no hex value for ${name}`);
  return value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio, what it is]
const PAIRS: [string, string, number, string][] = [
  ['--ink', '--paper', 7, 'body text'],
  ['--ink', '--surface', 7, 'body text on cards'],
  ['--ink', '--mark', 7, 'marked evidence text'],
  ['--night-ink', '--night', 7, 'night band body text'],
  ['--ink-muted', '--paper', 4.5, 'secondary text'],
  ['--ink-muted', '--surface', 4.5, 'secondary text on cards'],
  ['--night-muted', '--night', 4.5, 'night band secondary text'],
  ['--accent', '--paper', 4.5, 'links'],
  ['--accent', '--surface', 4.5, 'links on cards'],
  ['--on-accent', '--accent', 4.5, 'primary button text'],
  ['--on-accent', '--accent-strong', 4.5, 'primary button text on hover'],
  ['--danger', '--paper', 4.5, 'harm tag text'],
  ['--danger', '--surface', 4.5, 'harm tag text on cards'],
  ['--border', '--paper', 3, 'control borders'],
  ['--border', '--surface', 3, 'control borders on cards'],
  ['--accent', '--surface', 3, 'focus ring'],
  ['--mark-line', '--paper', 3, 'hollow mark outline'],
  ['--mark-line', '--surface', 3, 'hollow mark outline on cards'],
  ['--mark', '--night', 3, 'focus ring and marks in the night band'],
];

describe('colour tokens', () => {
  it.each(PAIRS)('%s on %s reaches %d:1 (%s)', (fg, bg, min) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(min);
  });
});
