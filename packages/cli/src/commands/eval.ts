import { readFile } from 'node:fs/promises';
import { EvalCaseSchema, type EvalMetrics, runEval } from '@nightround/screening';
import type { Command } from 'commander';
import type { Io } from '../io.js';

const pct = (v: number | null) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);

export function formatMetrics(m: EvalMetrics): string {
  return [
    `Cases ${m.total} (${m.complaints} complaints, ${m.nonComplaints} not complaints)`,
    `Recall ${pct(m.recall)} (${m.tp}/${m.complaints})`,
    `False alarm rate ${pct(m.falseAlarmRate)} (${m.fp}/${m.nonComplaints})`,
    `Precision ${pct(m.precision)}`,
    `Recall on harm cases ${pct(m.harmRecall)}`,
  ].join('\n');
}

export function registerEval(program: Command, io: Io): void {
  program
    .command('eval')
    .description('Measure the screening engine (rules only) on a labeled case file')
    .argument('<file>', 'JSON array of evaluation cases')
    .option('--json', 'print machine-readable results')
    .option('--min-recall <ratio>', 'exit with code 1 if recall is lower', Number)
    .option(
      '--max-false-alarm <ratio>',
      'exit with code 1 if the false alarm rate is higher',
      Number,
    )
    .action(
      async (
        file: string,
        opts: { json?: boolean; minRecall?: number; maxFalseAlarm?: number },
      ) => {
        let raw: unknown;
        try {
          raw = JSON.parse(await readFile(file, 'utf8'));
        } catch (error) {
          io.err(
            `Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}\n`,
          );
          io.setExitCode(1);
          return;
        }
        const parsed = EvalCaseSchema.array().safeParse(raw);
        if (!parsed.success) {
          io.err(
            `Invalid evaluation file ${file}: ${parsed.error.issues[0]?.message ?? 'unknown error'}\n`,
          );
          io.setExitCode(1);
          return;
        }
        const { rows, metrics } = await runEval(parsed.data);
        if (opts.json) {
          io.out(`${JSON.stringify({ metrics, rows }, null, 2)}\n`);
        } else {
          io.out(`${formatMetrics(metrics)}\n`);
          for (const r of rows.filter((x) => x.label === 'complaint' && !x.flagged)) {
            io.out(`Missed: ${r.id} (${r.scenario})\n`);
          }
          for (const r of rows.filter((x) => x.label === 'not_complaint' && x.flagged)) {
            io.out(`False alarm: ${r.id} (${r.scenario})\n`);
          }
        }
        if (opts.minRecall !== undefined && (metrics.recall ?? 0) < opts.minRecall) {
          io.err(`Recall ${pct(metrics.recall)} is below ${pct(opts.minRecall)}\n`);
          io.setExitCode(1);
        }
        if (
          opts.maxFalseAlarm !== undefined &&
          (metrics.falseAlarmRate ?? 0) > opts.maxFalseAlarm
        ) {
          io.err(
            `False alarm rate ${pct(metrics.falseAlarmRate)} is above ${pct(opts.maxFalseAlarm)}\n`,
          );
          io.setExitCode(1);
        }
      },
    );
}
