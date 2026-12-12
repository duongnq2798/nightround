import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Runs the deploy output mask exactly as the deploy proof does: `sed -E -f scripts/mask-vercel.sed`.
const MASK = fileURLToPath(new URL('../scripts/mask-vercel.sed', import.meta.url));

const hasSed = spawnSync('sed', ['--version']).status === 0;
if (!hasSed) {
  console.warn('mask.test.ts skipped: no sed on this runner');
}
const itWithSed = hasSed ? it : it.skip;

const CASES = [
  // Dashboard paths: the team slug is masked; the project and deployment id stay.
  [
    'Inspect: https://vercel.com/acme-team/nightround-app/AbC123',
    'Inspect: https://vercel.com/<team>/nightround-app/AbC123',
  ],
  [
    '> Inspect: https://vercel.com/acme-team/nightround-app/AbC123',
    '> Inspect: https://vercel.com/<team>/nightround-app/AbC123',
  ],
  ['https://vercel.com/acme-team/', 'https://vercel.com/<team>'],
  ['https://vercel.com/acme-team', 'https://vercel.com/<team>'],
  // Deployment hostnames: every nightround-* host is masked, the production alias is kept.
  [
    'Preview: https://nightround-app-abc123-acme-team.vercel.app',
    'Preview: https://nightround-<team>.vercel.app',
  ],
  [
    'Preview: https://nightround-app-acme-team.vercel.app',
    'Preview: https://nightround-<team>.vercel.app',
  ],
  [
    'Preview: https://nightround-abc123-acme-team.vercel.app',
    'Preview: https://nightround-<team>.vercel.app',
  ],
  [
    'Preview: https://nightround-acmeteam.vercel.app',
    'Preview: https://nightround-<team>.vercel.app',
  ],
  [
    'Preview: https://nightround-acme-team.vercel.app',
    'Preview: https://nightround-<team>.vercel.app',
  ],
  [
    'Production: https://nightround-app.vercel.app',
    'Production: https://nightround-app.vercel.app',
  ],
  [
    'Aliased: https://nightround-app.vercel.app [3s] https://nightround-app-abc123-acme-team.vercel.app',
    'Aliased: https://nightround-app.vercel.app [3s] https://nightround-<team>.vercel.app',
  ],
  // Project links.
  ['Linked to acme-team/nightround-app', 'Linked to <team>/nightround-app'],
  ['Deploying acme-team/nightround-app', 'Deploying <team>/nightround-app'],
  // Scope lines: colon form, bare form and the interactive prompt with a display name.
  ['Scope: acme-team', 'Scope: <team>'],
  ['scope acme-team', 'scope <team>'],
  [
    '? Which scope should contain your project? › Acme Team',
    '? Which scope should contain your project? › <team>',
  ],
  // Logged-in user: only the trailing name after " as " is masked.
  ['Vercel CLI 50.1.0 - logged in as acme-team', 'Vercel CLI 50.1.0 - logged in as <team>'],
  ['Vercel CLI 50.1.0 - Logged In As acme-team', 'Vercel CLI 50.1.0 - Logged In As <team>'],
  ['> Success! Linked as Acme Team', '> Success! Linked as <team>'],
  // Ordinary prose is left alone.
  ['Please check which scope should contain it.', 'Please check which scope should contain it.'],
  ['Use the tool as needed to deploy.', 'Use the tool as needed to deploy.'],
] as const;

describe('deploy output mask (scripts/mask-vercel.sed)', () => {
  itWithSed('masks each sample line to the expected output', () => {
    const input = `${CASES.map(([line]) => line).join('\n')}\n`;
    const result = spawnSync('sed', ['-E', '-f', MASK], { input, encoding: 'utf8' });
    expect(result.status).toBe(0);
    const lines = result.stdout.split('\n');
    CASES.forEach(([, expected], i) => {
      expect(lines[i]).toBe(expected);
    });
  });

  itWithSed('leaves no line containing the made-up account name', () => {
    const input = `${CASES.map(([line]) => line).join('\n')}\n`;
    const result = spawnSync('sed', ['-E', '-f', MASK], { input, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stdout).not.toMatch(/acme/i);
  });
});
