import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACTION_FAILED,
  determinationStatusAction,
  findUnevaluatedAction,
  JIRA_BUSY,
  screenTextAction,
} from '../../src/handlers/actions';
import { RateLimitError } from '../../src/services/errors';
import { actionDeps } from '../action-helpers';
import type { fakeDeps } from '../fakes';

const holder = vi.hoisted(() => ({
  current: null as unknown as ReturnType<typeof fakeDeps>,
  build: null as null | (() => never),
  warned: [] as { message: string; data?: Record<string, unknown> }[],
}));
vi.mock('../../src/infra/deps', () => ({
  forgeDeps: () => {
    if (holder.build) holder.build();
    return holder.current.deps;
  },
  consoleLog: {
    info: () => {},
    warn: (message: string, data?: Record<string, unknown>) =>
      holder.warned.push({ message, data }),
  },
}));

beforeEach(() => {
  holder.current = actionDeps(6);
  holder.build = null;
  holder.warned = [];
});

describe('runAction (R1)', () => {
  it('answers with the service’s result and logs the time, the size and the input names', async () => {
    const answer = await findUnevaluatedAction({ days: '30', context: { cloudId: 'x' } });
    expect(answer.projectKey).toBe('CORV');
    const line = holder.current.log.lines.find((l) => l.message === 'action done');
    expect(line?.data).toMatchObject({
      action: 'find-unevaluated-complaints',
      chars: JSON.stringify(answer).length,
      inputs: ['days'],
    });
    expect(typeof line?.data?.ms).toBe('number');
  });

  it('rethrows a refusal as a plain Error with the same message', async () => {
    const error = await determinationStatusAction({ issueKey: 'not a key' }).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.constructor).toBe(Error);
    expect(error.message).toBe('Give a request key such as CORV-123.');
  });

  it('says Jira is busy on a rate limit', async () => {
    holder.current.search.visible = async () => {
      throw new RateLimitError(30);
    };
    await expect(determinationStatusAction({ issueKey: 'CORV-1' })).rejects.toThrow(JIRA_BUSY);
  });

  it('hides an unexpected failure behind one message and logs it, cut to 300 characters', async () => {
    holder.current.search.visible = async () => {
      throw new Error(`boom ${'x'.repeat(400)}`);
    };
    await expect(determinationStatusAction({ issueKey: 'CORV-1' })).rejects.toThrow(ACTION_FAILED);
    const line = holder.current.log.lines.find(
      (l) => l.message === 'get-determination-status failed',
    );
    expect(String(line?.data?.error)).toHaveLength(300);
    expect(holder.current.health.errors).toMatchObject([
      { source: 'get-determination-status', kind: 'Error' },
    ]);
    expect(ACTION_FAILED).toBe(
      'Nightround could not answer. Try again; if it keeps failing, an admin can check the app logs.',
    );
  });

  it('answers a failure to build the deps with the same message, and logs it', async () => {
    holder.build = () => {
      throw new Error('kvs is down');
    };
    await expect(determinationStatusAction({ issueKey: 'CORV-1' })).rejects.toThrow(ACTION_FAILED);
    expect(holder.warned).toEqual([
      { message: 'get-determination-status failed', data: { error: 'kvs is down' } },
    ]);
  });

  it('logs at most 10 input names, sorted, and counts the rest', async () => {
    const payload = Object.fromEntries('lkjihgfedcba'.split('').map((k) => [k, 1]));
    await screenTextAction({ ...payload, text: 'A bag leaked.' });
    const line = holder.current.log.lines.find((l) => l.message === 'action done');
    expect(line?.data?.inputs).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']);
    expect(line?.data?.moreInputs).toBe(3);
  });

  it('logs input names only, never their values', async () => {
    await screenTextAction({ text: 'The patient was admitted with DKA.' });
    expect(JSON.stringify(holder.current.log.lines)).not.toContain('DKA');
  });
});
