import type { AeFacts, Category, Outcome } from '@nightround/contract';
import type { DeterminationForm, PanelState, SubmitPayload } from '../../../../src/api-types';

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

/**
 * Where the form's adverse-event answers came from (Task 14 critique), read once when the form is
 * filled: a triage that arrives later does not change the answers, so it must not change the hint
 * either (final review minor 9).
 */
export function aePrefillSource(
  state: Pick<PanelState, 'determination' | 'triage'>,
): 'the recorded determination' | 'the triage suggestion' | null {
  if (state.determination) return 'the recorded determination';
  return state.triage?.ae ? 'the triage suggestion' : null;
}

export function toggle<T>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter((i) => i !== item) : [...items, item];
}

export function withDayZero(form: FormState, date: string, source: string): FormState {
  return { ...form, dayZero: date, dayZeroSource: source };
}

export type FormField = 'outcome' | 'quote' | 'categories' | 'dayZero' | 'rationale';

/**
 * DeterminationInputSchema's rules, in its words; the server checks them again. Each error names
 * its field (WCAG 3.3.1), in the order the fields appear on the form.
 */
export function formIssues(form: FormState, today: string): { field: FormField; text: string }[] {
  const issues: { field: FormField; text: string }[] = [];
  const add = (field: FormField, text: string) => issues.push({ field, text });
  if (!form.outcome) add('outcome', 'Choose complaint or not a complaint.');
  if (form.outcome === 'COMPLAINT') {
    if (!form.allegationQuote.trim())
      add('quote', 'Quote the allegation that makes this a complaint.');
    if (form.allegationQuote.length > 300) add('quote', 'The quote is longer than 300 characters.');
    if (form.categories.length === 0) add('categories', 'Pick at least one deficiency category.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dayZero)) add('dayZero', 'Enter day 0 as a date.');
  else if (form.dayZero > today) add('dayZero', 'Day 0 cannot be after today.');
  if (form.outcome === 'NOT_COMPLAINT' && !form.rationale.trim()) {
    add('rationale', 'A rationale is required when the request is not a complaint.');
  }
  if (form.rationale.length > 2000)
    add('rationale', 'The rationale is longer than 2,000 characters.');
  return issues;
}

export const formErrors = (form: FormState, today: string): string[] =>
  formIssues(form, today).map((issue) => issue.text);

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
