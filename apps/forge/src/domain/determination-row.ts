import { type DeterminationRecord, DeterminationRecordSchema } from '@nightround/contract';

/** Spec §4.2 `determination` columns, in insert order. */
export const DETERMINATION_COLUMNS = [
  'id',
  'issue_key',
  'outcome',
  'allegation_quote',
  'categories',
  'ae_death',
  'ae_serious_injury',
  'ae_malfunction',
  'day_zero',
  'day_zero_source',
  'rationale',
  'reportability_flag',
  'path',
  'triage_mode',
  'decided_by',
  'decided_at',
  'supersedes_id',
  'hash',
] as const;

export type DeterminationRow = Record<
  (typeof DETERMINATION_COLUMNS)[number],
  string | number | null
>;

/** Dates and times are stored as text, so the record (and its hash) survives the round trip. */
export function toRow(record: DeterminationRecord, hash: string): DeterminationRow {
  return {
    id: record.id,
    issue_key: record.issueKey,
    outcome: record.outcome,
    allegation_quote: record.allegationQuote,
    categories: JSON.stringify(record.categories),
    ae_death: record.ae.death,
    ae_serious_injury: record.ae.seriousInjury,
    ae_malfunction: record.ae.malfunction,
    day_zero: record.dayZero,
    day_zero_source: record.dayZeroSource,
    rationale: record.rationale,
    reportability_flag: record.reportabilityFlag ? 1 : 0,
    path: record.path,
    triage_mode: record.triageMode,
    decided_by: record.decidedBy,
    decided_at: record.decidedAt,
    supersedes_id: record.supersedesId,
    hash,
  };
}

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
const flag = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true';

export function fromRow(row: Record<string, unknown>): DeterminationRecord {
  return DeterminationRecordSchema.parse({
    id: String(row.id),
    issueKey: String(row.issue_key),
    outcome: row.outcome,
    allegationQuote: text(row.allegation_quote),
    categories: JSON.parse(String(row.categories)),
    ae: {
      death: row.ae_death,
      seriousInjury: row.ae_serious_injury,
      malfunction: row.ae_malfunction,
    },
    dayZero: String(row.day_zero),
    dayZeroSource: String(row.day_zero_source),
    rationale: text(row.rationale),
    reportabilityFlag: flag(row.reportability_flag),
    path: row.path,
    triageMode: row.triage_mode,
    decidedBy: String(row.decided_by),
    decidedAt: String(row.decided_at),
    supersedesId: text(row.supersedes_id),
  });
}
