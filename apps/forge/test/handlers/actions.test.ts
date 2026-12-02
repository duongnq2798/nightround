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

const holder = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof fakeDeps> }));
vi.mock('../../src/infra/deps', () => ({ forgeDeps: () => holder.current.deps }));

beforeEach(() => {
  holder.current = actionDeps(6);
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
    expect(ACTION_FAILED).toBe(
      'Nightround could not answer. Try again; if it keeps failing, an admin can check the app logs.',
    );
  });

  it('logs input names only, never their values', async () => {
    await screenTextAction({ text: 'The patient was admitted with DKA.' });
    expect(JSON.stringify(holder.current.log.lines)).not.toContain('DKA');
  });
});
