import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runCli, tempFile } from './helpers.js';

// "locked.txt" fails the way Node reports a permission error on Windows: with the resolved path.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const denied = () => {
    const path = resolve('locked.txt');
    return Object.assign(new Error(`EACCES: permission denied, open '${path}'`), {
      code: 'EACCES',
      syscall: 'open',
      path,
    });
  };
  return {
    ...actual,
    readFile: (...args: Parameters<typeof actual.readFile>) =>
      args[0] === 'locked.txt' ? Promise.reject(denied()) : actual.readFile(...args),
  };
});

describe.each(['eval', 'screen', 'scan'])('nightround %s file errors', (command) => {
  const run = async (file: string) => {
    const { dir } = await tempFile('unused.txt', '');
    return runCli(command === 'scan' ? [command, file, '--out', join(dir, 'r')] : [command, file]);
  };

  it('reports a missing file with the path as typed', async () => {
    expect(await run('missing-nightround-input.txt')).toEqual({
      exitCode: 1,
      out: '',
      err: 'Cannot read missing-nightround-input.txt: file not found\n',
    });
  });

  it('reports a directory with the path as typed', async () => {
    expect(await run('packages')).toEqual({
      exitCode: 1,
      out: '',
      err: 'Cannot read packages: is a directory\n',
    });
  });

  it('keeps the system message for any other read error, without the resolved path', async () => {
    expect(await run('locked.txt')).toEqual({
      exitCode: 1,
      out: '',
      err: 'Cannot read locked.txt: EACCES: permission denied\n',
    });
  });
});

describe('nightround scan parse and load errors', () => {
  const scan = async (file: string, ...options: string[]) => {
    const { dir } = await tempFile('unused.txt', '');
    return runCli(['scan', file, '--out', join(dir, 'r'), ...options]);
  };

  it('prefixes an adapter error with the path as typed', async () => {
    const { file } = await tempFile('tickets.json', '{"id":1,"text":"x"}');
    expect(await scan(file)).toEqual({
      exitCode: 1,
      out: '',
      err: `${file}: Expected a JSON array of tickets.\n`,
    });
  });

  it('prefixes a forced Jira format that does not fit', async () => {
    const { file } = await tempFile('notes.csv', 'Id,Subject\n1,x\n');
    expect(await scan(file, '--format', 'jira-csv')).toEqual({
      exitCode: 1,
      out: '',
      err: `${file}: Not a Jira CSV export: missing "Issue key" column.\n`,
    });
  });

  it('prefixes a missing --map', async () => {
    const { file } = await tempFile('x.csv', 'Id,Subject\n1,x\n');
    const result = await scan(file, '--format', 'csv');
    expect(result).toMatchObject({ exitCode: 1, out: '' });
    expect(result.err.startsWith(`${file}: Generic CSV needs --map`)).toBe(true);
  });

  it('keeps a relative path as typed in a parse error', async () => {
    const result = await scan('examples/jira-export-sample.csv', '--format', 'json');
    expect(result).toMatchObject({ exitCode: 1, out: '' });
    expect(result.err).toMatch(/^examples\/jira-export-sample\.csv: .*JSON/);
  });
});
