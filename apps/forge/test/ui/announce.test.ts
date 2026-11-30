import { describe, expect, it } from 'vitest';
import { announcement, type Snapshot } from '../../static/app/src/panel/announce';

const quiet: Snapshot = { pending: false, triage: null, determination: null };
const triage = (at: string) => ({ at, verdict: 'likely' as const });

describe('announcement (WCAG 4.1.3 status messages)', () => {
  it('says nothing on the first paint', () => {
    expect(announcement(null, { ...quiet, pending: true })).toBe('');
  });
  it('says when a triage starts running', () => {
    expect(announcement(quiet, { ...quiet, pending: true })).toBe('Triage is running.');
  });
  it('reads out a triage suggestion that arrives', () => {
    expect(
      announcement({ ...quiet, pending: true }, { ...quiet, triage: triage('2026-11-30T04:09Z') }),
    ).toBe('New triage suggestion: Complaint likely.');
  });
  it('stays quiet when a poll returns the same state', () => {
    const shown = { ...quiet, triage: triage('2026-11-30T04:09Z') };
    expect(announcement(shown, { ...shown })).toBe('');
  });
  it('confirms a recorded and a revised determination', () => {
    const first = {
      ...quiet,
      determination: { recordId: 'r1', outcome: 'NOT_COMPLAINT' as const },
    };
    expect(announcement(quiet, first)).toBe('Determination recorded: Not a complaint.');
    expect(
      announcement(first, { ...quiet, determination: { recordId: 'r2', outcome: 'COMPLAINT' } }),
    ).toBe('Determination recorded: Complaint.');
  });
});
