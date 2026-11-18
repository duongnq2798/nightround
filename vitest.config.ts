import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@nightround/udi': src('udi'),
      '@nightround/contract': src('contract'),
      '@nightround/screening': src('screening'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    passWithNoTests: true,
  },
});
