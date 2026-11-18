import { writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { type Command, InvalidArgumentError, Option } from 'commander';
import type { Io } from '../io.js';
import { readTextFile } from '../read-text.js';
import {
  normalizeTickets,
  parseColumnMap,
  parseJiraCsv,
  parseJsonTickets,
  parseMappedCsv,
  plural,
  renderCsv,
  renderHtml,
  scanTickets,
  type TicketRecord,
} from '../scan/index.js';

type Format = 'auto' | 'jira-csv' | 'csv' | 'json';
type Emit = 'html' | 'json' | 'csv';

interface ScanOptions {
  format: Format;
  map?: string;
  out: string;
  emit: Emit[];
}

const isEmit = (s: string): s is Emit => s === 'html' || s === 'json' || s === 'csv';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Parses `html,json,csv`. Every name must be one of the three outputs. */
export function parseEmit(value: string): Emit[] {
  const items = value.split(',').map((s) => s.trim());
  if (!items.every(isEmit)) {
    throw new InvalidArgumentError('must be a comma-separated list of html, json, csv');
  }
  return items;
}

// Windows and macOS file systems are case-insensitive by default.
const CASE_INSENSITIVE = process.platform === 'win32' || process.platform === 'darwin';
const samePath = (a: string, b: string) =>
  CASE_INSENSITIVE ? a.toLowerCase() === b.toLowerCase() : a === b;

function resolveFormat(
  content: string,
  file: string,
  format: Format,
  map?: string,
): Exclude<Format, 'auto'> {
  if (format !== 'auto') return format;
  if (file.toLowerCase().endsWith('.json')) return 'json';
  if (map) return 'csv';
  // Only the header line decides, so a body that mentions "Issue key" does not change the format.
  const header = content.replace(/^\u{FEFF}/u, '').split(/\r?\n/, 1)[0] ?? '';
  const fields = header.split(',').map((f) => f.trim().replace(/^"|"$/g, ''));
  return fields.includes('Issue key') ? 'jira-csv' : 'csv';
}

function load(content: string, file: string, format: Format, map?: string): TicketRecord[] {
  const resolved = resolveFormat(content, file, format, map);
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
    .addOption(
      new Option('--format <format>', 'input format')
        .choices(['auto', 'jira-csv', 'csv', 'json'])
        .default('auto'),
    )
    .option('--map <spec>', 'column mapping for generic CSV: id=,summary=,text=,closed=')
    .option('--out <basename>', 'output path without extension', 'nightround-report')
    .addOption(
      new Option('--emit <list>', 'comma-separated outputs: html, json, csv')
        .argParser(parseEmit)
        .default(['html', 'json', 'csv']),
    )
    .action(async (file: string, opts: ScanOptions) => {
      // Refuse before anything is read or written.
      const targets = opts.emit.map((ext) => resolve(`${opts.out}.${ext}`));
      if (targets.some((target) => samePath(target, resolve(file)))) {
        io.err(`Refusing to overwrite the input file ${file}. Choose another --out.\n`);
        io.setExitCode(1);
        return;
      }
      let content: string;
      try {
        content = await readTextFile(file);
      } catch (error) {
        io.err(`${errorText(error)}\n`);
        io.setExitCode(1);
        return;
      }
      let loaded: TicketRecord[];
      try {
        loaded = load(content, file, opts.format, opts.map);
      } catch (error) {
        // Parse and load errors come from the adapters and do not name the file.
        io.err(`${file}: ${errorText(error)}\n`);
        io.setExitCode(1);
        return;
      }
      const tickets = normalizeTickets(loaded);
      if (tickets.length > 0 && !tickets.some((t) => t.segments.length > 0)) {
        io.err(`No ticket text to screen in ${file}.\n`);
        io.setExitCode(1);
        return;
      }
      const bodyless = tickets.filter((t) =>
        t.segments.every((s) => s.source === 'summary'),
      ).length;
      if (bodyless > 0) {
        io.err(
          `Warning: ${bodyless} of ${tickets.length} ${plural(tickets.length, 'ticket', 'tickets')} ${bodyless === 1 ? 'has' : 'have'} no description or comment text to screen.\n`,
        );
      }
      const report = scanTickets(tickets, basename(file));
      const emit = new Set(opts.emit);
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
        // A UTF-8 byte order mark makes Excel read the file as UTF-8.
        await writeFile(`${opts.out}.csv`, `\u{FEFF}${renderCsv(report)}`);
        written.push(`${opts.out}.csv`);
      }
      const ticketWord = plural(report.total, 'ticket', 'tickets');
      const noun = plural(
        report.flagged,
        'possible missed complaint',
        'possible missed complaints',
      );
      io.out(
        `Reviewed ${report.total} ${ticketWord} · ${report.flagged} ${noun} (${report.withHarm} with harm signals)\n`,
      );
      if (written.length > 0) io.out(`Report: ${written.join(', ')}\n`);
    });
}
