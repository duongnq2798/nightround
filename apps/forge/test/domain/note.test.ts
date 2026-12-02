import { describe, expect, it } from 'vitest';
import { NOTE_TEXT_RE, reopenNote } from '../../src/domain/note';
import { safetyNetComment } from '../../src/domain/safety-net';

describe('reopenNote', () => {
  it('names the scan by its number', () => {
    expect(reopenNote(12)).toBe('Reopened by Night round #12: possible unevaluated complaint.');
  });
});

describe('NOTE_TEXT_RE', () => {
  it('matches the reopen note of any scan', () => {
    expect(NOTE_TEXT_RE.test(reopenNote(12))).toBe(true);
    expect(NOTE_TEXT_RE.test(reopenNote(1))).toBe(true);
  });

  it('matches every text the safety net can produce', () => {
    const states = ['none', 'ok', 'no-record', 'no-property', 'mismatch', 'invalid'] as const;
    for (const reopened of [true, false]) {
      for (const state of states) {
        expect(NOTE_TEXT_RE.test(safetyNetComment({ reopened, state }))).toBe(true);
      }
    }
  });

  it('does not match a note with more text after or before it', () => {
    expect(NOTE_TEXT_RE.test(`${reopenNote(12)} Please call me back.`)).toBe(false);
    expect(NOTE_TEXT_RE.test(`The pump failed. ${reopenNote(12)}`)).toBe(false);
    expect(NOTE_TEXT_RE.test(`${safetyNetComment({ reopened: true, state: 'ok' })} More.`)).toBe(
      false,
    );
  });

  it('does not match a customer sentence that contains the note, or a note without a number', () => {
    expect(NOTE_TEXT_RE.test(`He wrote "${reopenNote(3)}" in the log`)).toBe(false);
    expect(NOTE_TEXT_RE.test('Reopened by Night round #: possible unevaluated complaint.')).toBe(
      false,
    );
    expect(NOTE_TEXT_RE.test('')).toBe(false);
  });
});
