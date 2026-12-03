// R17: the light first call's state, filled by getFindings. No DOM, so Vitest checks it.
import type { FindingsPage, NightRoundState } from '../../../../src/api-types';

/**
 * Joins the findings to the state only for the round they belong to, and only while the state
 * still waits for them: a full refresh (Realtime, start, reopen, dismiss) that landed first wins.
 */
export function withFindings(
  state: NightRoundState | null,
  page: FindingsPage,
): NightRoundState | null {
  if (!state || state.findingsLoaded || state.scan?.id !== page.scanId) return state;
  return { ...state, findings: page.findings, notVisible: page.notVisible, findingsLoaded: true };
}
