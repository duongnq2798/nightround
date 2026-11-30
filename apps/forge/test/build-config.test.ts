import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const tsconfig = read('../tsconfig.json');
const pkg = read('../package.json');

describe('build config the Forge bundler depends on', () => {
  it('lets forge deploy compile the functions (its ts-loader reads tsconfig.json; noEmit there means no bundle)', () => {
    expect(tsconfig.compilerOptions.noEmit).toBeUndefined();
  });

  it('still type-checks the functions in npm run build without writing files beside the sources', () => {
    expect(pkg.scripts.build).toMatch(/tsc -p tsconfig\.json --noEmit/);
  });
});
