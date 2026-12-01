import { needsReportabilityAssessment } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import type { DeterminationForm, PanelState } from '../../src/api-types';
import {
  aePrefillSource,
  formErrors,
  formIssues,
  initialForm,
  MANUAL_SOURCE,
  needsReportability,
  toggle,
  toPayload,
  withDayZero,
} from '../../static/app/src/panel/form-state';

const today = '2026-11-30';
const defaults: DeterminationForm = {
  allegationQuote: 'the alarm went off three times',
  categories: ['performance'],
  ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
  dayZero: '2026-11-30',
  dayZeroSource: 'Ticket created',
  rationale: '',
  suggestedDayZero: { date: '2026-11-28', source: 'Mentioned in the description' },
};

describe('initialForm', () => {
  it('starts from the server defaults with no outcome chosen', () => {
    const form = initialForm(defaults);
    expect(form.outcome).toBeNull();
    expect(form.categories).toEqual(['performance']);
    expect(form.categories).not.toBe(defaults.categories);
  });
});

// Task 14 critique, final review minor 9: the hint names the source the form was filled from.
describe('aePrefillSource', () => {
  const at = (determination: unknown, triage: unknown) =>
    ({ determination, triage }) as Pick<PanelState, 'determination' | 'triage'>;
  const ae = { death: 'NO', seriousInjury: 'NO', malfunction: 'UNKNOWN' };
  it('names the recorded determination, then the triage, else nothing', () => {
    expect(aePrefillSource(at({ id: 'rec-1' }, { ae }))).toBe('the recorded determination');
    expect(aePrefillSource(at(null, { ae }))).toBe('the triage suggestion');
    expect(aePrefillSource(at(null, { ae: null }))).toBeNull();
    expect(aePrefillSource(at(null, null))).toBeNull();
  });
});

describe('formErrors (the contract rules, checked before the round trip)', () => {
  it('asks for an outcome first', () => {
    expect(formErrors(initialForm(defaults), today)).toContain(
      'Choose complaint or not a complaint.',
    );
  });
  it('needs a quote and a category for a complaint', () => {
    const form = {
      ...initialForm(defaults),
      outcome: 'COMPLAINT' as const,
      allegationQuote: ' ',
      categories: [],
    };
    expect(formErrors(form, today)).toEqual([
      'Quote the allegation that makes this a complaint.',
      'Pick at least one deficiency category.',
    ]);
  });
  it('needs a rationale for not a complaint', () => {
    const form = { ...initialForm(defaults), outcome: 'NOT_COMPLAINT' as const };
    expect(formErrors(form, today)).toEqual([
      'A rationale is required when the request is not a complaint.',
    ]);
  });
  it('refuses a missing or future day 0', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const };
    expect(formErrors({ ...form, dayZero: '' }, today)).toEqual(['Enter day 0 as a date.']);
    expect(formErrors({ ...form, dayZero: '2026-12-01' }, today)).toEqual([
      'Day 0 cannot be after today.',
    ]);
  });
});

describe('formIssues (each error tied to its field, WCAG 3.3.1)', () => {
  it('names the field each error belongs to, in the order of the form', () => {
    const complaint = {
      ...initialForm(defaults),
      outcome: 'COMPLAINT' as const,
      allegationQuote: ' ',
      categories: [],
      dayZero: '',
    };
    expect(formIssues(complaint, today)).toEqual([
      { field: 'quote', text: 'Quote the allegation that makes this a complaint.' },
      { field: 'categories', text: 'Pick at least one deficiency category.' },
      { field: 'dayZero', text: 'Enter day 0 as a date.' },
    ]);
    expect(formIssues(initialForm(defaults), today)).toEqual([
      { field: 'outcome', text: 'Choose complaint or not a complaint.' },
    ]);
    const notComplaint = { ...initialForm(defaults), outcome: 'NOT_COMPLAINT' as const };
    expect(formIssues(notComplaint, today)).toEqual([
      { field: 'rationale', text: 'A rationale is required when the request is not a complaint.' },
    ]);
  });
  it('keeps formErrors as the same texts in the same order', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const, categories: [] };
    expect(formErrors(form, today)).toEqual(formIssues(form, today).map((issue) => issue.text));
  });
});

describe('toPayload', () => {
  it('builds a reviewer payload for a complaint, without empty optional fields', () => {
    const form = { ...initialForm(defaults), outcome: 'COMPLAINT' as const };
    expect(toPayload(form, today)).toEqual({
      path: 'reviewer',
      outcome: 'COMPLAINT',
      allegationQuote: 'the alarm went off three times',
      categories: ['performance'],
      ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
      dayZero: '2026-11-30',
      dayZeroSource: 'Ticket created',
    });
  });
  it('sends no quote and no categories for not a complaint', () => {
    const form = {
      ...initialForm(defaults),
      outcome: 'NOT_COMPLAINT' as const,
      rationale: ' How-to only. ',
    };
    expect(toPayload(form, today)).toMatchObject({
      outcome: 'NOT_COMPLAINT',
      categories: [],
      rationale: 'How-to only.',
    });
    expect(toPayload(form, today)).not.toHaveProperty('allegationQuote');
  });
  it('returns null while the form has errors', () => {
    expect(toPayload(initialForm(defaults), today)).toBeNull();
  });
});

describe('day 0 and reportability', () => {
  it('records where day 0 came from', () => {
    const form = initialForm(defaults);
    expect(withDayZero(form, '2026-11-29', MANUAL_SOURCE)).toMatchObject({
      dayZero: '2026-11-29',
      dayZeroSource: 'Entered by the reviewer',
    });
  });
  it('agrees with the contract on when reportability is needed', () => {
    const facts = ['YES', 'NO', 'UNKNOWN'] as const;
    for (const outcome of ['COMPLAINT', 'NOT_COMPLAINT'] as const) {
      for (const death of facts) {
        for (const malfunction of facts) {
          const ae = { death, seriousInjury: 'NO' as const, malfunction };
          const form = { ...initialForm(defaults), outcome, ae };
          expect(needsReportability(form)).toBe(needsReportabilityAssessment({ outcome, ae }));
        }
      }
    }
  });
  it('toggles a category', () => {
    expect(toggle(['quality'], 'safety')).toEqual(['quality', 'safety']);
    expect(toggle(['quality', 'safety'], 'quality')).toEqual(['safety']);
  });
});
