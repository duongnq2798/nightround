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
    for (const queue of Object.values(QUEUES)) {
      expect(manifest).toContain(`queue: ${queue}\n`);
    }
  });

  it('wires the Night round queue page, its resolver, the scan consumer and the resource', () => {
    expect(manifest).toContain(
      [
        '  jiraServiceManagement:queuePage:',
        '    - key: nightround-queue',
        '      resource: queue',
        '      resolver:',
        '        function: queue-resolver-fn',
        '      title: Night round',
        '      icon: resource:queue;icon.svg',
      ].join('\n'),
    );
    expect(manifest).toContain(
      [
        '    - key: scan-consumer',
        `      queue: ${QUEUES.scan}`,
        '      function: scan-consumer-fn',
      ].join('\n'),
    );
    expect(manifest).toContain(
      [
        '    - key: scan-consumer-fn',
        '      handler: index.scanConsumer',
        // R2: a run works 600 s of its 900 s, then hands the rest to the next part.
        '      timeoutSeconds: 900',
      ].join('\n'),
    );
    expect(manifest).toContain(
      '    - key: queue-resolver-fn\n      handler: index.queueResolver\n',
    );
    expect(manifest).toContain('  - key: queue\n    path: static/app/dist/queue\n');
    for (const name of [
      'getNightRound',
      'getFindings',
      'startScan',
      'reopen',
      'dismiss',
      'exportCsv',
      'getLots',
    ]) {
      expect(source('handlers/queue-resolver')).toContain(`resolver.define('${name}'`);
    }
  });

  it('runs personal data daily, with the scope, the function and the trigger (spec 2026-12-11)', () => {
    expect(manifest).toContain('    - report:personal-data\n');
    expect(manifest).toContain(
      [
        '  scheduledTrigger:',
        '    - key: personal-data-daily',
        '      function: personal-data-fn',
        '      interval: day',
      ].join('\n'),
    );
    // Fix round B1: 15 minutes; the run starts no new erasure work after 10 (ERASURE_BUDGET_MS).
    expect(manifest).toContain(
      '    - key: personal-data-fn\n      handler: index.personalDataTrigger\n      timeoutSeconds: 900\n',
    );
    // One scheduled trigger only; the 7-day report cycle is kept in KVS, not by the trigger.
    expect(manifest.match(/interval:/g)).toHaveLength(1);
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
    const scopes = [...manifest.matchAll(/- ((?:read|write|manage|storage|report):[\w:-]+)/g)].map(
      (m) => m[1],
    );
    // Plan 4: project create and delete (R13), the Assets device registry (R15) and its workspace.
    expect(scopes.sort()).toEqual([
      'manage:jira-configuration',
      'manage:jira-project',
      'read:cmdb-attribute:jira',
      'read:cmdb-icon:jira',
      'read:cmdb-object:jira',
      'read:cmdb-schema:jira',
      'read:cmdb-type:jira',
      'read:jira-user',
      'read:jira-work',
      'read:servicedesk-request',
      // Spec 2026-12-11: the weekly personal data report.
      'report:personal-data',
      'storage:app',
      'write:cmdb-attribute:jira',
      'write:cmdb-object:jira',
      'write:cmdb-schema:jira',
      'write:cmdb-type:jira',
      'write:jira-work',
    ]);
  });
});
