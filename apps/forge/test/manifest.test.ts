import { readFileSync } from 'node:fs';
import { PROPERTY_KEYS } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { GATE_ERROR_MESSAGE } from '../src/domain/copy';
import { GATE_MODULE_KEY } from '../src/domain/gate';
import { QUEUES } from '../src/keys';

const app = new URL('../', import.meta.url);
const manifest = readFileSync(new URL('manifest.yml', app), 'utf8').replace(/\r\n/g, '\n');
const source = (file: string) => readFileSync(new URL(`src/${file}.ts`, app), 'utf8');

describe('manifest.yml', () => {
  it('declares the gate the code attaches, with the text the code looks for', () => {
    expect(manifest).toContain(`- key: ${GATE_MODULE_KEY}\n`);
    expect(manifest).toContain(`errorMessage: "${GATE_ERROR_MESSAGE}"`);
    expect(manifest).toContain(
      `expression: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['${PROPERTY_KEYS.determination}']?.outcome ?? '')"`,
    );
  });

  it('declares the queues the code pushes to', () => {
    // Plan 4 Task 4 adds the scan consumer and its function; until then only the code side exists.
    const declaredLater: string[] = [QUEUES.scan];
    for (const queue of Object.values(QUEUES)) {
      if (declaredLater.includes(queue)) continue;
      expect(manifest).toContain(`queue: ${queue}\n`);
    }
  });

  it('points every function at a handler its file exports', () => {
    const handlers = [...manifest.matchAll(/handler: ([\w-]+)\.(\w+)/g)];
    expect(handlers.length).toBeGreaterThanOrEqual(6);
    for (const [, file = '', name = ''] of handlers) {
      expect(source(file), `${file}.${name}`).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it('defines every function a module names', () => {
    const defined = new Set(
      [...manifest.matchAll(/- key: ([\w-]+)\n\s+handler:/g)].map((m) => m[1]),
    );
    const used = [...manifest.matchAll(/function: ([\w-]+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const key of used) expect(defined.has(key), key).toBe(true);
  });

  it('ignores the app’s own events and asks for no egress and no extra scope', () => {
    expect(manifest.match(/ignoreSelf: true/g)).toHaveLength(3);
    expect(manifest).not.toContain('external:');
    const scopes = [...manifest.matchAll(/- ((?:read|write|manage|storage):[\w:-]+)/g)].map(
      (m) => m[1],
    );
    expect(scopes.sort()).toEqual([
      'manage:jira-configuration',
      'read:jira-user',
      'read:jira-work',
      'storage:app',
      'write:jira-work',
    ]);
  });
});
