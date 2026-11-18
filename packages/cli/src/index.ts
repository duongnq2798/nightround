#!/usr/bin/env node
import { processIo } from './io.js';
import { buildProgram } from './program.js';

await buildProgram(processIo).parseAsync(process.argv);
