import { readFile } from 'node:fs/promises';
import { EvalCaseSchema, type EvalMetrics, runEval } from '@nightround/screening';
import { type Command, InvalidArgumentError } from 'commander';
import type { Io } from '../io.js';

const pct = (v: number | null) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Parses a ratio in [0, 1]. Rejects blank, non-numeric, non-finite and out-of-range values. */
export function parseRatio(value: string): number {
  const trimmed = value.trim();
  const ratio = Number(trimmed);
  if (trimmed === '' || !Number.isFinite(ratio) || ratio < 0 || ratio > 1) {
    throw new InvalidArgumentError('must be a number from 0 to 1');
  }
  return ratio;
}

export function formatMetrics(m: EvalMetrics): string {
  return [
    `Cases ${m.total} (${m.complaints} complaints, ${m.nonComplaints} not complaints)`,
    `Recall ${pct(m.recall)} (${m.tp}/${m.complaints})`,
    `False alarm rate ${pct(m.falseAlarmRate)} (${m.fp}/${m.nonComplaints})`,
    `Precision ${pct(m.precision)}`,
    `Recall on harm cases ${pct(m.harmRecall)}`,
  ].join('\n');
}

/** Renders a schema issue path such as `[1].label`; numeric parts become indexes. */
function formatPath(path: ReadonlyArray<PropertyKey>): string {
  let text = '';
  for (const part of path) {
    if (typeof part === 'number') text += `[${part}]`;
    else text += text === '' ? String(part) : `.${String(part)}`;
  }
  return text;
}

interface EvalOptions {
  json?: boolean;
  summary?: boolean;
  minRecall?: number;
  maxFalseAlarm?: number;
}

export function registerEval(program: Command, io: Io): void {
  program
    .command('eval')
    .description('Measure the screening engine (rules only) on a labeled case file')
    .argument('<file>', 'JSON array of evaluation cases')
    .option('--json', 'print machine-readable results')
    .option('--summary', 'print aggregate metrics only, without per-case lines')
    .option('--min-recall <ratio>', 'exit with code 1 if recall is lower (0 to 1)', parseRatio)
    .option(
      '--max-false-alarm <ratio>',
      'exit with code 1 if the false alarm rate is higher (0 to 1)',
      parseRatio,
    )
    .action(async (file: string, opts: EvalOptions) => {
      let text: string;
      try {
        text = await readFile(file, 'utf8');
      } catch (error) {
        io.err(`Cannot read ${file}: ${errorText(error)}\n`);
        io.setExitCode(1);
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch (error) {
        io.err(`Invalid JSON in ${file}: ${errorText(error)}\n`);
        io.setExitCode(1);
        return;
      }
      const parsed = EvalCaseSchema.array().safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const where = issue && issue.path.length > 0 ? `${formatPath(issue.path)}: ` : '';
        io.err(`Invalid evaluation file ${file}: ${where}${issue?.message ?? 'unknown error'}\n`);
        io.setExitCode(1);
        return;
      }
      const { rows, metrics } = await runEval(parsed.data);
      if (opts.json) {
        const body = opts.summary ? { metrics } : { metrics, rows };
        io.out(`${JSON.stringify(body, null, 2)}\n`);
      } else {
        io.out(`${formatMetrics(metrics)}\n`);
        if (!opts.summary) {
          for (const r of rows.filter((x) => x.label === 'complaint' && !x.flagged)) {
            io.out(`Missed: ${r.id} (${r.scenario})\n`);
          }
          for (const r of rows.filter((x) => x.label === 'not_complaint' && x.flagged)) {
            io.out(`False alarm: ${r.id} (${r.scenario})\n`);
          }
        }
      }
      // A gate whose metric cannot be measured fails closed rather than passing silently.
      if (opts.minRecall !== undefined) {
        if (metrics.recall === null) {
          io.err('Cannot check --min-recall: no complaint cases to measure\n');
          io.setExitCode(1);
        } else if (metrics.recall < opts.minRecall) {
          io.err(`Recall ${pct(metrics.recall)} is below ${pct(opts.minRecall)}\n`);
          io.setExitCode(1);
        }
      }
      if (opts.maxFalseAlarm !== undefined) {
        if (metrics.falseAlarmRate === null) {
          io.err('Cannot check --max-false-alarm: no not_complaint cases to measure\n');
          io.setExitCode(1);
        } else if (metrics.falseAlarmRate > opts.maxFalseAlarm) {
          io.err(
            `False alarm rate ${pct(metrics.falseAlarmRate)} is above ${pct(opts.maxFalseAlarm)}\n`,
          );
          io.setExitCode(1);
        }
      }
    });
}
