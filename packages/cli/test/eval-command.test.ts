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
    segments: [{ source: 'description', text: 'Invoice please.' }],
  },
]);

describe('nightround eval', () => {
  it('prints metrics and lists misses', async () => {
    const { file } = await tempFile('cases.json', cases);
    const { out, exitCode } = await runCli(['eval', file]);
    expect(out).toContain('Recall 50.0% (1/2)');
    expect(out).toContain('False alarm rate 0.0% (0/1)');
    expect(out).toContain('Missed: c2 (vague)');
    expect(exitCode).toBe(0);
  });

  it('fails when recall is below the threshold', async () => {
    const { file } = await tempFile('cases.json', cases);
    const { exitCode, err } = await runCli(['eval', file, '--min-recall', '0.9']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Recall 50.0% is below 90.0%');
  });

  it('prints JSON with --json', async () => {
    const { file } = await tempFile('cases.json', cases);
    const { out } = await runCli(['eval', file, '--json']);
    expect(JSON.parse(out).metrics.tp).toBe(1);
  });

  it('rejects malformed case files with a clear message', async () => {
    const { file } = await tempFile('cases.json', '[{"id": 1}]');
    const { exitCode, err } = await runCli(['eval', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain('Invalid evaluation file');
  });
});
