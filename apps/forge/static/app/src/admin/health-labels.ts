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
    personalData: 'Personal data',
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
  /** The daily personal data run (spec 2026-12-11): counts only, never an account. */
  personalData: {
    reported: (at: string | null) =>
      at
        ? `Last complete report to Atlassian: ${utcMinute(at)} UTC. The next one starts 7 days later.`
        : 'No complete report to Atlassian yet. The daily run sends it, going on where a refused request stopped.',
    attempt: (a: {
      at: string;
      accounts: number;
      reported: number;
      closed: number;
      updated: number;
      failedBatches: number;
      status: number | null;
    }) =>
      `Last attempt ${utcMinute(a.at)} UTC: ${figure(a.reported)} of ${figure(a.accounts)} accounts reported, ${figure(a.closed)} closed, ${figure(a.updated)} updated${
        a.failedBatches > 0
          ? `; ${figure(a.failedBatches)} ${a.failedBatches === 1 ? 'request' : 'requests'} refused (${a.status === null ? 'no answer' : `HTTP ${a.status}`}), ${a.status !== null && a.status >= 400 && a.status < 500 && a.status !== 429 ? 'skipped until the next cycle' : 'sent again on the next daily run'}`
          : ''
      }.`,
    waiting: (accounts: number, oldestDays: number | null) =>
      accounts === 0
        ? 'No closed account is waiting to be erased.'
        : `${figure(accounts)} closed ${accounts === 1 ? 'account is' : 'accounts are'} waiting to be erased, the oldest for ${figure(oldestDays ?? 0)} ${oldestDays === 1 ? 'day' : 'days'}.`,
    waitingRequests: (n: number) =>
      `${figure(n)} ${n === 1 ? 'request is' : 'requests are'} waiting because the app cannot reach the determination property. They are tried again every day, and erased anyway 28 days after the first one for that account.`,
    unreachable: (n: number) =>
      `${figure(n)} ${n === 1 ? 'request was' : 'requests were'} erased after 28 days with the determination property still unreachable.`,
    noReviewerTitle: 'Warning: no designated reviewer',
    reviewersEmptied:
      'Erasing a closed account left no designated reviewer. Name one in Settings, or no one can record a reviewer determination.',
  },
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
