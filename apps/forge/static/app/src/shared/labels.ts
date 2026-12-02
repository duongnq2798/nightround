// Text helpers for the panel and the admin page. No DOM, no JSX and no run-time imports beyond
// day-zero.ts, so Vitest and the app's tsconfig check this file too.
import type { AeFacts, Category, Tri, UdiRef, Verdict } from '@nightround/contract';
import type { MirrorState, PanelState } from '../../../../src/api-types';
import { sourceLabel } from '../../../../src/domain/day-zero';

/** The README's positioning sentence, word for word (test/ui/labels.test.ts pins it). */
export const DECISION_SUPPORT =
  'Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.';

/** The appearances @atlaskit/lozenge accepts. */
export type Appearance = 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success';

/** Spec §6.1 status chip: an outcome only when the record and the property agree. */
export function statusChip(state: Pick<PanelState, 'determination' | 'mirror'>): {
  text: string;
  appearance: Appearance;
} {
  if (!state.determination || state.mirror !== 'ok') {
    return { text: 'Determination required', appearance: 'moved' };
  }
  return state.determination.outcome === 'COMPLAINT'
    ? { text: 'Complaint', appearance: 'removed' }
    : { text: 'Not a complaint', appearance: 'success' };
}

const VERDICT_TEXT: Record<Verdict, string> = {
  likely: 'Complaint likely',
  possible: 'Complaint possible',
  unlikely: 'Complaint unlikely',
};
const VERDICT_APPEARANCE: Record<Verdict, Appearance> = {
  likely: 'removed',
  possible: 'moved',
  unlikely: 'default',
};
export const verdictLabel = (verdict: Verdict) => VERDICT_TEXT[verdict];
export const verdictAppearance = (verdict: Verdict) => VERDICT_APPEARANCE[verdict];

const CATEGORY_TEXT: Record<Category, string> = {
  identity: 'Identity',
  quality: 'Quality',
  durability: 'Durability',
  reliability: 'Reliability',
  usability: 'Usability',
  safety: 'Safety',
  performance: 'Performance',
};
/** The contract's CATEGORIES order; test/ui/labels.test.ts keeps the two in step. */
export const CATEGORY_ORDER = Object.keys(CATEGORY_TEXT) as Category[];
export const categoryLabel = (category: Category) => CATEGORY_TEXT[category];

const TRI_TEXT: Record<Tri, string> = { YES: 'Yes', NO: 'No', UNKNOWN: 'Unknown' };
export const TRI_ORDER = Object.keys(TRI_TEXT) as Tri[];
export const triLabel = (fact: Tri) => TRI_TEXT[fact];

export const AE_FIELDS: readonly (readonly [keyof AeFacts, string])[] = [
  ['death', 'Death'],
  ['seriousInjury', 'Serious injury'],
  ['malfunction', 'Malfunction'],
];

export const evidenceSource = (source: string) => `From ${sourceLabel(source)}`;

export function mirrorMessage(state: MirrorState): { title: string; body: string } | null {
  switch (state) {
    case 'none':
    case 'ok':
      return null;
    case 'no-property':
      return {
        title: 'Determination not on the request',
        body: 'A determination was saved, but it is not on the request, so Resolve stays blocked. A reviewer who can edit the request can record it again.',
      };
    default:
      return {
        title: 'Determination record mismatch',
        body: 'The determination stored on this request does not match a record Nightround made. A reviewer must record the determination again.',
      };
  }
}

const DAY_MS = 86_400_000;

/** Whole days from one ISO date to another; 0 for a later or unreadable start. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / DAY_MS)) : 0;
}

export function reportabilityText(days: number): string {
  return `Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, ${days} ${days === 1 ? 'day' : 'days'} since day 0`;
}

/** The lots found in the text that no device line already shows (a device line names its own lot). */
export function lotsBeyondDevices(lots: string[], udis: UdiRef[]): string[] {
  const shown = new Set(udis.map((udi) => udi.lot).filter(Boolean));
  return lots.filter((lot) => !shown.has(lot));
}

export function udiLine(udi: UdiRef): string {
  const parts = [`${udi.issuer} DI ${udi.di}`];
  if (udi.lot) parts.push(`lot ${udi.lot}`);
  if (udi.serial) parts.push(`serial ${udi.serial}`);
  if (udi.expiry) parts.push(`expires ${udi.expiry}`);
  if (!udi.valid) parts.push('check failed, low confidence');
  return parts.join(' · ');
}

export function rulesOnlyNote(llm: PanelState['llm']): string {
  if (!llm.enabled) return 'Rules only: the LLM is switched off for this site.';
  if (llm.usedToday >= llm.cap)
    return 'Rules only: the daily LLM limit is reached. It resets at 00:00 UTC.';
  return 'Rules only: the LLM could not be used for this triage.';
}

export const shortTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/** The CSS variable Jira's theme sets for an ADS colour or elevation token. */
export const cssVar = (token: string) =>
  `var(--ds-${token.replace(/^(color|elevation)\./, '').replaceAll('.', '-')})`;

/** The first call of a page failed (src/shared/LoadFailed.tsx). */
export const LOAD_FAILED = {
  title: 'Nightround did not load',
  hint: 'Jira can take a few seconds to start the app, most often just after an update. Try again; if it keeps failing, reload the page.',
} as const;
