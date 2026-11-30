import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const file = (path: string) => fileURLToPath(new URL(`./packages/${path}`, import.meta.url));
const src = (name: string) => file(`${name}/src/index.ts`);

export default defineConfig({
  resolve: {
    // Exact matches: a plain string alias would also rewrite the "@nightround/contract/hash" subpath.
    alias: [
      { find: /^@nightround\/udi$/, replacement: src('udi') },
      { find: /^@nightround\/contract$/, replacement: src('contract') },
      { find: /^@nightround\/contract\/hash$/, replacement: file('contract/src/hash.ts') },
      { find: /^@nightround\/screening$/, replacement: src('screening') },
    ],
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    passWithNoTests: true,
  },
});
