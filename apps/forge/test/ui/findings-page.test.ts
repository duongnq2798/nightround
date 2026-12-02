import { describe, expect, it } from 'vitest';
import type { FindingsPage, NightRoundState } from '../../src/api-types';
import { withFindings } from '../../static/app/src/queue/findings-page';

const state = (over: Partial<NightRoundState> = {}) =>
  ({
    scan: { id: 'scan-2' },
    findings: [],
    notVisible: 0,
    findingsLoaded: false,
    ...over,
  }) as unknown as NightRoundState;
const page: FindingsPage = {
  scanId: 'scan-2',
  findings: [{ issueKey: 'CORV-1' } as FindingsPage['findings'][number]],
  notVisible: 2,
};

describe('withFindings (R17)', () => {
  it('fills the light state with the findings of the same round', () => {
    expect(withFindings(state(), page)).toMatchObject({
      findings: page.findings,
      notVisible: 2,
      findingsLoaded: true,
    });
  });

  it('keeps a state that a full refresh already filled, or that moved to another round', () => {
    const full = state({ findingsLoaded: true });
    expect(withFindings(full, page)).toBe(full);
    const moved = state({ scan: { id: 'scan-3' } as NightRoundState['scan'] });
    expect(withFindings(moved, page)).toBe(moved);
    expect(withFindings(null, page)).toBeNull();
  });
});
