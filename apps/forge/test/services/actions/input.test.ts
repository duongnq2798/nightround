import { describe, expect, it } from 'vitest';
import { parseSettings } from '../../../src/domain/settings';
import {
  capped,
  FindUnevaluatedInput,
  IssueKeyOnly,
  LotSummaryInput,
  projectFor,
  projectForCaller,
  ResultsInput,
  TextOnly,
} from '../../../src/services/actions/input';
import { userParse } from '../../../src/services/errors';
import { actionDeps } from '../../action-helpers';
import { snapshot } from '../../factories';

const DAYS = 'Give the days as a whole number from 1 to 365.';

describe('action inputs from an LLM caller (Review Focus 4)', () => {
  it('coerces days sent as a string, and reads blanks and null as absent', () => {
    expect(userParse(FindUnevaluatedInput, { days: '90' })).toEqual({ days: 90 });
    expect(userParse(FindUnevaluatedInput, { days: '', projectKey: '  ' })).toEqual({});
    expect(userParse(FindUnevaluatedInput, { days: null, projectKey: null })).toEqual({});
  });

  it('refuses 0, 400, 1.5 and words for days, saying what to send', () => {
    for (const days of [0, 400, 1.5, 'ninety']) {
      expect(() => userParse(FindUnevaluatedInput, { days }), String(days)).toThrow(DAYS);
    }
  });

  it('trims and upper-cases keys before it checks them', () => {
    expect(userParse(IssueKeyOnly, { issueKey: 'corv-12 ' })).toEqual({ issueKey: 'CORV-12' });
    expect(userParse(FindUnevaluatedInput, { projectKey: ' corv' })).toEqual({
      projectKey: 'CORV',
    });
    expect(userParse(LotSummaryInput, { lot: ' 2406a ' })).toEqual({ lot: '2406A' });
    expect(() => userParse(IssueKeyOnly, { issueKey: 'CORV 12' })).toThrow(
      'Give a request key such as CORV-123.',
    );
    expect(() => userParse(IssueKeyOnly, {})).toThrow('Give a request key such as CORV-123.');
    expect(() => userParse(FindUnevaluatedInput, { projectKey: 'CORV-1' })).toThrow(
      'Give a project key such as CORV.',
    );
  });

  it('takes at most 20,000 characters of text after trimming, and refuses blank text', () => {
    expect(userParse(TextOnly, { text: `  ${'x'.repeat(20_000)}  ` }).text).toHaveLength(20_000);
    expect(() => userParse(TextOnly, { text: 'x'.repeat(25_000) })).toThrow(
      'Send at most 20,000 characters.',
    );
    expect(() => userParse(TextOnly, { text: '   ' })).toThrow('Send the text to read.');
    expect(() => userParse(TextOnly, {})).toThrow('Send the text to read.');
  });

  it('reads a number sent for a lot or a night round ID as text, and refuses other non-text', () => {
    expect(userParse(LotSummaryInput, { lot: 2406 })).toEqual({ lot: '2406' });
    expect(userParse(ResultsInput, { scanId: 3 })).toEqual({ scanId: '3' });
    expect(() => userParse(FindUnevaluatedInput, { projectKey: 12 })).toThrow(
      'Give a project key such as CORV.',
    );
    expect(() => userParse(LotSummaryInput, { lot: true })).toThrow(
      'Give the lot as text, such as 2406A.',
    );
    expect(() => userParse(ResultsInput, { scanId: {} })).toThrow(
      'Give the night round ID as text, as the results list it.',
    );
  });

  it('ignores fields it does not know, such as the context the platform adds', () => {
    expect(userParse(IssueKeyOnly, { issueKey: 'CORV-1', context: { cloudId: 'x' } })).toEqual({
      issueKey: 'CORV-1',
    });
  });
});

describe('projectFor (R3)', () => {
  const settings = (protectedProjects: string[]) => parseSettings({ protectedProjects });

  it('uses the only protected project when none is named', () => {
    expect(projectFor(undefined, settings(['CORV']))).toBe('CORV');
    expect(projectFor('CORV', settings(['CORV', 'NRT']))).toBe('CORV');
  });

  it('asks which project when several are protected, and says when none is', () => {
    expect(() => projectFor(undefined, settings(['CORV', 'NRT']))).toThrow(
      'Name the project: Nightround protects CORV, NRT.',
    );
    expect(() => projectFor(undefined, settings([]))).toThrow(
      'Nightround protects no project yet. An admin can add one under Protected projects.',
    );
  });

  it('refuses a project Nightround does not protect', () => {
    expect(() => projectFor('NRT', settings(['CORV']))).toThrow(
      'Nightround is not active for project NRT. An admin can add it under Protected projects.',
    );
  });
});

describe('projectForCaller (M2)', () => {
  const settings = (protectedProjects: string[]) => parseSettings({ protectedProjects });

  it('with several protected projects, the refusal names only those the caller can view', async () => {
    const f = actionDeps();
    f.issues.add(snapshot({ key: 'CORV-1', projectKey: 'CORV' }));
    f.search.noBrowse.add('AAA');
    await expect(projectForCaller(undefined, settings(['AAA', 'CORV']), f.deps)).rejects.toThrow(
      'Name the project: Nightround protects CORV.',
    );
  });

  it('when the caller can view none of them, the refusal names none', async () => {
    const f = actionDeps();
    f.search.issues = [];
    await expect(projectForCaller(undefined, settings(['AAA', 'BBB']), f.deps)).rejects.toThrow(
      'Name the project. Nightround protects no project you can view.',
    );
  });

  it('keeps the single-project and named-project answers', async () => {
    const f = actionDeps();
    expect(await projectForCaller(undefined, settings(['CORV']), f.deps)).toBe('CORV');
    expect(await projectForCaller('CORV', settings(['AAA', 'CORV']), f.deps)).toBe('CORV');
  });
});

describe('capped (R1)', () => {
  it('keeps 50 items and counts the rest', () => {
    const out = capped(Array.from({ length: 73 }, (_, i) => i));
    expect(out.items).toHaveLength(50);
    expect(out.more).toBe(23);
    expect(capped([1, 2])).toEqual({ items: [1, 2], more: 0 });
  });

  it('keeps fewer when the list would pass 55,000 characters', () => {
    const out = capped(Array.from({ length: 50 }, () => 'x'.repeat(2000)));
    expect(out.items).toHaveLength(27);
    expect(out.more).toBe(23);
    expect(JSON.stringify(out.items).length).toBeLessThanOrEqual(55_000);
  });
});
