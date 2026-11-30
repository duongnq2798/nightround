import type { MirrorState } from '../api-types';
import { field, list } from './json';

/** Field ids changed by an avi:jira:updated:issue event, lower-cased. */
export function changedFields(changelog: unknown): string[] {
  return list(field(changelog, 'items'))
    .map((item) => String(field(item, 'fieldId') ?? field(item, 'field') ?? '').toLowerCase())
    .filter((name) => name.length > 0);
}

export const statusChanged = (fields: string[]) =>
  fields.includes('status') || fields.includes('resolution');
export const contentChanged = (fields: string[]) =>
  fields.includes('summary') || fields.includes('description');

export interface TransitionOption {
  id: string;
  name: string;
  toName: string;
  /** Jira status category key: new, indeterminate or done. */
  toCategory: string;
}

/** Ruling R13: back to an in-progress status if one is reachable, else to a new one. */
export function pickReopenTransition(options: TransitionOption[]): TransitionOption | null {
  return (
    options.find((t) => t.toCategory === 'indeterminate') ??
    options.find((t) => t.toCategory === 'new') ??
    null
  );
}

const REOPENED =
  'Nightround reopened this request because it was resolved without a valid complaint determination. Record the determination in the Complaint determination panel, then resolve it again (ISO 13485 §8.2.2).';
const NOT_REOPENED =
  'Nightround found that this request was resolved without a valid complaint determination, but could not reopen it, because no transition leads back to an open status. Reopen it, then record the determination in the Complaint determination panel (ISO 13485 §8.2.2).';
const MISMATCH =
  'The determination stored on this request does not match a record Nightround made.';

export function safetyNetComment(input: { reopened: boolean; state: MirrorState }): string {
  const main = input.reopened ? REOPENED : NOT_REOPENED;
  const mismatch = ['mismatch', 'no-record', 'invalid'].includes(input.state);
  return mismatch ? `${main} ${MISMATCH}` : main;
}
