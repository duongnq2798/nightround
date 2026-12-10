// Every string of the Night round page (spec §6.2). No DOM, no JSX and no run-time imports beyond
// pure text helpers, so Vitest checks this file (test/ui/queue-labels.test.ts).
import type {
  FindingView,
  NightRoundState,
  ReopenResult,
  ScanView,
} from '../../../../src/api-types';
import { reopenNote } from '../../../../src/domain/note';
import type { ScanStatus } from '../../../../src/ports';
import { DECISION_SUPPORT, LOAD_FAILED, shortTime } from '../shared/labels';

export { DECISION_SUPPORT };

/** The scan counts the page reads; ScanView and a Realtime event both fit this shape. */
export interface Counts {
  total: number | null;
  reviewed: number;
  skipped: number;
  evaluated: number;
  candidates: number;
  held: number;
}

/** R16: requests the round listed but could not read. */
export const skippedText = (n: number) => `${n} could not be read`;

const word = (n: number, one: string, many: string) => (n === 1 ? one : many);
const plural = (n: number, one: string, many: string) => `${n} ${word(n, one, many)}`;
const day = (iso: string) => iso.slice(0, 10);

/** Candidates include the held harm mentions; the possible complaints are the rest (R19). */
export const complaintCount = (counts: Pick<Counts, 'candidates' | 'held'>) =>
  Math.max(0, counts.candidates - counts.held);

export const PAGE = {
  loading: 'Loading',
  loadingFindings: 'Loading findings',
  /** Task 14: said in the status region when the spinner gives way to the findings. */
  findingsLoaded: 'Findings loaded.',
  tabs: { label: 'Night round views', findings: 'Findings', lots: 'Lots', reporting: 'Reporting' },
  answerFailed: 'Nightround did not answer just now. If this stays, reload the page.',
} as const;

/** domain/settings.ts SCAN_WINDOWS, without zod at run time; the test keeps the two in step. */
export const WINDOWS = [30, 90, 365] as const;

/**
 * The window Start offers: the last round's, so the choice does not fall back to the settings
 * default after a 365-day round (M-g); the settings default before any round, or when the last
 * round's window is no longer offered.
 */
export function startWindow(state: {
  windowDays: number;
  scan: { windowDays: number } | null;
}): number {
  const last = state.scan?.windowDays;
  return last !== undefined && (WINDOWS as readonly number[]).includes(last)
    ? last
    : state.windowDays;
}

/** One sentence on why the page exists; the letter's facts as the README states them. */
export const INTRO_WHY =
  'Complaints can arrive as ordinary support questions and be closed without evaluation: the FDA’s January 2026 warning letter to Beta Bionics cites an event handled as a case and confirmed as a complaint a year later.';
export const INTRO_WHAT =
  'A night round reviews every request closed in the window and lists the ones that may be missed complaints, each with the quote behind it.';

/** Spec §6.2 "Not protected", word for word; the page shows nothing else. */
export const NOT_ACTIVE =
  'Nightround is not active for this project. A Jira admin can turn it on in Apps → Nightround setup.';

export const START = {
  legend: 'Review requests closed in the last',
  windowOption: (days: number) => `${days} days`,
  button: 'Start night round',
  started: (seq: number) => `Night round #${seq} started.`,
} as const;

/** "2 of 3 night rounds left today. LLM: 41 of 300 calls used." */
export function capsLine(
  state: Pick<NightRoundState, 'scansToday' | 'maxScansPerDay' | 'llm'>,
): string {
  const left = Math.max(0, state.maxScansPerDay - state.scansToday);
  const rounds =
    left === 0
      ? 'No night rounds left today; the next can start after 00:00 UTC.'
      : `${left} of ${plural(state.maxScansPerDay, 'night round', 'night rounds')} left today.`;
  const { enabled, usedToday, cap } = state.llm;
  const llm = !enabled
    ? 'LLM: switched off, so a round uses rules only.'
    : usedToday >= cap
      ? `LLM: daily limit of ${cap} calls reached, so a round uses rules only.`
      : `LLM: ${usedToday} of ${cap} calls used.`;
  return `${rounds} ${llm}`;
}

/**
 * Spec §6.2 progress line: "Reviewed 180 / 412 closed requests · 2 already evaluated · 5 possible
 * missed complaints · 1 harm mention held". A part that is still 0 is left out.
 */
export function progressLine(counts: Counts): string {
  if (counts.total === null) return 'Finding closed requests…';
  if (counts.total === 0) return 'No requests were closed in this window.';
  const complaints = complaintCount(counts);
  const parts = [
    `Reviewed ${counts.reviewed} / ${plural(counts.total, 'closed request', 'closed requests')}`,
  ];
  if (counts.skipped > 0) parts.push(skippedText(counts.skipped));
  if (counts.evaluated > 0) parts.push(`${counts.evaluated} already evaluated`);
  if (complaints > 0) {
    parts.push(plural(complaints, 'possible missed complaint', 'possible missed complaints'));
  }
  if (counts.held > 0) parts.push(plural(counts.held, 'harm mention held', 'harm mentions held'));
  return parts.join(' · ');
}

const REVIEWED = ['closed request reviewed', 'closed requests reviewed'] as const;
const COMPLAINTS = ['possible missed complaint', 'possible missed complaints'] as const;
const HELD = ['harm mention held for a person', 'harm mentions held for a person'] as const;
const reviewedText = (n: number) => plural(n, ...REVIEWED);
const complaintsText = (n: number) => plural(n, ...COMPLAINTS);
const heldText = (n: number) => plural(n, ...HELD);

/** The 10-second moment, in one sentence (spec §1 success measure 2). */
export function summarySentence(counts: Pick<Counts, 'reviewed' | 'candidates' | 'held'>): string {
  const complaints = complaintCount(counts);
  const found =
    complaints === 0 && counts.held === 0
      ? 'no possible missed complaints'
      : complaintsText(complaints);
  const held = counts.held > 0 ? `, plus ${heldText(counts.held)}` : '';
  return `${reviewedText(counts.reviewed)} → ${found}${held}.`;
}

export interface Figure {
  key: 'reviewed' | 'complaints' | 'held';
  value: number;
  label: string;
}

/** The figures row of a finished round; held mentions only when there are some. */
export function summaryFigures(counts: Pick<Counts, 'reviewed' | 'candidates' | 'held'>): Figure[] {
  const complaints = complaintCount(counts);
  const figures: Figure[] = [
    { key: 'reviewed', value: counts.reviewed, label: word(counts.reviewed, ...REVIEWED) },
    { key: 'complaints', value: complaints, label: word(complaints, ...COMPLAINTS) },
  ];
  if (counts.held > 0) {
    figures.push({ key: 'held', value: counts.held, label: word(counts.held, ...HELD) });
  }
  return figures;
}

/** What the figures leave out: already evaluated requests, LLM calls and the 500 cap. */
export function doneDetail(
  scan: Pick<ScanView, 'evaluated' | 'llmCalls' | 'capped' | 'skipped'>,
): string {
  const parts: string[] = [];
  if (scan.skipped > 0) {
    parts.push(
      `${skippedText(scan.skipped)} (deleted, moved or hidden since the round listed them)`,
    );
  }
  if (scan.evaluated > 0) parts.push(`${scan.evaluated} already evaluated, not reviewed again`);
  parts.push(scan.llmCalls === 0 ? 'No LLM calls' : plural(scan.llmCalls, 'LLM call', 'LLM calls'));
  if (scan.capped) {
    parts.push('Only the newest 500 closed requests were reviewed (the limit for one round).');
  }
  return parts.join(' · ');
}

export const SCAN = {
  heading: (seq: number) => `Night round #${seq}`,
  status: {
    running: 'Running',
    done: 'Finished',
    partial: 'Stopped early',
    failed: 'Failed',
  } satisfies Record<ScanStatus, string>,
} as const;

/** "Requests closed in the last 90 days · started 2026-12-01 14:00 UTC · finished …" */
export function scanMeta(scan: Pick<ScanView, 'windowDays' | 'startedAt' | 'finishedAt'>): string {
  const parts = [
    `Requests closed in the last ${scan.windowDays} days`,
    `started ${shortTime(scan.startedAt)}`,
  ];
  if (scan.finishedAt) parts.push(`finished ${shortTime(scan.finishedAt)}`);
  return parts.join(' · ');
}

export interface ScanNotice {
  title: string;
  body: string;
  reason: string;
}

/** A partial round: how far it got, why it stopped, what to do (spec §9). */
export function partialNotice(scan: Pick<ScanView, 'total' | 'reviewed' | 'error'>): ScanNotice {
  const body =
    scan.total === null
      ? 'It stopped before it found the closed requests. Start a new night round to review the window.'
      : `It reviewed ${scan.reviewed} of ${plural(scan.total, 'closed request', 'closed requests')} before it stopped. The findings below come from that part. Start a new night round to review the whole window.`;
  return {
    title: 'This night round stopped early',
    body,
    reason: `Reason: ${scan.error ?? 'no progress for 15 minutes.'}`,
  };
}

export function failedNotice(scan: Pick<ScanView, 'error'>): ScanNotice {
  return {
    title: 'This night round could not run',
    body: 'Start a new night round to try again.',
    reason: `Reason: ${scan.error ?? 'unknown.'}`,
  };
}

/** A finished round with no finding at all. */
export function emptyResult(
  scan: Pick<ScanView, 'status' | 'total' | 'reviewed' | 'skipped' | 'windowDays' | 'error'>,
  notVisible = 0,
): {
  title: string;
  body: string;
} {
  // A round that did not finish has not shown there is nothing to find.
  if (scan.status === 'failed') return failedNotice(scan);
  if (scan.status === 'partial') return partialNotice(scan);
  // Findings exist but the user cannot view any: that is not an all-clear.
  if (notVisible > 0) {
    return {
      title: 'No findings you can view',
      body: 'This night round found findings, but none are on requests you can view.',
    };
  }
  // R16: a request the round could not read was never reviewed, so this is not an all-clear.
  if (scan.skipped > 0) {
    return {
      title: 'Not every request could be read',
      body: `Nightround found none among the ${plural(scan.reviewed, 'closed request', 'closed requests')} it read, but ${skippedText(scan.skipped)}, so this is not an all-clear. Start a new night round to try them again.`,
    };
  }
  return {
    title: 'No possible missed complaints',
    body:
      scan.total === 0
        ? `No requests were closed in the last ${scan.windowDays} days, so there was nothing to review.`
        : `Nightround found none among the ${plural(scan.reviewed, 'closed request', 'closed requests')} it reviewed.`,
  };
}

export const NO_SCAN = 'No night round has run in this project yet.';
export const WAITING = 'Findings appear here as the round finds them.';

export function notVisibleLine(n: number): string {
  return n === 1
    ? '1 finding is on a request you cannot view or that no longer exists, so it is not shown.'
    : `${n} findings are on requests you cannot view or that no longer exist, so they are not shown.`;
}

/** The two groups of findings (spec §6.2, §19 item 1). */
export const GROUPS = {
  complaints: {
    title: 'Possible missed complaints',
    body: 'Each was closed, but may describe a complaint that was never evaluated. Reopen the ones that need a determination.',
    none: 'None found.',
  },
  held: {
    title: 'Harm mentions held for a person',
    body: 'These mention harm that the model judged unrelated to the device. The model never clears harm on its own, so a person reads each one and decides.',
  },
} as const;

export const LEGEND = {
  complaint: 'Possible missed complaint',
  held: 'Harm mention held for a person',
  quiet: 'Reviewed',
  pending: 'Not reviewed yet',
} as const;

/** The sweep's text alternative: what the marks show, in numbers (WCAG 1.1.1). */
export function sweepLabel(counts: Counts): string {
  const total = counts.total ?? 0;
  const lit = [complaintsText(complaintCount(counts))];
  if (counts.held > 0) lit.push(plural(counts.held, 'harm mention held', 'harm mentions held'));
  return `${plural(total, 'mark', 'marks')}, one per closed request in review order, ${counts.reviewed} reviewed${counts.skipped > 0 ? `, ${skippedText(counts.skipped)}` : ''}; marked: ${lit.join(' and ')}.`;
}

/** "Closed 2026-11-14 by Dana Lee" */
export function closedLine(
  finding: Pick<FindingView, 'resolvedAt' | 'closedBy' | 'closedByName'>,
): string {
  const by = finding.closedByName ?? (finding.closedBy ? 'a user Jira did not name' : null);
  if (!finding.resolvedAt)
    return by ? `Closed by ${by}, date not recorded` : 'Closed, date not recorded';
  return by ? `Closed ${day(finding.resolvedAt)} by ${by}` : `Closed ${day(finding.resolvedAt)}`;
}

export const CARD = {
  noSummary: 'No summary',
  noQuote: 'No quote was recorded for this finding.',
  rulesOnly: 'Rules only',
  harm: 'Harm signal',
  categories: (names: string[]) => `Possible categories: ${names.join(', ')}`,
  lots: (lots: string[]) => `${lots.length === 1 ? 'Lot' : 'Lots'} ${lots.join(', ')}`,
  select: (key: string) => `Select ${key} to reopen`,
} as const;

export const STATUS_TEXT = { open: 'Open', reopened: 'Reopened', dismissed: 'Dismissed' } as const;

/** The status of a finding: open, reopened by X on D, dismissed by X on D: reason. */
export function statusLine(
  finding: Pick<FindingView, 'status' | 'actorName' | 'reason' | 'updatedAt' | 'carriedFrom'>,
): string {
  if (finding.status === 'open') return STATUS_TEXT.open;
  const by = finding.actorName ? ` by ${finding.actorName}` : '';
  const from =
    finding.status === 'dismissed' && finding.carriedFrom !== null
      ? ` in night round #${finding.carriedFrom}`
      : '';
  const line = `${STATUS_TEXT[finding.status]}${from}${by} on ${day(finding.updatedAt)}`;
  return finding.status === 'dismissed' && finding.reason ? `${line}: ${finding.reason}` : line;
}

/**
 * The page sends this many keys per resolver call: it must equal services/night-round-view.ts
 * MAX_REOPEN_KEYS (a test pins it), so one call fits the 25 s resolver limit.
 */
export const REOPEN_CHUNK = 10;
/** The most a user can reopen in one action: whole chunks, sent one after another. */
export const MAX_REOPEN = 50;

export const REOPEN = {
  button: 'Reopen for determination',
  selectAll: (n: number) => `Select all ${plural(n, 'open finding', 'open findings')}`,
  selected: (n: number) => `${n} selected`,
  none: 'Select the requests to reopen.',
  tooMany: `Reopen at most ${MAX_REOPEN} requests at a time.`,
  cancel: 'Cancel',
  chunkFailed: (message: string): string => `${message} Reload the page and try again.`,
} as const;

export function reopenConfirm(
  n: number,
  seq: number,
): {
  title: string;
  body: string;
  confirm: string;
} {
  const note = `“${reopenNote(seq)}”`;
  return {
    title: `Reopen ${plural(n, 'request', 'requests')} for determination?`,
    body:
      n === 1
        ? `It moves back to an open status, as you, with this internal note: ${note} Nightround then triages it again.`
        : `Each moves back to an open status, as you, with this internal note: ${note} Nightround then triages each one again.`,
    confirm: `Reopen ${plural(n, 'request', 'requests')}`,
  };
}

export function reopenSummary(results: ReopenResult[]): string {
  const moved = results.filter((result) => result.ok).length;
  const refused = results.length - moved;
  if (refused === 0) return `${plural(moved, 'request', 'requests')} reopened for determination.`;
  if (moved === 0) {
    return results.length === 1
      ? 'The request was not reopened; its card says why.'
      : 'No request was reopened; each card says why.';
  }
  return `${moved} of ${results.length} requests reopened. ${refused} could not be reopened; ${refused === 1 ? 'its card says' : 'each card says'} why.`;
}

export function reopenResultLine(result: ReopenResult): string {
  if (result.ok) return result.message ?? 'Reopened for determination.';
  return `Not reopened: ${result.message ?? 'Jira refused the change.'}`;
}

export const DISMISS = {
  button: 'Dismiss',
  buttonFor: (key: string) => `Dismiss ${key}`,
  reason: 'Reason (required, kept in the export)',
  confirm: 'Dismiss finding',
  cancel: 'Cancel',
  required: 'Give a reason for dismissing this finding.',
  notReviewer:
    'Only complaint reviewers can dismiss findings. A Jira admin names them in Apps → Nightround setup.',
} as const;

export const EXPORT = {
  button: 'Export CSV',
  ready: (filename: string) =>
    `${filename} is ready. If the download did not start, download it again or copy the text.`,
  again: (filename: string) => `Download ${filename}`,
  showText: 'Show the CSV as text',
  hideText: 'Hide the CSV text',
  textLabel: 'CSV text',
} as const;

/** R18: copy only. The app cannot tell this cause from the others, so it is a likely cause. */
export const QUEUE_LOAD_HINT = `${LOAD_FAILED.hint} A likely cause: Night round opens only for agents of this service project. If you are not one, ask a project admin to add you.`;

export const LOTS = {
  intro: (days: number): string =>
    `Complaints recorded on each lot in this project in the last ${days} days, with the open findings of the latest night round that name the lot.`,
  threshold: (n: number, days: number): string =>
    `“Consider CAPA” appears when a lot has ${n} or more ${n === 1 ? 'complaint' : 'complaints'} in ${days} days.`,
  caption: (days: number): string => `Lots with complaints in the last ${days} days`,
  columns: {
    lot: 'Lot',
    product: 'Product',
    complaints: (days: number): string => `Complaints, ${days} days`,
    openFindings: 'Open findings',
    flag: 'Flag',
  },
  flag: 'Consider CAPA',
  noFlag: 'None',
  /** Task 14: before the first round there are no findings to count, so the cell says so. */
  noRound: 'No round yet',
  unknownProduct: 'Not in the device registry',
  empty: (days: number): string =>
    `No complaints on any lot in the last ${days} days. A lot appears here once a reviewer records a complaint that names it.`,
  loading: 'Loading lots',
  failed: 'Lots did not load',
  retry: 'Try again',
} as const;

/** The Reporting tab (spec 2026-12-11): read only; a person records reportability in the panel. */
export const REPORTING_TAB = {
  intro:
    'Complaints of this project with an open reporting clock, nearest deadline first. Each date is a deadline if the event is reportable; a person decides, in the request panel. Clocks that apply only under a condition, such as remedial action or a public health threat, are listed with their condition in the request panel.',
  caption: 'Complaints with an open reporting clock',
  columns: {
    request: 'Request',
    summary: 'Summary',
    clock: 'Nearest deadline',
    due: 'Due',
    status: 'Status',
    open: 'Open deadlines',
  },
  noSummary: 'No summary',
  empty:
    'No complaint of this project has an open reporting clock. A complaint appears here once a reviewer records an adverse-event fact of YES or UNKNOWN.',
  more: (n: number): string =>
    `${plural(n, 'more complaint', 'more complaints')} with an open clock ${word(n, 'is', 'are')} not listed.`,
  loading: 'Loading reporting clocks',
  failed: 'Reporting clocks did not load',
  retry: 'Try again',
  refresh: 'Refresh',
  /** I2: said when the project had more flagged complaints than one read takes. */
  truncated:
    'This project has more flagged complaints than Nightround reads at once, so older ones may be missing from this list.',
  readOn: (today: string): string => `Statuses as of ${today}.`,
} as const;

/** What the status region says after a change (WCAG 4.1.3). */
export interface Announced extends Pick<Counts, 'total' | 'reviewed' | 'candidates' | 'held'> {
  scanId: string;
  status: ScanStatus;
}

const tenth = (a: Announced) =>
  a.total && a.total > 0 ? Math.floor((a.reviewed * 10) / a.total) : -1;

/**
 * Progress is read out at most once per tenth of the window, each change in the finding counts at
 * once, and the end of the round. Nothing on the first paint, across two rounds, or when nothing
 * moved.
 */
export function progressAnnouncement(before: Announced | null, after: Announced): string {
  if (!before || before.scanId !== after.scanId) return '';
  if (before.status === 'running' && after.status !== 'running') {
    if (after.status === 'done') return `Night round finished. ${summarySentence(after)}`;
    return after.status === 'partial'
      ? 'The night round stopped early.'
      : 'The night round failed.';
  }
  if (after.status !== 'running') return '';
  const said: string[] = [];
  if (tenth(after) > tenth(before) && after.total) {
    said.push(
      `Reviewed ${after.reviewed} of ${plural(after.total, 'closed request', 'closed requests')}.`,
    );
  }
  if (complaintCount(after) !== complaintCount(before) || after.held !== before.held) {
    const found = [];
    const complaints = complaintCount(after);
    if (complaints > 0 || after.held === 0) found.push(complaintsText(complaints));
    if (after.held > 0) found.push(plural(after.held, 'harm mention held', 'harm mentions held'));
    said.push(`Found so far: ${found.join(', ')}.`);
  }
  return said.join(' ');
}
