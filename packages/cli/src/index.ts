#!/usr/bin/env node
import { CommanderError } from 'commander';
import { processIo } from './io.js';
import { buildProgram } from './program.js';

try {
  await buildProgram(processIo).parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError) {
    // Commander has already written its message through processIo.
    process.exitCode = error.exitCode;
  } else {
    processIo.err(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
