import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CommanderError } from 'commander';
import { onTestFinished } from 'vitest';
import { buildProgram } from '../src/program.js';

export async function runCli(args: string[]) {
  let out = '';
  let err = '';
  let exitCode = 0;
  const program = buildProgram({
    out: (t) => {
      out += t;
    },
    err: (t) => {
      err += t;
    },
    setExitCode: (c) => {
      exitCode = c;
    },
  });
  try {
    await program.parseAsync(args, { from: 'user' });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    exitCode = error.exitCode;
  }
  return { out, err, exitCode };
}

export async function tempFile(name: string, content: string) {
  const dir = await mkdtemp(join(tmpdir(), 'nightround-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, name);
  await writeFile(file, content);
  return { dir, file };
}
