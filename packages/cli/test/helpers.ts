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

/** Encodes text as UTF-32LE; a leading U+FEFF becomes the BOM FF FE 00 00. */
export function utf32le(text: string): Buffer {
  const codePoints = [...text].map((ch) => ch.codePointAt(0) ?? 0);
  const bytes = Buffer.alloc(codePoints.length * 4);
  for (const [i, codePoint] of codePoints.entries()) bytes.writeUInt32LE(codePoint, i * 4);
  return bytes;
}

export async function tempFile(name: string, content: string) {
  const dir = await mkdtemp(join(tmpdir(), 'nightround-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, name);
  await writeFile(file, content);
  return { dir, file };
}
