import { SCAN } from '../queue/queue-labels';

/** services/health.ts ERROR_DAYS, without its imports at run time; the test keeps the two in step. */
const ERROR_DAYS = 30;

/** Every word of the Health tab. The figures come from services/health.ts getHealth. */
export const HEALTH = {
  tabs: { label: 'Setup views', setup: 'Setup', health: 'Health' },
  headings: {
    today: 'Today',
    days: 'Last 7 days',
    fallbacks: 'Why triage ran on the rules alone',
    scans: 'Night rounds',
    errors: 'Latest errors',
  },
  refresh: 'Refresh',
  loading: 'Loading the figures',
  /** The figures are UTC days; the page says so once, under the tab. */
  intro: 'Figures by UTC day. They hold counts, names and kinds, never ticket text.',
  todayLines: {
    llm: (used: number, cap: number) => `LLM calls ${used} of ${cap}`,
    rounds: (used: number, cap: number) => `Night rounds ${used} of ${cap}`,
  },
  captions: {
    days: 'LLM use and triage runs for each of the last 7 UTC days',
    fallbacks: 'Triage runs that used the rules alone, by reason, in the last 7 days',
    scans: 'The 10 newest night rounds over every project',
    errors: 'The newest errors the app recorded',
  },
  columns: {
    days: ['Day', 'LLM calls', 'Tokens in', 'Tokens out', 'Triage runs', 'Rules only'],
    fallbacks: ['Reason', 'Live triage', 'Night round'],
    scans: [
      '#',
      'Project',
      'Status',
      'Started (UTC)',
      'Time',
      'Reviewed',
      'Could not read',
      'Possible',
      'Held',
      'LLM calls',
    ],
    errors: ['Time (UTC)', 'Where', 'Kind'],
  },
  empty: {
    fallbacks: 'Every triage in the last 7 days used the LLM.',
    scans: 'No night round yet.',
    errors: `No errors in the last ${ERROR_DAYS} days.`,
  },
  errorsNote:
    'Kinds only. Messages stay in the app logs (forge logs), because they can quote a ticket.',
} as const;

const FALLBACKS: Record<string, string> = {
  cap: 'Daily LLM cap reached',
  'kill-switch': 'LLM turned off',
  'llm-error': 'LLM error',
  'no-llm': 'No LLM available',
  'not-needed': 'Not needed: the rules found nothing to check',
  'llm-unparseable': 'LLM answer could not be read',
  'llm-unverified': 'LLM quotes not found in the request',
};

/** A reason the app does not know yet is shown as it is, so nothing is hidden. */
export const fallbackLabel = (reason: string) => FALLBACKS[reason] ?? reason;

/** "46.5 s" under a minute, then "1 min 24 s". A round that has not finished has no time. */
export function durationText(seconds: number | null): string {
  if (seconds === null) return 'Not finished';
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

/** The word the Night round page uses for a status; an unknown one is shown as it is. */
export const statusLabel = (status: string) =>
  (SCAN.status as Record<string, string>)[status] ?? status;

/** "2026-12-01 14:00" for an ISO time; the column says UTC. */
export const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/** Figures with a thin space between thousands would break a column; plain grouping is enough. */
export const figure = (n: number) => n.toLocaleString('en-US');
