import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Command } from 'commander';
import type { Io } from '../io.js';
import {
  parseColumnMap,
  parseJiraCsv,
  parseJsonTickets,
  parseMappedCsv,
  renderCsv,
  renderHtml,
  scanTickets,
  type TicketRecord,
} from '../scan/index.js';

type Format = 'auto' | 'jira-csv' | 'csv' | 'json';

function load(content: string, file: string, format: Format, map?: string): TicketRecord[] {
  const resolved: Format =
    format !== 'auto'
      ? format
      : file.toLowerCase().endsWith('.json')
        ? 'json'
        : content.includes('Issue key')
          ? 'jira-csv'
          : 'csv';
  if (resolved === 'json') return parseJsonTickets(content);
  if (resolved === 'jira-csv') return parseJiraCsv(content);
  if (!map)
    throw new Error(
      'Generic CSV needs --map, for example --map "id=Id,summary=Subject,text=Description,closed=Solved at".',
    );
  return parseMappedCsv(content, parseColumnMap(map));
}

export function registerScan(program: Command, io: Io): void {
  program
    .command('scan')
    .description(
      'Run a Night round over a help desk export and report possible missed complaints (rules only, offline)',
    )
    .argument('<file>', 'Jira CSV export, any CSV with --map, or JSON')
    .option('--format <format>', 'auto, jira-csv, csv or json', 'auto')
    .option('--map <spec>', 'column mapping for generic CSV: id=,summary=,text=,closed=')
    .option('--out <basename>', 'output path without extension', 'nightround-report')
    .option('--emit <list>', 'comma-separated outputs: html, json, csv', 'html,json,csv')
    .action(
      async (file: string, opts: { format: Format; map?: string; out: string; emit: string }) => {
        let tickets: TicketRecord[];
        try {
          tickets = load(await readFile(file, 'utf8'), file, opts.format, opts.map);
        } catch (error) {
          io.err(`${error instanceof Error ? error.message : String(error)}\n`);
          io.setExitCode(1);
          return;
        }
        const report = scanTickets(tickets, basename(file));
        const emit = new Set(opts.emit.split(',').map((s) => s.trim()));
        const written: string[] = [];
        if (emit.has('html')) {
          await writeFile(`${opts.out}.html`, renderHtml(report));
          written.push(`${opts.out}.html`);
        }
        if (emit.has('json')) {
          await writeFile(`${opts.out}.json`, `${JSON.stringify(report, null, 2)}\n`);
          written.push(`${opts.out}.json`);
        }
        if (emit.has('csv')) {
          await writeFile(`${opts.out}.csv`, renderCsv(report));
          written.push(`${opts.out}.csv`);
        }
        // Renamed from the brief's `tickets`, which clashed with the `let tickets` above in this scope.
        const ticketWord = report.total === 1 ? 'ticket' : 'tickets';
        const noun =
          report.flagged === 1 ? 'possible missed complaint' : 'possible missed complaints';
        io.out(
          `Reviewed ${report.total} ${ticketWord} · ${report.flagged} ${noun} (${report.withHarm} with harm signals)\n`,
        );
        if (written.length > 0) io.out(`Report: ${written.join(', ')}\n`);
      },
    );
}
