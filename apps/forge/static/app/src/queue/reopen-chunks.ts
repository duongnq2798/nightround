import type { NightRoundState, ReopenResult } from '../../../../src/api-types';
import { REOPEN_CHUNK } from './queue-labels';

export interface ReopenOutcome {
  results: ReopenResult[];
  /** The state the last successful chunk returned; null when every chunk threw. */
  state: NightRoundState | null;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sends the keys to the resolver in chunks that fit its 25 s limit, one chunk after another.
 * A chunk that throws fails only its own keys; the later chunks still run.
 */
export async function reopenInChunks(
  keys: readonly string[],
  send: (chunk: string[]) => Promise<{ results: ReopenResult[]; state: NightRoundState }>,
): Promise<ReopenOutcome> {
  const results: ReopenResult[] = [];
  let state: NightRoundState | null = null;
  for (let at = 0; at < keys.length; at += REOPEN_CHUNK) {
    const chunk = keys.slice(at, at + REOPEN_CHUNK);
    try {
      const out = await send(chunk);
      results.push(...out.results);
      state = out.state;
    } catch (error) {
      const message = errorText(error);
      results.push(...chunk.map((issueKey) => ({ issueKey, ok: false, message })));
    }
  }
  return { results, state };
}
