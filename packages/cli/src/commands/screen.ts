import { readFile } from 'node:fs/promises';
import {
  evidenceFromMatches,
  normalizeSegments,
  RULES_VERSION,
  screenRules,
} from '@nightround/screening';
import type { Command } from 'commander';
import type { Io } from '../io.js';

export function registerScreen(program: Command, io: Io): void {
  program
    .command('screen')
    .description('Screen one ticket for a possible complaint (rules only, offline)')
    .argument('[file]', 'text file holding the ticket')
    .option('--text <text>', 'ticket text')
    .option('--json', 'print machine-readable results')
    .action(async (file: string | undefined, opts: { text?: string; json?: boolean }) => {
      let text = opts.text;
      if (text === undefined && file) {
        try {
          text = await readFile(file, 'utf8');
        } catch (error) {
          io.err(
            `Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}\n`,
          );
          io.setExitCode(1);
          return;
        }
      }
      if (text === undefined) {
        io.err('Pass a file or --text "<ticket text>".\n');
        io.setExitCode(1);
        return;
      }
      const segments = normalizeSegments([{ source: 'description', text }]);
      const result = screenRules(segments);
      const evidence = evidenceFromMatches(result.matches, segments);
      if (opts.json) {
        const { matches: _matches, ...rest } = result;
        io.out(`${JSON.stringify({ ...rest, evidence, rulesVersion: RULES_VERSION }, null, 2)}\n`);
        return;
      }
      const lines = [
        `Verdict: ${result.verdict} (score ${result.score})`,
        `Categories: ${result.categories.join(', ') || 'none'}`,
        `Harm signal: ${result.harmSignal ? 'yes' : 'no'}`,
        `Phrased as a how-to question: ${result.howTo ? 'yes' : 'no'}`,
        ...evidence.map((e) => `  "${e.quote}"`),
        `Rules ${RULES_VERSION}. Decision support only.`,
      ];
      io.out(`${lines.join('\n')}\n`);
    });
}
