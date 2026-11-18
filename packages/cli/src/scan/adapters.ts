import type { TextSegment } from '@nightround/screening';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { formatPath } from '../format-path.js';
import type { ColumnMap, TicketRecord } from './types.js';

const stripBom = (s: string) => s.replace(/^\u{FEFF}/u, '');

/** A Jira comment cell is `date;author;body`. Only a cell that starts with a date is split. */
const COMMENT_DATE_RE = /^\s*\d{1,4}[/\-. ][A-Za-z0-9]{1,9}[/\-. ]\d{2,4}\b/;

function readRows(content: string): string[][] {
  // csv-parse returns unknown rows; with default options every row is an array of strings.
  return parse(stripBom(content), {
    relax_column_count: true,
    skip_empty_lines: true,
  }) as string[][];
}

const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? '').trim() : '');

export function parseJiraComment(raw: string): Omit<TextSegment, 'source'> | null {
  if (!raw.trim()) return null;
  const parts = raw.split(';');
  if (parts.length >= 3 && COMMENT_DATE_RE.test(parts[0] ?? '')) {
    return {
      at: parts[0]?.trim() ?? '',
      author: parts[1]?.trim() ?? '',
      text: parts.slice(2).join(';').trim(),
    };
  }
  return { text: raw.trim() };
}

export function parseJiraCsv(content: string): TicketRecord[] {
  const [header, ...rows] = readRows(content);
  if (!header) return [];
  const keyIndex = header.indexOf('Issue key');
  if (keyIndex === -1) throw new Error('Not a Jira CSV export: missing "Issue key" column.');
  const summaryIndex = header.indexOf('Summary');
  const descriptionIndex = header.indexOf('Description');
  const resolvedIndex = header.indexOf('Resolved');
  const commentIndexes = header.flatMap((h, i) => (h === 'Comment' ? [i] : []));
  return rows
    .map((row) => {
      const segments: TextSegment[] = [];
      const summary = cell(row, summaryIndex);
      if (summary) segments.push({ source: 'summary', text: summary });
      const description = cell(row, descriptionIndex);
      if (description) segments.push({ source: 'description', text: description });
      for (const [n, index] of commentIndexes.entries()) {
        const comment = parseJiraComment(cell(row, index));
        if (comment) segments.push({ source: `comment:${n + 1}`, ...comment });
      }
      const ticket: TicketRecord = { id: cell(row, keyIndex), segments };
      if (summary) ticket.summary = summary;
      const closedAt = cell(row, resolvedIndex);
      if (closedAt) ticket.closedAt = closedAt;
      return ticket;
    })
    .filter((t) => t.id.length > 0);
}

export function parseColumnMap(spec: string): ColumnMap {
  const map: Partial<ColumnMap> & { text: string[] } = { text: [] };
  for (const pair of spec.split(',')) {
    const [key, ...rest] = pair.split('=');
    const column = rest.join('=').trim();
    if (!key || !column) throw new Error(`Bad --map entry "${pair}". Use key=Column.`);
    const k = key.trim();
    if (k === 'text') map.text.push(column);
    else if (k === 'id' || k === 'summary' || k === 'closed') map[k] = column;
    else throw new Error(`Unknown --map key "${k}". Use id, summary, text or closed.`);
  }
  if (!map.id || map.text.length === 0)
    throw new Error('--map needs at least id=<column> and text=<column>.');
  return map as ColumnMap;
}

export function parseMappedCsv(content: string, map: ColumnMap): TicketRecord[] {
  const [header, ...rows] = readRows(content);
  if (!header) return [];
  const index = (column: string) => {
    const i = header.indexOf(column);
    if (i === -1) throw new Error(`Column "${column}" not found. Columns: ${header.join(', ')}`);
    return i;
  };
  const idIndex = index(map.id);
  const summaryIndex = map.summary ? index(map.summary) : -1;
  const closedIndex = map.closed ? index(map.closed) : -1;
  const textIndexes = map.text.map(index);
  return rows
    .map((row) => {
      const segments: TextSegment[] = [];
      const summary = cell(row, summaryIndex);
      if (summary) segments.push({ source: 'summary', text: summary });
      for (const [n, i] of textIndexes.entries()) {
        const text = cell(row, i);
        if (text) segments.push({ source: n === 0 ? 'description' : `comment:${n}`, text });
      }
      const ticket: TicketRecord = { id: cell(row, idIndex), segments };
      if (summary) ticket.summary = summary;
      const closedAt = cell(row, closedIndex);
      if (closedAt) ticket.closedAt = closedAt;
      return ticket;
    })
    .filter((t) => t.id.length > 0);
}

const JsonTicket = z.object({
  id: z.union([z.string().trim().min(1), z.number()]).transform(String),
  summary: z.string().optional(),
  text: z.string().optional(),
  closedAt: z.string().optional(),
  segments: z
    .array(
      z.object({
        source: z.string().min(1),
        text: z.string(),
        author: z.string().optional(),
        at: z.string().optional(),
      }),
    )
    .optional(),
});

export function parseJsonTickets(content: string): TicketRecord[] {
  const raw: unknown = JSON.parse(stripBom(content));
  if (!Array.isArray(raw)) throw new Error('Expected a JSON array of tickets.');
  const parsed = z.array(JsonTicket).safeParse(raw);
  if (!parsed.success) {
    const [issue, ...more] = parsed.error.issues;
    if (!issue) throw new Error('Invalid ticket data.');
    const at = issue.path.length > 0 ? ` at ${formatPath(issue.path)}` : '';
    const count = more.length > 0 ? ` (and ${more.length} more problems)` : '';
    throw new Error(`Invalid ticket data${at}: ${issue.message}${count}`);
  }
  return parsed.data.map((t) => {
    const segments: TextSegment[] = [...(t.segments ?? [])];
    if (t.summary) segments.unshift({ source: 'summary', text: t.summary });
    if (t.text) segments.push({ source: 'description', text: t.text });
    const seen = new Set<string>();
    for (const { source } of segments) {
      if (seen.has(source)) {
        throw new Error(
          `Ticket "${t.id}": segment source "${source}" is used twice; sources must be unique.`,
        );
      }
      seen.add(source);
    }
    const ticket: TicketRecord = { id: t.id, segments };
    if (t.summary) ticket.summary = t.summary;
    if (t.closedAt) ticket.closedAt = t.closedAt;
    return ticket;
  });
}
