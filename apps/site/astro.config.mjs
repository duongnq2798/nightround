import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

const file = (path) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));
const src = (name) => file(`${name}/src/index.ts`);

export default defineConfig({
  site: 'https://nightround.vercel.app',
  output: 'static',
  compressHTML: true,
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
  vite: {
    resolve: {
      // Exact matches, as in the root vitest.config.ts: the page runs the engine's own sources.
      alias: [
        { find: /^@nightround\/udi$/, replacement: src('udi') },
        { find: /^@nightround\/contract$/, replacement: src('contract') },
        { find: /^@nightround\/screening$/, replacement: src('screening') },
      ],
    },
  },
});
