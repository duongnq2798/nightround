import { readFileSync } from 'node:fs';
import { CATEGORIES, TRI } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { toView } from '../../src/domain/determination';
import {
  CATEGORY_ORDER,
  DECISION_SUPPORT,
  daysBetween,
  evidenceSource,
  LOAD_FAILED,
  LOT_LINK_HINT,
  lotLine,
  lotsBeyondDevices,
  lotsWithComplaints,
  mirrorMessage,
  nightRoundPath,
  openTab,
  reportabilityText,
  rulesOnlyNote,
  shortTime,
  statusChip,
  TRI_ORDER,
  udiLine,
  verdictAppearance,
  verdictLabel,
} from '../../static/app/src/shared/labels';
import { record } from '../factories';

const view = toView(record(), 'Dana');

describe('DECISION_SUPPORT', () => {
  it('is the README sentence, word for word', () => {
    const readme = readFileSync(new URL('../../../../README.md', import.meta.url), 'utf8');
    expect(readme.replaceAll('**', '')).toContain(DECISION_SUPPORT);
  });
});

describe('statusChip', () => {
  it('asks for a determination until a matching one exists', () => {
    expect(statusChip({ determination: null, mirror: 'none' })).toEqual({
      text: 'Determination required',
      appearance: 'moved',
    });
    expect(statusChip({ determination: view, mirror: 'no-property' }).text).toBe(
      'Determination required',
    );
    expect(statusChip({ determination: null, mirror: 'no-record' }).text).toBe(
      'Determination required',
    );
  });
  it('shows the outcome when the record and the property agree', () => {
    expect(statusChip({ determination: view, mirror: 'ok' })).toEqual({
      text: 'Complaint',
      appearance: 'removed',
    });
    const routine = { ...view, outcome: 'NOT_COMPLAINT' as const };
    expect(statusChip({ determination: routine, mirror: 'ok' })).toEqual({
      text: 'Not a complaint',
      appearance: 'success',
    });
  });
});

describe('verdicts, categories and facts', () => {
  it('labels each verdict', () => {
    expect(verdictLabel('likely')).toBe('Complaint likely');
    expect(verdictLabel('unlikely')).toBe('Complaint unlikely');
    expect(verdictAppearance('possible')).toBe('moved');
    expect(verdictAppearance('unlikely')).toBe('default');
  });
  it('keeps the contract’s display order without importing it at run time', () => {
    expect(CATEGORY_ORDER).toEqual([...CATEGORIES]);
    expect(TRI_ORDER).toEqual([...TRI]);
  });
  it('names where a quote came from', () => {
    expect(evidenceSource('description')).toBe('From the description');
    expect(evidenceSource('comment:10042')).toBe('From comment 10042');
  });
});

describe('mirrorMessage (spec §4 principle)', () => {
  it('says nothing when there is nothing to compare or both agree', () => {
    expect(mirrorMessage('none')).toBeNull();
    expect(mirrorMessage('ok')).toBeNull();
  });
  it('names a mismatch the way the spec does', () => {
    expect(mirrorMessage('mismatch')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('no-record')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('invalid')?.title).toBe('Determination record mismatch');
    expect(mirrorMessage('no-property')?.title).toBe('Determination not on the request');
  });
});

describe('reportability (spec §6.1)', () => {
  it('counts whole days since day 0, never below zero', () => {
    expect(daysBetween('2026-11-28', '2026-11-30')).toBe(2);
    expect(daysBetween('2026-12-01', '2026-11-30')).toBe(0);
    expect(daysBetween('not a date', '2026-11-30')).toBe(0);
  });
  it('names both regulations and the day count', () => {
    expect(reportabilityText(1)).toBe(
      'Reportability assessment needed: FDA 21 CFR 803 / EU MDR Art. 87, 1 day since day 0',
    );
    expect(reportabilityText(3)).toMatch(/3 days since day 0$/);
  });
});

describe('udiLine', () => {
  it('lists the parts and flags a failed check digit', () => {
    expect(
      udiLine({
        issuer: 'GS1',
        di: '09520000123451',
        lot: '2406A',
        expiry: '2027-12-31',
        valid: true,
      }),
    ).toBe('GS1 DI 09520000123451 · lot 2406A · expires 2027-12-31');
    expect(udiLine({ issuer: 'GS1', di: '09520000123452', valid: false })).toBe(
      'GS1 DI 09520000123452 · check failed, low confidence',
    );
  });
});

// Task 14 design critique: the triage card printed the lot of a device line again on its own line.
describe('lotsBeyondDevices', () => {
  const device = { issuer: 'GS1', di: '09520000123451', lot: '2406A', valid: true } as const;

  it('leaves out a lot that a device line already shows', () => {
    expect(lotsBeyondDevices(['2406A'], [device])).toEqual([]);
    expect(lotsBeyondDevices(['2406A', 'B7731'], [device])).toEqual(['B7731']);
  });

  it('keeps every lot when no device line shows one', () => {
    expect(lotsBeyondDevices(['2406A'], [])).toEqual(['2406A']);
    expect(lotsBeyondDevices(['2406A'], [{ ...device, lot: undefined }])).toEqual(['2406A']);
  });
});

describe('rulesOnlyNote and shortTime', () => {
  it('explains why the LLM was not used', () => {
    expect(rulesOnlyNote({ enabled: false, usedToday: 0, cap: 300 })).toMatch(/switched off/);
    expect(rulesOnlyNote({ enabled: true, usedToday: 300, cap: 300 })).toMatch(/daily LLM limit/);
    expect(rulesOnlyNote({ enabled: true, usedToday: 300, cap: 300 })).toMatch(
      /resets at 00:00 UTC/,
    );
    expect(rulesOnlyNote({ enabled: true, usedToday: 2, cap: 300 })).toMatch(/could not be used/);
  });
  it('shows a UTC time to the minute', () => {
    expect(shortTime('2026-11-30T04:05:06.000Z')).toBe('2026-11-30 04:05 UTC');
  });
});

describe('LOAD_FAILED', () => {
  it('says what happened and what to do, apart from the raw message', () => {
    expect(LOAD_FAILED.title).toBe('Nightround did not load');
    expect(LOAD_FAILED.hint).toBe(
      'Jira can take a few seconds to start the app, most often just after an update. Try again; if it keeps failing, reload the page.',
    );
  });
});

// Plan 4 R16: the lot line under the device line, linked to the Night round page.
describe('lotLine', () => {
  it('counts one complaint in the singular, with no flag', () => {
    expect(lotLine({ lot: '2406A', complaints: 1, considerCapa: false })).toBe(
      'Lot 2406A: 1 complaint in 30 days',
    );
  });
  it('counts three complaints and adds the flag', () => {
    expect(lotLine({ lot: '2406A', complaints: 3, considerCapa: true })).toBe(
      'Lot 2406A: 3 complaints in 30 days · Consider CAPA',
    );
  });
  it('gives a line only to lots with complaints; the others stay on the plain lot line', () => {
    const lots = [
      { lot: '2406A', complaints: 3, considerCapa: true },
      { lot: 'B7731', complaints: 0, considerCapa: false },
    ];
    expect(lotsWithComplaints(lots).map((l) => l.lot)).toEqual(['2406A']);
  });
});

describe('nightRoundPath', () => {
  const appId = '7d76671e-1b94-44a5-a0b5-78e5950f669b';
  const envId = '0c1d2e3f-4a5b-4c6d-8e7f-901234567890';
  const context = {
    localId: `ari:cloud:ecosystem::extension/${appId}/${envId}/static/nightround-panel`,
    environmentId: envId,
    extension: { project: { key: 'CORV' } },
  };

  it('builds the Night round queue page route from the app, environment and project', () => {
    expect(nightRoundPath(context)).toBe(
      `/jira/servicedesk/projects/CORV/queues/apps/${appId}/${envId}`,
    );
  });
  it('gives no route when the context cannot name all three, so the line stays plain text', () => {
    expect(nightRoundPath({ ...context, localId: 'b1c2d3e4' })).toBeNull();
    expect(nightRoundPath({ ...context, extension: {} })).toBeNull();
    expect(nightRoundPath({ ...context, extension: { project: { key: 'corv/../x' } } })).toBeNull();
    expect(nightRoundPath({ ...context, environmentId: 'not an id' })).toBeNull();
    expect(nightRoundPath({})).toBeNull();
  });
  it('takes the environment from the extension ID when the context leaves it out', () => {
    const { environmentId: _left, ...rest } = context;
    expect(nightRoundPath(rest)).toBe(
      `/jira/servicedesk/projects/CORV/queues/apps/${appId}/${envId}`,
    );
  });
  it('opens the Lots tab when asked: the lot line lands where the lot is counted (M-g)', () => {
    expect(nightRoundPath(context, 'lots')).toBe(
      `/jira/servicedesk/projects/CORV/queues/apps/${appId}/${envId}/lots`,
    );
    expect(LOT_LINK_HINT).toBe(', opens the Lots tab of the Night round page');
  });
});

describe('openTab', () => {
  it('reads the Lots tab from the page route, and Findings from anything else', () => {
    expect(openTab('/lots')).toBe('lots');
    expect(openTab('/lots/')).toBe('lots');
    expect(openTab('lots')).toBe('lots');
    expect(openTab('/')).toBe('findings');
    expect(openTab('')).toBe('findings');
    expect(openTab(undefined)).toBe('findings');
    expect(openTab('/lotsx')).toBe('findings');
    expect(openTab('/x/lots/y')).toBe('findings');
  });
});
