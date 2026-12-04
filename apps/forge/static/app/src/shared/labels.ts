// Text helpers for the panel and the admin page. No DOM, no JSX and no run-time imports beyond
// day-zero.ts and lots.ts, so Vitest and the app's tsconfig check this file too.
import type { AeFacts, Category, Tri, UdiRef, Verdict } from '@nightround/contract';
import type { MirrorState, PanelState } from '../../../../src/api-types';
import { sourceLabel } from '../../../../src/domain/day-zero';
import { LOT_WINDOW_DAYS } from '../../../../src/domain/lots';

/** The README's positioning sentence, word for word (test/ui/labels.test.ts pins it). Lives in copy.ts. */
export { DECISION_SUPPORT } from '../../../../src/domain/copy';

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

type LotCount = PanelState['lots'][number];

/** The lots that get a count line; a lot with no complaint stays on the plain lot line. */
export const lotsWithComplaints = (lots: LotCount[]) => lots.filter((lot) => lot.complaints > 0);

/** R16: the panel's lot line, "Lot 2406A: 3 complaints in 30 days · Consider CAPA". */
export function lotLine(lot: LotCount): string {
  const count = lot.complaints === 1 ? '1 complaint' : `${lot.complaints} complaints`;
  const flag = lot.considerCapa ? ' · Consider CAPA' : '';
  return `Lot ${lot.lot}: ${count} in ${LOT_WINDOW_DAYS} days${flag}`;
}

/** Said after the lot line's link text, for a screen reader (WCAG 2.4.4). */
export const LOT_LINK_HINT = ', opens the Lots tab of the Night round page';

/** The parts of the Forge context the Night round route needs (view.getContext()). */
export interface RouteContext {
  localId?: string;
  environmentId?: string;
  extension?: { project?: { key?: unknown } };
}

// A module's localId is its extension ARI: ari:cloud:ecosystem::extension/<app>/<env>/static/<key>.
const EXTENSION_ARI = /^ari:cloud:ecosystem::extension\/([0-9a-f-]{8,})\/([0-9a-f-]{8,})\//i;
const ID = /^[0-9a-f-]{8,}$/i;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;

/** The Night round page's tabs. A route that ends in `/lots` opens the Lots tab. */
export type NightRoundTab = 'findings' | 'lots';

/**
 * The tab a Night round page route asks for (M-g). Jira serves the queue page for any route under
 * it, and the page reads the rest of the route from view.createHistory(): `/lots` opens Lots.
 */
export function openTab(pathname: string | undefined): NightRoundTab {
  return /^\/?lots\/?$/.test(pathname ?? '') ? 'lots' : 'findings';
}

/**
 * The Night round queue page of the issue's project, for router.navigate, on the given tab; null
 * when the context does not name the app, the environment and the project, and the lot line stays
 * plain text.
 */
export function nightRoundPath(
  context: RouteContext,
  tab: NightRoundTab = 'findings',
): string | null {
  const ids = EXTENSION_ARI.exec(context.localId ?? '');
  const key = context.extension?.project?.key;
  const environment = context.environmentId ?? ids?.[2];
  if (!ids?.[1] || !environment || !ID.test(environment)) return null;
  if (typeof key !== 'string' || !PROJECT_KEY.test(key)) return null;
  const page = `/jira/servicedesk/projects/${key}/queues/apps/${ids[1]}/${environment}`;
  return tab === 'lots' ? `${page}/lots` : page;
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
