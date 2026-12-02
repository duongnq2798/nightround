import { describe, expect, it } from 'vitest';
import type { NightRoundState, ReopenResult } from '../../src/api-types';
import { MAX_REOPEN_KEYS } from '../../src/services/night-round-view';
import { MAX_REOPEN, REOPEN_CHUNK } from '../../static/app/src/queue/queue-labels';
import { reopenInChunks } from '../../static/app/src/queue/reopen-chunks';

const keys = (n: number) => Array.from({ length: n }, (_, i) => `CORV-${i + 1}`);
const okResult = (issueKey: string): ReopenResult => ({ issueKey, ok: true, message: null });
const stateOf = (tag: string) => ({ tag }) as unknown as NightRoundState;

describe('the page sends the selection in chunks the resolver accepts', () => {
  it('ties the chunk size to the server limit and the UI cap to whole chunks', () => {
    expect(REOPEN_CHUNK).toBe(MAX_REOPEN_KEYS);
    expect(REOPEN_CHUNK).toBeLessThanOrEqual(10);
    expect(MAX_REOPEN % REOPEN_CHUNK).toBe(0);
  });

  it('sends chunks one after another and merges results and the last state', async () => {
    const seen: string[][] = [];
    let running = 0;
    let overlap = false;
    const out = await reopenInChunks(keys(25), async (chunk) => {
      running += 1;
      if (running > 1) overlap = true;
      await Promise.resolve();
      seen.push(chunk);
      running -= 1;
      return { results: chunk.map(okResult), state: stateOf(`after-${seen.length}`) };
    });
    expect(seen.map((c) => c.length)).toEqual([10, 10, 5]);
    expect(overlap).toBe(false);
    expect(out.results.map((r) => r.issueKey)).toEqual(keys(25));
    expect(out.state).toEqual(stateOf('after-3'));
    expect(out.failedChunks).toBe(0);
  });

  it('fails only the chunk that threw and still runs the rest', async () => {
    let call = 0;
    const out = await reopenInChunks(keys(25), async (chunk) => {
      call += 1;
      if (call === 2) throw new Error('The request timed out.');
      return { results: chunk.map(okResult), state: stateOf(`s${call}`) };
    });
    expect(call).toBe(3);
    expect(out.results).toHaveLength(25);
    const failed = out.results.filter((r) => !r.ok);
    expect(failed.map((r) => r.issueKey)).toEqual(keys(20).slice(10));
    expect(
      failed.every((r) => r.message === 'The request timed out. Reload the page and try again.'),
    ).toBe(true);
    expect(out.failedChunks).toBe(1);
    expect(out.state).toEqual(stateOf('s3'));
  });

  it('returns a null state when every chunk threw', async () => {
    const out = await reopenInChunks(keys(3), async () => {
      throw new Error('down');
    });
    expect(out.state).toBeNull();
    expect(out.failedChunks).toBe(1);
    expect(out.results.every((r) => !r.ok)).toBe(true);
  });
});
