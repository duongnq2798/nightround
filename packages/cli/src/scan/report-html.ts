import { plural } from './scan.js';
import type { ScanFinding, ScanReport } from './types.js';

export const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function card(f: ScanFinding): string {
  const badges = [
    `<span class="badge ${f.verdict}">${escapeHtml(f.verdict)}</span>`,
    f.harmSignal ? '<span class="badge harm">harm signal</span>' : '',
    f.howTo ? '<span class="badge muted">phrased as a how-to</span>' : '',
    ...f.categories.map((c) => `<span class="badge muted">${escapeHtml(c)}</span>`),
  ].join(' ');
  const quotes = f.evidence
    .map(
      (e) =>
        `<blockquote>${escapeHtml(e.quote)}<cite>${escapeHtml(e.source)}${e.author ? ` · ${escapeHtml(e.author)}` : ''}</cite></blockquote>`,
    )
    .join('');
  return `<article><header><strong>${escapeHtml(f.id)}</strong> ${escapeHtml(f.summary ?? '')}<span class="date">${escapeHtml(f.closedAt ?? '')}</span></header><div>${badges}</div>${quotes}</article>`;
}

export function renderHtml(report: ScanReport): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Night round report</title>
<style>
:root{--bg:#fff;--fg:#172b4d;--muted:#626f86;--line:#dcdfe4;--likely:#ae2e24;--possible:#a54800;--harm:#5e4db2}
@media (prefers-color-scheme:dark){:root{--bg:#1d2125;--fg:#dee4ea;--muted:#9fadbc;--line:#38414a;--likely:#fd9891;--possible:#fec57b;--harm:#b8acf6}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;max-width:880px;margin:0 auto;padding:24px 16px}
h1{font-size:22px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 24px}
article{border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin:0 0 12px}
header{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.date{margin-left:auto;color:var(--muted);font-size:13px}
.badge{display:inline-block;border:1px solid var(--line);border-radius:4px;padding:0 6px;font-size:12px;margin:6px 4px 0 0}
.likely{color:var(--likely)}.possible{color:var(--possible)}.harm{color:var(--harm)}.muted{color:var(--muted)}
blockquote{margin:8px 0 0;padding-left:12px;border-left:3px solid var(--line)}cite{display:block;color:var(--muted);font-size:12px;font-style:normal}
footer{color:var(--muted);font-size:13px;margin-top:24px}
</style></head><body>
<h1>Night round report</h1>
<p class="sub">Reviewed ${report.total} ${plural(report.total, 'ticket', 'tickets')} from ${escapeHtml(report.source)} · ${report.flagged} ${plural(report.flagged, 'possible missed complaint', 'possible missed complaints')} · ${report.withHarm} with harm signals</p>
${report.findings.map(card).join('\n') || '<p>No possible missed complaints found.</p>'}
<footer>Generated ${escapeHtml(report.generatedAt)} with Nightround rules ${escapeHtml(report.rulesVersion)} (offline, rules only). Decision support only: a qualified person must evaluate each ticket.</footer>
</body></html>
`;
}
