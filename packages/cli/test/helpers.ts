import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  program.exitOverride();
  await program.parseAsync(args, { from: 'user' });
  return { out, err, exitCode };
}

export async function tempFile(name: string, content: string) {
  const dir = await mkdtemp(join(tmpdir(), 'nightround-'));
  const file = join(dir, name);
  await writeFile(file, content);
  return { dir, file };
}
