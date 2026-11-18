import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLI_VERSION } from '../src/version.js';
import { runCli } from './helpers.js';

// Any call to process.exit fails the test instead of ending the worker.
beforeEach(() => {
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit was called');
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('nightround exit codes through runCli', () => {
  it('exits 1 with a message when eval has no file argument', async () => {
    const { exitCode, err } = await runCli(['eval']);
    expect(exitCode).toBe(1);
    expect(err).toContain("missing required argument 'file'");
    expect(process.exit).not.toHaveBeenCalled();
  });

  it('exits 1 with a message on an unknown option', async () => {
    const { exitCode, err } = await runCli(['eval', '--bogus']);
    expect(exitCode).toBe(1);
    expect(err).toContain("unknown option '--bogus'");
    expect(process.exit).not.toHaveBeenCalled();
  });

  it('prints eval help with the ratio range and exits 0', async () => {
    const { exitCode, out } = await runCli(['eval', '--help']);
    expect(exitCode).toBe(0);
    expect(out).toContain('Usage: nightround eval');
    expect(out.replace(/\s+/g, ' ')).toContain('(0 to 1)');
    expect(process.exit).not.toHaveBeenCalled();
  });

  it('prints the version and exits 0', async () => {
    const { exitCode, out } = await runCli(['--version']);
    expect(exitCode).toBe(0);
    expect(out).toBe(`${CLI_VERSION}\n`);
    expect(process.exit).not.toHaveBeenCalled();
  });
});
