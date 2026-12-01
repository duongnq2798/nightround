import type { DeterminationRecord, TriageProperty } from '@nightround/contract';
import type { DeviceInfo, FindingRow, LotIndexRow } from '../ports';

/** The Lots tab and the panel's lot line count complaints received in this many days. */
export const LOT_WINDOW_DAYS = 30;

/**
 * The lots a determination puts in the complaint index: the triage's lots and the lots inside its
 * UDIs, one row per lot (a UDI's device identifier wins over a bare lot). The record's day 0 is
 * the day the complaint was received; the outcome stays on the row so a revision to
 * NOT_COMPLAINT replaces the earlier row and stops counting.
 */
export function lotIndexRows(
  record: DeterminationRecord,
  triage: TriageProperty | null,
): LotIndexRow[] {
  if (!triage) return [];
  const byLot = new Map<string, string | null>();
  for (const udi of triage.udis) {
    if (udi.lot && (byLot.get(udi.lot) ?? null) === null) byLot.set(udi.lot, udi.di);
  }
  for (const lot of triage.lots) if (!byLot.has(lot)) byLot.set(lot, null);
  return [...byLot].map(([lot, udiDi]) => ({
    issueKey: record.issueKey,
    lot,
    udiDi,
    categories: record.categories,
    receivedAt: record.dayZero,
    outcome: record.outcome,
  }));
}

export interface LotSummary {
  lot: string;
  udiDi: string | null;
  productName: string | null;
  complaints: number;
  openFindings: number;
  considerCapa: boolean;
  lastReceived: string | null;
}

/** Sorted: considerCapa first, then complaints descending, then lot. */
export function summarizeLots(input: {
  rows: LotIndexRow[];
  findings: FindingRow[];
  threshold: number;
  devices: DeviceInfo;
}): LotSummary[] {
  const complaints = input.rows.filter((row) => row.outcome === 'COMPLAINT');
  const open = input.findings.filter((finding) => finding.status === 'open');
  const lots = [...new Set(complaints.map((row) => row.lot))];
  const summaries = lots.map((lot): LotSummary => {
    const mine = complaints.filter((row) => row.lot === lot);
    const known = input.devices.lots.find((entry) => entry.lot === lot);
    const udiDi = mine.find((row) => row.udiDi)?.udiDi ?? known?.udiDi ?? null;
    const product = input.devices.products.find((p) => p.udiDi === udiDi);
    return {
      lot,
      udiDi,
      productName: known?.productName ?? product?.name ?? null,
      complaints: mine.length,
      openFindings: open.filter((finding) => finding.lots.includes(lot)).length,
      considerCapa: mine.length >= input.threshold,
      lastReceived: mine.reduce<string | null>(
        (latest, row) => (latest === null || row.receivedAt > latest ? row.receivedAt : latest),
        null,
      ),
    };
  });
  return summaries.sort(
    (a, b) =>
      Number(b.considerCapa) - Number(a.considerCapa) ||
      b.complaints - a.complaints ||
      a.lot.localeCompare(b.lot),
  );
}
