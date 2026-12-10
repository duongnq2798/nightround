import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FindingView, ReopenResult, ScanView } from '../../src/api-types';
import { SCAN_WINDOWS } from '../../src/domain/settings';
import {
  capsLine,
  closedLine,
  DECISION_SUPPORT,
  doneDetail,
  emptyResult,
  failedNotice,
  GROUPS,
  INTRO_WHY,
  LOTS,
  NOT_ACTIVE,
  notVisibleLine,
  PAGE,
  partialNotice,
  progressAnnouncement,
  progressLine,
  QUEUE_LOAD_HINT,
  REOPEN,
  REPORTING_TAB,
  reopenConfirm,
  reopenResultLine,
  reopenSummary,
  startWindow,
  statusLine,
  summaryFigures,
  summarySentence,
  sweepLabel,
  WINDOWS,
} from '../../static/app/src/queue/queue-labels';
import { LOAD_FAILED } from '../../static/app/src/shared/labels';

const counts = (over: Partial<Parameters<typeof progressLine>[0]> = {}) => ({
  total: 412,
  reviewed: 180,
  skipped: 0,
  evaluated: 2,
  candidates: 6,
  held: 1,
  ...over,
});

const scan = (over: Partial<ScanView> = {}): ScanView => ({
  id: 's1',
  seq: 3,
  status: 'done',
  windowDays: 90,
  startedAt: '2026-12-01T14:00:05.000Z',
  finishedAt: '2026-12-01T14:01:52.000Z',
  total: 412,
  capped: false,
  reviewed: 412,
  skipped: 0,
  evaluated: 2,
  candidates: 11,
  held: 4,
  llmCalls: 23,
  error: null,
  ...over,
});

const finding = (over: Partial<FindingView> = {}): FindingView => ({
  issueKey: 'CORV-12',
  summary: 'How do I change the cartridge?',
  resolvedAt: '2026-11-14T09:30:00.000Z',
  closedBy: 'acc-1',
  closedByName: 'Dana Lee',
  verdict: 'possible',
  score: 40,
  harmSignal: false,
  held: false,
  quote: 'the cartridge leaked again',
  quoteSource: 'description',
  categories: [],
  lots: [],
  mode: 'hybrid',
  status: 'open',
  actorName: null,
  reason: null,
  updatedAt: '2026-12-01T14:01:00.000Z',
  position: 17,
  carriedFrom: null,
  ...over,
});

describe('the progress line (spec §6.2, ruling 2)', () => {
  it('reads as the spec writes it, with the possible complaints net of the held ones', () => {
    expect(progressLine(counts())).toBe(
      'Reviewed 180 / 412 closed requests · 2 already evaluated · 5 possible missed complaints · 1 harm mention held',
    );
  });

  it('says it is still finding the closed requests while the total is unknown', () => {
    expect(
      progressLine(counts({ total: null, reviewed: 0, evaluated: 0, candidates: 0, held: 0 })),
    ).toBe('Finding closed requests…');
  });

  it('starts from 0 once the total is known, and drops the parts that are still 0', () => {
    expect(progressLine(counts({ reviewed: 0, evaluated: 0, candidates: 0, held: 0 }))).toBe(
      'Reviewed 0 / 412 closed requests',
    );
  });

  it('says so when no request was closed in the window', () => {
    expect(
      progressLine(counts({ total: 0, reviewed: 0, evaluated: 0, candidates: 0, held: 0 })),
    ).toBe('No requests were closed in this window.');
  });

  it('uses the singular for 1 in every part', () => {
    expect(
      progressLine({ total: 1, reviewed: 1, skipped: 0, evaluated: 1, candidates: 2, held: 1 }),
    ).toBe(
      'Reviewed 1 / 1 closed request · 1 already evaluated · 1 possible missed complaint · 1 harm mention held',
    );
  });

  it('uses the plural for many in every part', () => {
    expect(
      progressLine({
        total: 412,
        reviewed: 412,
        skipped: 0,
        evaluated: 3,
        candidates: 11,
        held: 4,
      }),
    ).toBe(
      'Reviewed 412 / 412 closed requests · 3 already evaluated · 7 possible missed complaints · 4 harm mentions held',
    );
  });

  it('keeps the held mentions when no possible complaint is found yet', () => {
    expect(progressLine(counts({ evaluated: 0, candidates: 2, held: 2 }))).toBe(
      'Reviewed 180 / 412 closed requests · 2 harm mentions held',
    );
  });
});

describe('the caps line', () => {
  const caps = (scansToday: number, llm = { enabled: true, usedToday: 41, cap: 300 }) =>
    capsLine({ scansToday, maxScansPerDay: 3, llm });

  it('says the night rounds left today and the LLM calls used', () => {
    expect(caps(1)).toBe('2 of 3 night rounds left today. LLM: 41 of 300 calls used.');
    expect(caps(2)).toBe('1 of 3 night rounds left today. LLM: 41 of 300 calls used.');
  });

  it('says when the next round can start once none is left', () => {
    expect(caps(3)).toBe(
      'No night rounds left today; the next can start after 00:00 UTC. LLM: 41 of 300 calls used.',
    );
    expect(caps(4)).toMatch(/^No night rounds left today/);
  });

  it('says a round runs on rules only when the LLM is off or its daily limit is reached', () => {
    expect(caps(0, { enabled: false, usedToday: 0, cap: 300 })).toBe(
      '3 of 3 night rounds left today. LLM: switched off, so a round uses rules only.',
    );
    expect(caps(0, { enabled: true, usedToday: 300, cap: 300 })).toBe(
      '3 of 3 night rounds left today. LLM: daily limit of 300 calls reached, so a round uses rules only.',
    );
  });
});

describe('the reopen confirm step', () => {
  it('names one request in the singular, with the exact internal note', () => {
    expect(reopenConfirm(1, 3)).toEqual({
      title: 'Reopen 1 request for determination?',
      body: 'It moves back to an open status, as you, with this internal note: “Reopened by Night round #3: possible unevaluated complaint.” Nightround then triages it again.',
      confirm: 'Reopen 1 request',
    });
  });

  it('names the count for many', () => {
    expect(reopenConfirm(3, 12)).toEqual({
      title: 'Reopen 3 requests for determination?',
      body: 'Each moves back to an open status, as you, with this internal note: “Reopened by Night round #12: possible unevaluated complaint.” Nightround then triages each one again.',
      confirm: 'Reopen 3 requests',
    });
  });
});

describe('reopen results, said per request and in sum', () => {
  const ok = (key: string, message: string | null = null): ReopenResult => ({
    issueKey: key,
    ok: true,
    message,
  });
  const failed = (key: string, message: string | null): ReopenResult => ({
    issueKey: key,
    ok: false,
    message,
  });

  it('sums up an all-good, a mixed and a refused batch', () => {
    expect(reopenSummary([ok('A-1')])).toBe('1 request reopened for determination.');
    expect(reopenSummary([ok('A-1'), ok('A-2'), ok('A-3')])).toBe(
      '3 requests reopened for determination.',
    );
    expect(reopenSummary([ok('A-1'), ok('A-2'), failed('A-3', 'No transition.')])).toBe(
      '2 of 3 requests reopened. 1 could not be reopened; its card says why.',
    );
    expect(reopenSummary([ok('A-1'), failed('A-2', 'x'), failed('A-3', 'y')])).toBe(
      '1 of 3 requests reopened. 2 could not be reopened; each card says why.',
    );
    expect(reopenSummary([failed('A-1', 'x')])).toBe(
      'The request was not reopened; its card says why.',
    );
    expect(reopenSummary([failed('A-1', 'x'), failed('A-2', 'y')])).toBe(
      'No request was reopened; each card says why.',
    );
  });

  it('shows each request its own result, in place', () => {
    expect(reopenResultLine(ok('A-1'))).toBe('Reopened for determination.');
    expect(reopenResultLine(ok('A-1', 'Reopened, but the note could not be added.'))).toBe(
      'Reopened, but the note could not be added.',
    );
    expect(reopenResultLine(failed('A-1', 'No transition back to an open status.'))).toBe(
      'Not reopened: No transition back to an open status.',
    );
    expect(reopenResultLine(failed('A-1', null))).toBe('Not reopened: Jira refused the change.');
  });
});

describe('finished, partial, failed and empty states', () => {
  it('states the 10-second moment from the scan counts', () => {
    expect(summarySentence(scan())).toBe(
      '412 closed requests reviewed → 7 possible missed complaints, plus 4 harm mentions held for a person.',
    );
    expect(summarySentence(scan({ total: 1, reviewed: 1, candidates: 2, held: 1 }))).toBe(
      '1 closed request reviewed → 1 possible missed complaint, plus 1 harm mention held for a person.',
    );
    expect(summarySentence(scan({ candidates: 7, held: 0 }))).toBe(
      '412 closed requests reviewed → 7 possible missed complaints.',
    );
    expect(summarySentence(scan({ candidates: 0, held: 0 }))).toBe(
      '412 closed requests reviewed → no possible missed complaints.',
    );
  });

  it('shows the figures row, leaving out held mentions when there are none', () => {
    expect(summaryFigures(scan())).toEqual([
      { key: 'reviewed', value: 412, label: 'closed requests reviewed' },
      { key: 'complaints', value: 7, label: 'possible missed complaints' },
      { key: 'held', value: 4, label: 'harm mentions held for a person' },
    ]);
    expect(summaryFigures(scan({ candidates: 1, held: 0 })).map((f) => f.label)).toEqual([
      'closed requests reviewed',
      'possible missed complaint',
    ]);
  });

  it('adds what the figures leave out: evaluated requests, LLM calls and the 500 cap', () => {
    expect(doneDetail(scan())).toBe('2 already evaluated, not reviewed again · 23 LLM calls');
    expect(doneDetail(scan({ evaluated: 0, llmCalls: 1, capped: true }))).toBe(
      '1 LLM call · Only the newest 500 closed requests were reviewed (the limit for one round).',
    );
    expect(doneDetail(scan({ evaluated: 0, llmCalls: 0 }))).toBe('No LLM calls');
  });

  it('says a partial round stopped early, how far it got, why, and what to do', () => {
    expect(partialNotice(scan({ status: 'partial', reviewed: 180, error: 'Jira 503' }))).toEqual({
      title: 'This night round stopped early',
      body: 'It reviewed 180 of 412 closed requests before it stopped. The findings below come from that part. Start a new night round to review the whole window.',
      reason: 'Reason: Jira 503',
    });
    expect(partialNotice(scan({ status: 'partial', reviewed: 0, total: null })).body).toBe(
      'It stopped before it found the closed requests. Start a new night round to review the window.',
    );
    expect(partialNotice(scan({ status: 'partial', error: null })).reason).toBe(
      'Reason: no progress for 15 minutes.',
    );
  });

  it('says a failed round could not start, and why', () => {
    expect(failedNotice(scan({ status: 'failed', error: 'Queue unavailable' }))).toEqual({
      title: 'This night round could not run',
      body: 'Start a new night round to try again.',
      reason: 'Reason: Queue unavailable',
    });
  });

  it('says plainly when a finished round found nothing', () => {
    expect(emptyResult(scan({ candidates: 0, held: 0 }))).toEqual({
      title: 'No possible missed complaints',
      body: 'Nightround found none among the 412 closed requests it reviewed.',
    });
    expect(emptyResult(scan({ total: 0, reviewed: 0, candidates: 0, held: 0 })).body).toBe(
      'No requests were closed in the last 90 days, so there was nothing to review.',
    );
  });

  it('does not say all clear when findings exist that the user cannot view', () => {
    const hidden = emptyResult(scan({ candidates: 2, held: 0 }), 2);
    expect(hidden.title).toBe('No findings you can view');
    expect(hidden.body).toBe(
      'This night round found findings, but none are on requests you can view.',
    );
    expect(`${hidden.title}${hidden.body}`).not.toContain('No possible missed');
    // A failed or partial round keeps its own notice.
    expect(emptyResult(scan({ status: 'failed', error: 'boom' }), 2).title).toBe(
      failedNotice(scan({ error: 'boom' })).title,
    );
  });

  it('does not say all clear after a round that did not finish', () => {
    const failed = emptyResult(scan({ status: 'failed', total: null, reviewed: 0, error: 'boom' }));
    expect(failed.title).toBe(failedNotice(scan({ error: 'boom' })).title);
    expect(failed.body).toBe('Start a new night round to try again.');
    const partial = emptyResult(scan({ status: 'partial', total: 412, reviewed: 100 }));
    expect(partial.title).toBe('This night round stopped early');
    expect(partial.body).toContain('It reviewed 100 of 412 closed requests before it stopped.');
    expect(`${failed.title}${failed.body}${partial.title}${partial.body}`).not.toContain(
      'No possible missed',
    );
  });

  it('states the Consider CAPA threshold in words, with its number', () => {
    expect(LOTS.threshold(3, 30)).toBe(
      '“Consider CAPA” appears when a lot has 3 or more complaints in 30 days.',
    );
    expect(LOTS.threshold(1, 30)).toBe(
      '“Consider CAPA” appears when a lot has 1 or more complaint in 30 days.',
    );
  });

  it('counts the findings the user cannot see', () => {
    expect(notVisibleLine(1)).toBe(
      '1 finding is on a request you cannot view or that no longer exists, so it is not shown.',
    );
    expect(notVisibleLine(2)).toBe(
      '2 findings are on requests you cannot view or that no longer exist, so they are not shown.',
    );
  });
});

describe('fixed sentences', () => {
  it('keeps the not-active text word for word', () => {
    expect(NOT_ACTIVE).toBe(
      'Nightround is not active for this project. A Jira admin can turn it on in Apps → Nightround setup.',
    );
  });

  it('shows the decision-support sentence word for word', () => {
    expect(DECISION_SUPPORT).toBe(
      'Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.',
    );
  });

  it('names the Beta Bionics letter as the public example, in one sentence', () => {
    expect(INTRO_WHY).toContain('Beta Bionics');
    expect(INTRO_WHY.match(/[.!?](\s|$)/g)).toHaveLength(1);
  });

  it('says the held group is a safety hold: harm, judged unrelated, a person decides', () => {
    expect(GROUPS.held.title).toBe('Harm mentions held for a person');
    expect(GROUPS.held.body).toBe(
      'These mention harm that the model judged unrelated to the device. The model never clears harm on its own, so a person reads each one and decides.',
    );
  });
});

describe('a finding card', () => {
  it('says when the request was closed and by whom', () => {
    expect(closedLine(finding())).toBe('Closed 2026-11-14 by Dana Lee');
    expect(closedLine(finding({ closedByName: null }))).toBe(
      'Closed 2026-11-14 by a user Jira did not name',
    );
    expect(closedLine(finding({ closedBy: null, closedByName: null }))).toBe('Closed 2026-11-14');
    expect(closedLine(finding({ resolvedAt: null, closedBy: null, closedByName: null }))).toBe(
      'Closed, date not recorded',
    );
  });

  it('says the status: open, reopened by whom and when, dismissed by whom with the reason', () => {
    expect(statusLine(finding())).toBe('Open');
    expect(statusLine(finding({ status: 'reopened', actorName: 'Sam Roe' }))).toBe(
      'Reopened by Sam Roe on 2026-12-01',
    );
    expect(statusLine(finding({ status: 'reopened' }))).toBe('Reopened on 2026-12-01');
    expect(
      statusLine(finding({ status: 'dismissed', actorName: 'Sam Roe', reason: 'Duplicate' })),
    ).toBe('Dismissed by Sam Roe on 2026-12-01: Duplicate');
  });
});

describe('status messages (WCAG 4.1.3)', () => {
  const at = (over: Partial<Parameters<typeof progressAnnouncement>[1]> = {}) => ({
    scanId: 's1',
    status: 'running' as const,
    total: 400,
    reviewed: 0,
    candidates: 0,
    held: 0,
    ...over,
  });

  it('says nothing on the first paint or when nothing moved', () => {
    expect(progressAnnouncement(null, at({ reviewed: 200 }))).toBe('');
    expect(progressAnnouncement(at({ reviewed: 200 }), at({ reviewed: 200 }))).toBe('');
  });

  it('reads the progress out at most once per tenth of the window', () => {
    expect(progressAnnouncement(at({ reviewed: 10 }), at({ reviewed: 30 }))).toBe('');
    expect(progressAnnouncement(at({ reviewed: 30 }), at({ reviewed: 40 }))).toBe(
      'Reviewed 40 of 400 closed requests.',
    );
    expect(progressAnnouncement(at({ reviewed: 40 }), at({ reviewed: 79 }))).toBe('');
    expect(progressAnnouncement(at({ reviewed: 79 }), at({ reviewed: 130 }))).toBe(
      'Reviewed 130 of 400 closed requests.',
    );
  });

  it('reads out each change in the finding counts', () => {
    expect(progressAnnouncement(at({ reviewed: 10 }), at({ reviewed: 20, candidates: 1 }))).toBe(
      'Found so far: 1 possible missed complaint.',
    );
    expect(
      progressAnnouncement(
        at({ reviewed: 30, candidates: 1 }),
        at({ reviewed: 40, candidates: 3, held: 1 }),
      ),
    ).toBe(
      'Reviewed 40 of 400 closed requests. Found so far: 2 possible missed complaints, 1 harm mention held.',
    );
  });

  it('says when the round finishes or stops', () => {
    expect(
      progressAnnouncement(
        at({ reviewed: 390, candidates: 11, held: 4 }),
        at({ status: 'done', reviewed: 400, candidates: 11, held: 4 }),
      ),
    ).toBe(
      'Night round finished. 400 closed requests reviewed → 7 possible missed complaints, plus 4 harm mentions held for a person.',
    );
    expect(
      progressAnnouncement(at({ reviewed: 90 }), at({ status: 'partial', reviewed: 90 })),
    ).toBe('The night round stopped early.');
  });

  it('stays quiet across two different rounds', () => {
    expect(progressAnnouncement(at({ scanId: 'old' }), at({ reviewed: 400 }))).toBe('');
  });
});

describe('startWindow', () => {
  it('keeps the window of the last round, so a 365-day round does not reset the choice (M-g)', () => {
    expect(startWindow({ windowDays: 90, scan: { windowDays: 365 } })).toBe(365);
    expect(startWindow({ windowDays: 90, scan: { windowDays: 30 } })).toBe(30);
  });
  it('uses the settings default before the first round or for a window no longer offered', () => {
    expect(startWindow({ windowDays: 90, scan: null })).toBe(90);
    expect(startWindow({ windowDays: 90, scan: { windowDays: 60 } })).toBe(90);
  });
});

describe('WINDOWS', () => {
  it('offers exactly the windows the service accepts (the page cannot import zod)', () => {
    expect([...WINDOWS]).toEqual([...SCAN_WINDOWS]);
  });
});

describe('skipped requests (R16)', () => {
  it('says how many could not be read in the live line, right after the reviewed count', () => {
    expect(progressLine(counts({ skipped: 2 }))).toBe(
      'Reviewed 180 / 412 closed requests · 2 could not be read · 2 already evaluated · 5 possible missed complaints · 1 harm mention held',
    );
    expect(progressLine(counts())).not.toContain('could not be read');
  });

  it('leads the done detail with them, and why', () => {
    expect(doneDetail(scan({ skipped: 1 }))).toBe(
      '1 could not be read (deleted, moved or hidden since the round listed them) · 2 already evaluated, not reviewed again · 23 LLM calls',
    );
  });

  it('never titles a round with skipped requests and no finding as an all-clear', () => {
    expect(emptyResult(scan({ candidates: 0, held: 0, reviewed: 409, skipped: 3 }))).toEqual({
      title: 'Not every request could be read',
      body: 'Nightround found none among the 409 closed requests it read, but 3 could not be read, so this is not an all-clear. Start a new night round to try them again.',
    });
    expect(emptyResult(scan({ candidates: 0, held: 0, skipped: 0 })).title).toBe(
      'No possible missed complaints',
    );
  });

  it('names them in the sweep’s text alternative', () => {
    expect(sweepLabel(counts({ skipped: 2 }))).toBe(
      '412 marks, one per closed request in review order, 180 reviewed, 2 could not be read; marked: 5 possible missed complaints and 1 harm mention held.',
    );
  });
});

describe('carried dismissals (R15)', () => {
  it('names the round the dismissal came from', () => {
    expect(
      statusLine(
        finding({
          status: 'dismissed',
          actorName: 'Rae Reviewer',
          reason: 'Asked about a spare patch',
          updatedAt: '2026-11-30T09:00:00.000Z',
          carriedFrom: 11,
        }),
      ),
    ).toBe('Dismissed in night round #11 by Rae Reviewer on 2026-11-30: Asked about a spare patch');
  });

  it('keeps the plain line for a dismissal made in this round', () => {
    expect(
      statusLine(
        finding({
          status: 'dismissed',
          actorName: 'Rae Reviewer',
          reason: 'Duplicate',
          updatedAt: '2026-11-30T09:00:00.000Z',
        }),
      ),
    ).toBe('Dismissed by Rae Reviewer on 2026-11-30: Duplicate');
  });
});

describe('the queue page’s load-failure hint (R18)', () => {
  it('adds the agent role as a likely cause, after the generic hint', () => {
    expect(QUEUE_LOAD_HINT).toBe(
      `${LOAD_FAILED.hint} A likely cause: Night round opens only for agents of this service project. If you are not one, ask a project admin to add you.`,
    );
  });
});

describe('the Lots tab reads its window (R20)', () => {
  it('says the configured number of days in every line that names the window', () => {
    expect(LOTS.intro(30)).toBe(
      'Complaints recorded on each lot in this project in the last 30 days, with the open findings of the latest night round that name the lot.',
    );
    expect(LOTS.caption(45)).toBe('Lots with complaints in the last 45 days');
    expect(LOTS.columns.complaints(45)).toBe('Complaints, 45 days');
    expect(LOTS.empty(45)).toBe(
      'No complaints on any lot in the last 45 days. A lot appears here once a reviewer records a complaint that names it.',
    );
  });
});

describe('the Reporting tab (spec 2026-12-11)', () => {
  it('names the tab and says what it lists, without deciding reportability', () => {
    expect(PAGE.tabs.reporting).toBe('Reporting');
    expect(REPORTING_TAB.intro).toBe(
      'Complaints of this project with an open reporting clock, nearest deadline first. Each date is a deadline if the event is reportable; a person decides, in the request panel. Clocks that apply only under a condition, such as remedial action or a public health threat, are listed with their condition in the request panel.',
    );
    expect(REPORTING_TAB.caption).toBe('Complaints with an open reporting clock');
    expect(Object.values(REPORTING_TAB.columns)).toEqual([
      'Request',
      'Summary',
      'Nearest deadline',
      'Due',
      'Status',
      'Open deadlines',
    ]);
    expect(REPORTING_TAB.empty).toBe(
      'No complaint of this project has an open reporting clock. A complaint appears here once a reviewer records an adverse-event fact of YES or UNKNOWN.',
    );
    expect(REPORTING_TAB.more(1)).toBe('1 more complaint with an open clock is not listed.');
    expect(REPORTING_TAB.more(12)).toBe('12 more complaints with an open clock are not listed.');
    expect(REPORTING_TAB.truncated).toBe(
      'This project has more flagged complaints than Nightround reads at once, so older ones may be missing from this list.',
    );
    expect(REPORTING_TAB.readOn('2026-12-11')).toBe('Statuses as of 2026-12-11.');
    expect(REPORTING_TAB.refresh).toBe('Refresh');
  });

  it('keeps the tab copy out of the component', () => {
    const body = readFileSync(
      new URL('../../static/app/src/queue/Reporting.tsx', import.meta.url),
      'utf8',
    );
    expect(body).toContain('REPORTING_TAB.caption');
    expect(body).toContain("call<ReportingPage>('getReporting', { localToday: localToday() })");
  });

  it('reloads each time the tab is opened again, and offers Refresh (review M4)', () => {
    const body = readFileSync(
      new URL('../../static/app/src/queue/Reporting.tsx', import.meta.url),
      'utf8',
    );
    expect(body).toMatch(/if \(!active\) return;\s*void load\(\);/);
    expect(body).toContain('{REPORTING_TAB.refresh}');
    expect(body).toContain('{REPORTING_TAB.truncated}');
  });
});

describe('the Lots tab before any night round (Task 14)', () => {
  const read = (file: string) =>
    readFileSync(new URL(`../../static/app/src/queue/${file}`, import.meta.url), 'utf8');

  it('says no round has run instead of counting 0 open findings', () => {
    expect(LOTS.noRound).toBe('No round yet');
    expect(read('Lots.tsx')).toContain('{hasRound ? lot.openFindings : LOTS.noRound}');
    expect(read('App.tsx')).toMatch(/<Lots\b[^>]*\bhasRound=\{scan !== null\}/);
  });
});

describe('the findings of the light first load arrive (Task 14, WCAG 4.1.3)', () => {
  it('says so in the status region when the spinner gives way', () => {
    expect(PAGE.findingsLoaded).toBe('Findings loaded.');
    const app = readFileSync(
      new URL('../../static/app/src/queue/App.tsx', import.meta.url),
      'utf8',
    );
    expect(app).toMatch(
      /setState\(\(current\) => withFindings\(current, page\)\);\s*setStatus\(PAGE\.findingsLoaded\);/,
    );
  });
});

describe('a failed reopen chunk (R21)', () => {
  it('tells the user to reload', () => {
    expect(REOPEN.chunkFailed('The request timed out.')).toBe(
      'The request timed out. Reload the page and try again.',
    );
  });
});
