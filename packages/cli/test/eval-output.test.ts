import { describe, expect, it } from 'vitest';
import { runCli, tempFile } from './helpers.js';

const cases = JSON.stringify([
  {
    id: 'c1',
    label: 'complaint',
    harm: false,
    scenario: 'leak',
    segments: [{ source: 'description', text: 'It leaked.' }],
  },
  {
    id: 'c2',
    label: 'complaint',
    harm: false,
    scenario: 'vague',
    segments: [{ source: 'description', text: 'Something feels off.' }],
  },
  {
    id: 'n1',
    label: 'not_complaint',
    harm: false,
    scenario: 'invoice',
    segments: [{ source: 'description', text: 'It leaked.' }],
  },
]);

describe('nightround eval --summary', () => {
  it('prints only the aggregate lines, with no Missed or False alarm lines', async () => {
    const { file } = await tempFile('cases.json', cases);
    const { out, exitCode } = await runCli(['eval', file, '--summary']);
    expect(out).toContain('Recall 50.0% (1/2)');
    expect(out).toContain('False alarm rate 100.0% (1/1)');
    expect(out).not.toContain('Missed:');
    expect(out).not.toContain('False alarm:');
    expect(exitCode).toBe(0);
  });

  it('omits per-case rows from --json output', async () => {
    const { file } = await tempFile('cases.json', cases);
    const { out } = await runCli(['eval', file, '--json', '--summary']);
    const parsed = JSON.parse(out) as Record<string, unknown>;
    expect(parsed).not.toHaveProperty('rows');
    expect(parsed).toHaveProperty('metrics');
  });
});
