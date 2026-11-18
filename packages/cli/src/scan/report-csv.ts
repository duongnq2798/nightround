import type { ScanReport } from './types.js';

export function csvCell(value: string | number | boolean | undefined): string {
  let s = value === undefined ? '' : String(value);
  if (/^(?:[\t\r]|\s*[=+\-@])/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function renderCsv(report: ScanReport): string {
  const header = [
    'id',
    'summary',
    'closedAt',
    'verdict',
    'score',
    'harmSignal',
    'howTo',
    'categories',
    'evidence1',
    'evidence2',
    'evidence3',
  ];
  const lines = [header.join(',')];
  for (const f of report.findings) {
    lines.push(
      [
        f.id,
        f.summary,
        f.closedAt,
        f.verdict,
        f.score,
        f.harmSignal,
        f.howTo,
        f.categories.join('; '),
        f.evidence[0]?.quote,
        f.evidence[1]?.quote,
        f.evidence[2]?.quote,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
