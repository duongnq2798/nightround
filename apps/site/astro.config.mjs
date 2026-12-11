import { fileURLToPath } from 'node:url';
import { defineConfig, fontProviders } from 'astro/config';
import { SITE_URL } from './src/data/links.ts';

const file = (path) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));
const src = (name) => file(`${name}/src/index.ts`);

export default defineConfig({
  site: SITE_URL,
  output: 'static',
  compressHTML: true,
  devToolbar: { enabled: false },
  build: { inlineStylesheets: 'always' },
  // Self-hosted latin subsets with Astro's metric-matched fallbacks. `optional` never swaps a font
  // in late, so text cannot shift (CLS 0).
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Newsreader',
      cssVariable: '--font-proclaim',
      display: 'optional',
      fallbacks: ['Georgia', 'serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/newsreader-latin-wght-normal.woff2'],
            weight: '200 800',
            style: 'normal',
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-interface',
      display: 'optional',
      fallbacks: ['Arial', 'sans-serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/inter-latin-wght-normal.woff2'],
            weight: '100 900',
            style: 'normal',
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-ledger',
      display: 'optional',
      fallbacks: ['Courier New', 'monospace'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/jetbrains-mono-latin-wght-normal.woff2'],
            weight: '100 800',
            style: 'normal',
          },
        ],
      },
    },
  ],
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
