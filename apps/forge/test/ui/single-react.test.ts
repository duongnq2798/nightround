import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ConfigEnv, UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../../static/app/vite.config';

// Found live in Task 11: @atlaskit/analytics-next peers on React 18 only, so npm puts React 18.3.1
// at the workspace root while the app's React 19.3.1 sits in apps/forge/node_modules. Atlaskit then
// bundled the root copy, its hooks ran on a React with no renderer, and both pages died on load
// with "Cannot read properties of null (reading 'useContext')". Each React major names its
// internals differently, so the built JS shows which copies it holds.
// Plan 5 (R11): UI Kit's @forge/react renders with react-reconciler 0.29, which needs React 18, so
// the app moved to React 18.3.1, the copy npm already kept at the root.
const REACT_18 = '__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED';
const REACT_19 = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('one React in each Custom UI build', () => {
  for (const ui of ['panel', 'admin', 'queue']) {
    it(`bundles only React 18 in the ${ui}`, () => {
      const dist = fileURLToPath(new URL(`../../static/app/dist/${ui}`, import.meta.url));
      expect(existsSync(dist), 'build the app first: npm run build -w @nightround/forge').toBe(
        true,
      );
      const js = files(dist)
        .filter((file) => file.endsWith('.js'))
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n');
      expect(js).toContain(REACT_18);
      expect(js).not.toContain(REACT_19);
    });

    it(`resolves react and react-dom to one copy in the ${ui} build config`, () => {
      const make = viteConfig as (env: ConfigEnv) => UserConfig;
      const dedupe = make({ mode: ui, command: 'build' }).resolve?.dedupe ?? [];
      expect(dedupe).toEqual(expect.arrayContaining(['react', 'react-dom']));
    });
  }
});

describe('one React for the UI Kit form (R11)', () => {
  it('resolves react from the form and from @forge/react to the same 18.3.1 file', () => {
    const fromForm = createRequire(
      new URL('../../src/frontend/automation-config.jsx', import.meta.url),
    );
    const forgeReact = createRequire(fromForm.resolve('@forge/react'));
    const reconciler = createRequire(forgeReact.resolve('react-reconciler'));
    expect(fromForm.resolve('react')).toBe(forgeReact.resolve('react'));
    expect(reconciler.resolve('react')).toBe(fromForm.resolve('react'));
    expect(fromForm('react/package.json').version).toBe('18.3.1');
  });
});
