import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_FIRST, distDir, indexHtml } from './helpers.ts';

describe('built site', () => {
  it('has an English index page', () => {
    expect(existsSync(join(distDir, 'index.html')), BUILD_FIRST).toBe(true);
    expect(indexHtml()).toMatch(/<html lang="en"/);
  });

  it('has a 404 page', () => {
    expect(existsSync(join(distDir, '404.html')), BUILD_FIRST).toBe(true);
  });
});
