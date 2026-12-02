import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const UIS = ['panel', 'admin', 'queue'];

/** One build per Custom UI resource: `vite build --mode panel` writes dist/panel. */
export default defineConfig(({ mode }) => {
  if (!UIS.includes(mode))
    throw new Error(`Unknown UI "${mode}". Use --mode ${UIS.join(', --mode ')}.`);
  return {
    root: `${here}${mode}`,
    base: './',
    publicDir: `${here}public`,
    plugins: [react()],
    resolve: {
      // One React: @atlaskit/analytics-next peers on React 18 only, so npm keeps React 18 at the
      // workspace root for the hoisted Atlaskit packages. Without this they bundle that copy and
      // their hooks fail on load (test/ui/single-react.test.ts). Resolved from this root, both
      // names reach the app's React 19, which every other Atlaskit package declares support for.
      dedupe: ['react', 'react-dom'],
      // The bundle budget: Statsig never starts in a Forge iframe, so the gate client only ever
      // answers false. src/shared/feature-gates.ts says so without shipping the client.
      alias: [
        {
          find: /^@atlaskit\/feature-gate-js-client\/feature-gates$/,
          replacement: fileURLToPath(new URL('./src/shared/feature-gates.ts', import.meta.url)),
        },
      ],
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      'process.env': '{}',
    },
    build: {
      outDir: `${here}dist/${mode}`,
      emptyOutDir: true,
      chunkSizeWarningLimit: 2000,
    },
  };
});
