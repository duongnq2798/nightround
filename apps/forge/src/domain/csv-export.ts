import { csvCell } from '@nightround/contract';
import type { FindingView } from '../api-types';
import type { ScanRow } from '../ports';

export const CSV_COLUMNS = [
  'scan',
  'key',
  'summary',
  'resolved',
  'verdict',
  'score',
  'harm',
  'categories',
  'lots',
  'quote',
  'quote_source',
  'mode',
  'status',
  'handled_by',
  'reason',
  'handled_at',
] as const;

/** The findings the caller may see, as CSV; every cell goes through csvCell (formula injection). */
export function findingsCsv(scan: ScanRow, rows: FindingView[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const row of rows) {
    const handled = row.status !== 'open';
    lines.push(
      [
        scan.seq,
        row.issueKey,
        row.summary,
        row.resolvedAt ?? '',
        row.verdict,
        row.score,
        row.harmSignal ? 'yes' : 'no',
        row.categories.join('; '),
        row.lots.join('; '),
        row.quote ?? '',
        row.quoteSource ?? '',
        row.mode,
        row.status,
        handled ? (row.actorName ?? '') : '',
        handled ? (row.reason ?? '') : '',
        handled ? row.updatedAt : '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
