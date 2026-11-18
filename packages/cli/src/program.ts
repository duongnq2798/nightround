import { Command } from 'commander';
import { registerEval } from './commands/eval.js';
import { registerScan } from './commands/scan.js';
import { registerScreen } from './commands/screen.js';
import { registerUdi } from './commands/udi.js';
import type { Io } from './io.js';
import { CLI_VERSION } from './version.js';

export type { Io } from './io.js';

export function buildProgram(io: Io): Command {
  // exitOverride makes commander throw CommanderError instead of calling process.exit. Subcommands
  // copy these settings when they are created, so set them before registerEval runs.
  const program = new Command()
    .name('nightround')
    .description('Find medical device complaints hiding in support tickets.')
    .version(CLI_VERSION)
    .exitOverride()
    .configureOutput({
      writeOut: (text) => io.out(text),
      writeErr: (text) => io.err(text),
    });
  registerEval(program, io);
  registerUdi(program, io);
  registerScreen(program, io);
  registerScan(program, io);
  return program;
}
