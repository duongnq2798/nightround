import { DeterminationInputSchema } from '@nightround/contract';
import { describe, expect, it } from 'vitest';
import { RateLimitError, respond, UserError, userParse } from '../../src/services/errors';
import { MemoryLog } from '../fakes';

describe('respond', () => {
  it('wraps data and turns known errors into messages', async () => {
    const log = new MemoryLog();
    expect(await respond(log, 'x', async () => 1)).toEqual({ ok: true, data: 1 });
    expect(
      await respond(log, 'x', async () => {
        throw new UserError('A complaint reviewer must decide.');
      }),
    ).toEqual({ ok: false, error: 'A complaint reviewer must decide.' });
    expect(
      await respond(log, 'x', async () => {
        throw new RateLimitError(30);
      }),
    ).toEqual({ ok: false, error: 'Jira is busy. Try again in a minute.' });
    expect(log.lines).toHaveLength(0);
  });
  it('hides other errors from the user and logs them', async () => {
    const log = new MemoryLog();
    const result = await respond(log, 'submit', async () => {
      throw new Error('HTTP 500 boom');
    });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('boom');
    expect(log.lines[0]).toMatchObject({ level: 'warn', message: 'submit failed' });
  });
  it('tells onError of an unexpected error only, and survives onError throwing', async () => {
    const seen: unknown[] = [];
    const onError = async (error: unknown) => {
      seen.push(error);
      throw new Error('health down');
    };
    const log = new MemoryLog();
    await respond(
      log,
      'x',
      async () => {
        throw new UserError('no');
      },
      onError,
    );
    await respond(
      log,
      'x',
      async () => {
        throw new RateLimitError(1);
      },
      onError,
    );
    expect(seen).toEqual([]);
    const boom = new Error('boom');
    const result = await respond(
      log,
      'getAdmin',
      async () => {
        throw boom;
      },
      onError,
    );
    expect(seen).toEqual([boom]);
    expect(result).toEqual({
      ok: false,
      error:
        'Something went wrong. Try again. If it keeps failing, an admin can check the app logs.',
    });
  });
});

describe('userParse', () => {
  it("throws the schema's messages as a UserError", () => {
    expect(() =>
      userParse(DeterminationInputSchema, {
        issueKey: 'NRT-1',
        outcome: 'NOT_COMPLAINT',
        path: 'reviewer',
        categories: [],
        ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
        dayZero: '2026-11-30',
        dayZeroSource: 'Ticket created',
      }),
    ).toThrow('A rationale is required when the request is not a complaint.');
  });
});
