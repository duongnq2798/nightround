import { extractDeviceIdentifiers } from '@nightround/udi';
import type { Command } from 'commander';
import type { Io } from '../io.js';

export function registerUdi(program: Command, io: Io): void {
  program
    .command('udi')
    .description('Find GS1 and HIBCC UDIs and lot numbers in text')
    .argument('<text...>', 'text to search')
    .option('--json', 'print machine-readable results')
    .action((words: string[], opts: { json?: boolean }) => {
      const result = extractDeviceIdentifiers(words.join(' '));
      if (opts.json) {
        io.out(`${JSON.stringify(result, null, 2)}\n`);
        return;
      }
      if (result.udis.length === 0 && result.lots.length === 0) {
        io.out('No device identifiers found.\n');
        return;
      }
      for (const u of result.udis) {
        const parts = [`${u.issuer.padEnd(4)} di=${u.di}`];
        if (u.lot) parts.push(`lot=${u.lot}`);
        if (u.serial) parts.push(`serial=${u.serial}`);
        if (u.expiry) parts.push(`expiry=${u.expiry}`);
        parts.push(u.valid ? 'valid' : `INVALID (${u.errors.join('; ')})`);
        io.out(`${parts.join('  ')}\n`);
      }
      if (result.lots.length > 0) io.out(`Lots: ${result.lots.join(', ')}\n`);
    });
}
