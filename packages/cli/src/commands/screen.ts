import {
  evidenceFromMatches,
  normalizeSegments,
  RULES_VERSION,
  screenRules,
} from '@nightround/screening';
import type { Command } from 'commander';
import type { Io } from '../io.js';
import { readTextFile } from '../read-text.js';

export function registerScreen(program: Command, io: Io): void {
  program
    .command('screen')
    .description('Screen one ticket for a possible complaint (rules only, offline)')
    .argument('[file]', 'UTF-8 or UTF-16 text file, read as one plain-text ticket')
    .option('--text <text>', 'ticket text')
    .option('--json', 'print machine-readable results')
    .action(async (file: string | undefined, opts: { text?: string; json?: boolean }) => {
      if (file !== undefined && opts.text !== undefined) {
        io.err('Pass either a file or --text, not both.\n');
        io.setExitCode(1);
        return;
      }
      let text = opts.text;
      if (file !== undefined) {
        try {
          text = await readTextFile(file);
        } catch (error) {
          io.err(`${error instanceof Error ? error.message : String(error)}\n`);
          io.setExitCode(1);
          return;
        }
      }
      if (text === undefined) {
        io.err('Pass a file or --text "<ticket text>".\n');
        io.setExitCode(1);
        return;
      }
      // The CLI normalizes first so evidence offsets index the same text the rules matched.
      const segments = normalizeSegments([{ source: 'description', text }]);
      if (segments.length === 0) {
        io.err('No ticket text to screen.\n');
        io.setExitCode(1);
        return;
      }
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
