import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli, tempFile } from './helpers.js';

describe('nightround eval input errors', () => {
  it('reports a missing file with exit 1', async () => {
    const { dir } = await tempFile('present.json', '[]');
    const missing = join(dir, 'missing.json');
    const { exitCode, err, out } = await runCli(['eval', missing]);
    expect(exitCode).toBe(1);
    expect(err).toContain(`Cannot read ${missing}`);
    expect(out).toBe('');
  });

  it('reports invalid JSON as invalid JSON, not as an unreadable file', async () => {
    const { file } = await tempFile('cases.json', '[{');
    const { exitCode, err } = await runCli(['eval', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain(`Invalid JSON in ${file}`);
    expect(err).not.toContain('Cannot read');
  });

  it('rejects a JSON file whose top level is not an array', async () => {
    const { file } = await tempFile('cases.json', '{"id": "x"}');
    const { exitCode, err } = await runCli(['eval', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain('Invalid evaluation file');
  });

  it('includes the issue path in schema errors', async () => {
    const bad = JSON.stringify([
      {
        id: 'c1',
        label: 'maybe',
        harm: false,
        scenario: 's',
        segments: [{ source: 'description', text: 'It leaked.' }],
      },
    ]);
    const { file } = await tempFile('cases.json', bad);
    const { exitCode, err } = await runCli(['eval', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain('Invalid evaluation file');
    expect(err).toContain('[0].label: ');
  });
});
