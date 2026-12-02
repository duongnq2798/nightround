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
      // One React. The app uses React 18.3.1 since Plan 5 (R11): UI Kit's @forge/react renders
      // with react-reconciler 0.29, which needs React 18. The dedupe stays because a second copy,
      // of any version, gives Atlaskit hooks a React with no renderer and the page fails on load
      // (test/ui/single-react.test.ts). Resolved from this root, both names reach one copy.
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
