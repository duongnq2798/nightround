import { describe, expect, it } from 'vitest';
import { REVIEWER_REQUIRED } from '../../src/domain/copy';
import {
  buildDecision,
  DECISION_ERRORS,
  decisionError,
  ReportabilityInputSchema,
} from '../../src/domain/reportability';
import { fromRow, REPORTABILITY_COLUMNS, toRow } from '../../src/domain/reportability-row';
import { record } from '../factories';

const parse = (value: unknown) => ReportabilityInputSchema.safeParse(value);
const messages = (value: unknown) => {
  const parsed = parse(value);
  return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
};
const base = { determinationId: 'rec-1', regime: 'FDA' };

describe('ReportabilityInputSchema: outcome-specific fields', () => {
  it('needs the report date for REPORTED, with an optional reference of at most 100 characters', () => {
    expect(messages({ ...base, outcome: 'REPORTED' })).toEqual([DECISION_ERRORS.reportedOn]);
    expect(messages({ ...base, outcome: 'REPORTED', reportedOn: '30/11/2026' })).toEqual([
      DECISION_ERRORS.reportedOn,
    ]);
    expect(parse({ ...base, outcome: 'REPORTED', reportedOn: '2026-11-30' }).success).toBe(true);
    expect(
      parse({ ...base, outcome: 'REPORTED', reportedOn: '2026-11-30', reference: 'x'.repeat(100) })
        .success,
    ).toBe(true);
    expect(
      messages({
        ...base,
        outcome: 'REPORTED',
        reportedOn: '2026-11-30',
        reference: 'x'.repeat(101),
      }),
    ).toEqual([DECISION_ERRORS.reference]);
  });

  it('needs a rationale of at most 1,000 characters for NOT_REPORTABLE', () => {
    expect(messages({ ...base, outcome: 'NOT_REPORTABLE' })).toEqual([DECISION_ERRORS.rationale]);
    expect(messages({ ...base, outcome: 'NOT_REPORTABLE', rationale: '   ' })).toEqual([
      DECISION_ERRORS.rationale,
    ]);
    expect(parse({ ...base, outcome: 'NOT_REPORTABLE', rationale: 'y'.repeat(1000) }).success).toBe(
      true,
    );
    expect(messages({ ...base, outcome: 'NOT_REPORTABLE', rationale: 'y'.repeat(1001) })).toEqual([
      DECISION_ERRORS.rationaleLength,
    ]);
  });

  it('takes NOT_APPLICABLE with or without a rationale', () => {
    expect(parse({ ...base, outcome: 'NOT_APPLICABLE' }).success).toBe(true);
    expect(
      parse({ ...base, outcome: 'NOT_APPLICABLE', rationale: 'Not sold in the EU.' }).success,
    ).toBe(true);
  });

  it('refuses an unknown regime or outcome in plain words', () => {
    expect(messages({ ...base, regime: 'TGA', outcome: 'NOT_APPLICABLE' })).toEqual([
      DECISION_ERRORS.regime,
    ]);
    expect(messages({ ...base, outcome: 'MAYBE' })).toEqual([DECISION_ERRORS.outcome]);
  });

  it('refuses a missing, empty or overlong determination id in plain words (review M9)', () => {
    for (const determinationId of [undefined, '', 'x'.repeat(65)]) {
      expect(
        messages({ ...base, determinationId, outcome: 'NOT_APPLICABLE' }),
        String(determinationId),
      ).toEqual([DECISION_ERRORS.determination]);
    }
  });
});

describe('decisionError', () => {
  const complaint = record({ id: 'rec-1', dayZero: '2026-11-20' });
  const ctx = {
    isReviewer: true,
    latest: complaint,
    regimes: ['FDA', 'EU_MDR'] as const,
    today: '2026-11-30',
  };
  const input = (overrides: Record<string, unknown> = {}) =>
    ReportabilityInputSchema.parse({ ...base, outcome: 'NOT_APPLICABLE', ...overrides });

  it('lets only a designated reviewer decide', () => {
    expect(decisionError(input(), ctx)).toBeNull();
    expect(decisionError(input(), { ...ctx, isReviewer: false })).toBe(REVIEWER_REQUIRED);
  });

  it('needs a complaint with the reportability flag', () => {
    expect(decisionError(input(), { ...ctx, latest: null })).toBe(DECISION_ERRORS.notFlagged);
    const notComplaint = record({ outcome: 'NOT_COMPLAINT', reportabilityFlag: false });
    expect(decisionError(input(), { ...ctx, latest: notComplaint })).toBe(
      DECISION_ERRORS.notFlagged,
    );
    const noFlag = record({ reportabilityFlag: false });
    expect(decisionError(input(), { ...ctx, latest: noFlag })).toBe(DECISION_ERRORS.notFlagged);
  });

  it('refuses a decision made on a determination that is no longer the newest', () => {
    expect(decisionError(input({ determinationId: 'rec-0' }), ctx)).toBe(DECISION_ERRORS.stale);
  });

  it('refuses a regime the site does not track', () => {
    expect(decisionError(input({ regime: 'EU_MDR' }), { ...ctx, regimes: ['FDA'] })).toBe(
      DECISION_ERRORS.regimeOff('EU MDR'),
    );
  });

  it('keeps the report date between day 0 and today', () => {
    const reported = (reportedOn: string) => input({ outcome: 'REPORTED', reportedOn });
    expect(decisionError(reported('2026-11-20'), ctx)).toBeNull();
    expect(decisionError(reported('2026-11-30'), ctx)).toBeNull();
    expect(decisionError(reported('2026-11-19'), ctx)).toBe(
      DECISION_ERRORS.beforeDayZero('2026-11-20'),
    );
    expect(decisionError(reported('2026-12-01'), ctx)).toBe(DECISION_ERRORS.future);
  });
});

describe('buildDecision and its row', () => {
  const meta = {
    id: 'rd-1',
    issueKey: 'NRT-1',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T05:00:00.000Z',
  };

  it('keeps only the fields of its outcome, trimmed, with blanks as null', () => {
    const reported = buildDecision(
      ReportabilityInputSchema.parse({
        ...base,
        outcome: 'REPORTED',
        reportedOn: '2026-11-29',
        reference: '  MDR 1234567-2026-00001 ',
        rationale: 'not kept',
      }),
      meta,
    );
    expect(reported).toEqual({
      ...meta,
      determinationId: 'rec-1',
      regime: 'FDA',
      outcome: 'REPORTED',
      reportedOn: '2026-11-29',
      reference: 'MDR 1234567-2026-00001',
      rationale: null,
    });
    const notApplicable = buildDecision(
      ReportabilityInputSchema.parse({
        ...base,
        regime: 'EU_MDR',
        outcome: 'NOT_APPLICABLE',
        reportedOn: '2026-11-29',
        reference: '',
        rationale: '  ',
      }),
      meta,
    );
    expect(notApplicable).toMatchObject({ reportedOn: null, reference: null, rationale: null });
  });

  it('survives the SQL row round trip, columns in insert order', () => {
    const value = buildDecision(
      ReportabilityInputSchema.parse({
        ...base,
        outcome: 'NOT_REPORTABLE',
        rationale: 'No serious injury.',
      }),
      meta,
    );
    const row = toRow(value);
    expect(Object.keys(row)).toEqual([...REPORTABILITY_COLUMNS]);
    expect(row).toMatchObject({
      issue_key: 'NRT-1',
      determination_id: 'rec-1',
      decided_by: 'acc-reviewer',
    });
    expect(fromRow({ ...row })).toEqual(value);
  });
});
