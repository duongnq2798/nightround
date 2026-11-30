import type { AeFacts, Category, Outcome } from '@nightround/contract';
import type { DeterminationForm, SubmitPayload } from '../../../../src/api-types';

/** The day-0 source shown when a reviewer types the date. */
export const MANUAL_SOURCE = 'Entered by the reviewer';

export interface FormState {
  outcome: Outcome | null;
  allegationQuote: string;
  categories: Category[];
  ae: AeFacts;
  dayZero: string;
  dayZeroSource: string;
  rationale: string;
}

export function initialForm(defaults: DeterminationForm): FormState {
  return {
    outcome: null,
    allegationQuote: defaults.allegationQuote,
    categories: [...defaults.categories],
    ae: { ...defaults.ae },
    dayZero: defaults.dayZero,
    dayZeroSource: defaults.dayZeroSource,
    rationale: defaults.rationale,
  };
}

export function toggle<T>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
}

export function withDayZero(form: FormState, date: string, source: string): FormState {
  return { ...form, dayZero: date, dayZeroSource: source };
}

/** DeterminationInputSchema's rules, in its words; the server checks them again. */
export function formErrors(form: FormState, today: string): string[] {
  const errors: string[] = [];
  if (!form.outcome) errors.push('Choose complaint or not a complaint.');
  if (form.outcome === 'COMPLAINT') {
    if (!form.allegationQuote.trim())
      errors.push('Quote the allegation that makes this a complaint.');
    if (form.categories.length === 0) errors.push('Pick at least one deficiency category.');
    if (form.allegationQuote.length > 300) errors.push('The quote is longer than 300 characters.');
  }
  if (form.outcome === 'NOT_COMPLAINT' && !form.rationale.trim()) {
    errors.push('A rationale is required when the request is not a complaint.');
  }
  if (form.rationale.length > 2000) errors.push('The rationale is longer than 2,000 characters.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dayZero)) errors.push('Enter day 0 as a date.');
  else if (form.dayZero > today) errors.push('Day 0 cannot be after today.');
  return errors;
}

export function toPayload(form: FormState, today: string): SubmitPayload | null {
  if (!form.outcome || formErrors(form, today).length > 0) return null;
  const complaint = form.outcome === 'COMPLAINT';
  const quote = form.allegationQuote.trim();
  const rationale = form.rationale.trim();
  return {
    path: 'reviewer',
    outcome: form.outcome,
    ...(complaint && quote ? { allegationQuote: quote } : {}),
    categories: complaint ? form.categories : [],
    ae: form.ae,
    dayZero: form.dayZero,
    dayZeroSource: form.dayZeroSource.trim().slice(0, 300) || MANUAL_SOURCE,
    ...(rationale ? { rationale } : {}),
  };
}

/** The contract's needsReportabilityAssessment, without importing the contract at run time. */
export const needsReportability = (form: FormState) =>
  form.outcome === 'COMPLAINT' && Object.values(form.ae).some((fact) => fact !== 'NO');
