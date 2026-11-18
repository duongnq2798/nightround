import { Command } from 'commander';
import { registerEval } from './commands/eval.js';
import type { Io } from './io.js';
import { CLI_VERSION } from './version.js';

export type { Io } from './io.js';

export function buildProgram(io: Io): Command {
  const program = new Command()
    .name('nightround')
    .description('Find medical device complaints hiding in support tickets.')
    .version(CLI_VERSION)
    .configureOutput({ writeOut: io.out, writeErr: io.err });
  registerEval(program, io);
  return program;
}
