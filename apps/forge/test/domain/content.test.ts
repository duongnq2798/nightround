import { hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { adfParagraph, adfToText, documentText } from '../../src/domain/adf';
import {
  contentHash,
  fullText,
  issueSegments,
  withSegmentTimes,
  yearOf,
} from '../../src/domain/content';
import { collectPages } from '../../src/domain/pages';
import { snapshot, triageResult } from '../factories';

describe('adfToText', () => {
  it('reads paragraphs, line breaks and lists, and hides mentioned names', () => {
    const doc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'mention', attrs: { id: 'x', text: '@Dana Smith' } },
            { type: 'hardBreak' },
            { type: 'text', text: 'the cartridge leaked' },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
            },
          ],
        },
      ],
    };
    expect(documentText(doc)).toBe('Hi @mention\nthe cartridge leaked\none');
  });
  it('returns an empty string for null and a plain string as is', () => {
    expect(adfToText(null)).toBe('');
    expect(documentText('plain text')).toBe('plain text');
  });
  it('builds a one-paragraph document', () => {
    expect(documentText(adfParagraph('Reopened.'))).toBe('Reopened.');
  });
});

describe('issueSegments', () => {
  it('lists summary, description and comments in order, with no author', () => {
    const issue = snapshot({
      comments: [
        {
          id: '10023',
          text: 'It leaked again.',
          created: '2026-11-30T10:00:00.000+0700',
          nightround: false,
        },
      ],
    });
    const segments = issueSegments(issue);
    expect(segments.map((s) => s.source)).toEqual(['summary', 'description', 'comment:10023']);
    expect(segments.every((s) => s.author === undefined)).toBe(true);
    expect(segments[2]?.at).toBe('2026-11-30T10:00:00.000+0700');
  });
  it("leaves out empty text and Nightround's own comments", () => {
    const issue = snapshot({
      description: '  ',
      comments: [
        { id: '1', text: 'Nightround reopened this request.', created: 'x', nightround: true },
      ],
    });
    expect(issueSegments(issue).map((s) => s.source)).toEqual(['summary']);
  });
});

describe('contentHash', () => {
  it('is the hash of the sources and texts in order', () => {
    const segments = issueSegments(snapshot());
    expect(contentHash(segments)).toBe(
      hashRecord([
        ['summary', 'Pump alarm keeps going off'],
        ['description', 'The pump alarm went off three times last night.'],
      ]),
    );
  });
  it('changes when a comment is added and ignores comment times', () => {
    const before = contentHash(issueSegments(snapshot()));
    const comment = { id: '7', text: 'Still broken.', created: 'a', nightround: false };
    const after = contentHash(issueSegments(snapshot({ comments: [comment] })));
    const later = contentHash(
      issueSegments(snapshot({ comments: [{ ...comment, created: 'b' }] })),
    );
    expect(after).not.toBe(before);
    expect(later).toBe(after);
  });
});

describe('fullText and yearOf', () => {
  it('joins segment texts with line breaks', () => {
    expect(
      fullText([
        { source: 'a', text: 'x' },
        { source: 'b', text: 'y' },
      ]),
    ).toBe('x\ny');
  });
  it('reads the year of a Jira date and falls back on nonsense', () => {
    expect(yearOf('2026-11-30T09:15:00.000+0700', 2000)).toBe(2026);
    expect(yearOf('soon', 2025)).toBe(2025);
  });
});

describe('collectPages', () => {
  it('reads 250 comments in three pages of 100', async () => {
    const all = Array.from({ length: 250 }, (_, i) => i);
    const starts: number[] = [];
    const got = await collectPages(async (startAt) => {
      starts.push(startAt);
      return { values: all.slice(startAt, startAt + 100), total: all.length };
    });
    expect(got).toHaveLength(250);
    expect(starts).toEqual([0, 100, 200]);
  });
  it('stops on an empty page and at the maximum', async () => {
    expect(await collectPages(async () => ({ values: [], total: 50 }))).toEqual([]);
    const capped = await collectPages(async (s) => ({ values: [s, s + 1], total: 99 }), 3);
    expect(capped).toEqual([0, 1, 2]);
  });
});

describe('withSegmentTimes', () => {
  it("gives each quote this request's own time, by source, and drops a time it cannot place", () => {
    const issue = snapshot({
      created: '2026-12-02T10:00:00.000+0000',
      comments: [
        {
          id: '7',
          text: 'Still alarming.',
          created: '2026-12-03T08:00:00.000+0000',
          nightround: false,
        },
      ],
    });
    const cached = triageResult({
      evidence: [
        { quote: 'alarm went off', source: 'description', at: '2026-11-01T00:00:00.000+0000' },
        { quote: 'Still alarming', source: 'comment:7', at: '2026-11-02T00:00:00.000+0000' },
        { quote: 'gone', source: 'comment:99', at: '2026-11-03T00:00:00.000+0000' },
      ],
    });
    const out = withSegmentTimes(cached, issueSegments(issue));
    expect(out.evidence).toEqual([
      { quote: 'alarm went off', source: 'description', at: '2026-12-02T10:00:00.000+0000' },
      { quote: 'Still alarming', source: 'comment:7', at: '2026-12-03T08:00:00.000+0000' },
      { quote: 'gone', source: 'comment:99' },
    ]);
    expect(cached.evidence[0]?.at).toBe('2026-11-01T00:00:00.000+0000');
  });
});
