import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_FIRST, distDir, files, indexHtml } from './helpers.ts';

describe('built site', () => {
  it('has an English index page', () => {
    expect(existsSync(join(distDir, 'index.html')), BUILD_FIRST).toBe(true);
    expect(indexHtml()).toMatch(/<html lang="en"/);
  });

  it('has a 404 page', () => {
    expect(existsSync(join(distDir, '404.html')), BUILD_FIRST).toBe(true);
  });

  it('self-hosts the three fonts as woff2 and preloads only two', () => {
    const woff2 = files(distDir).filter((f) => f.endsWith('.woff2'));
    expect(woff2.length).toBe(3);
    const preloads =
      indexHtml().match(/<link(?=[^>]*rel="preload")(?=[^>]*as="font")[^>]*>/g) ?? [];
    expect(preloads.length).toBe(2);
    expect(indexHtml()).not.toMatch(/fonts\.(googleapis|gstatic)\.com|fontsource\.org/);
  });
});
