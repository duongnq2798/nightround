import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reply } from '../../src/infra/jira';

const requests = vi.hoisted(() => ({
  calls: [] as { as: string; method: string; path: string; body: unknown }[],
  reply: { status: 200, body: {} } as Reply,
}));

vi.mock('../../src/infra/jira', async (original) => ({
  ...(await original<typeof import('../../src/infra/jira')>()),
  jiraAs: (as: string) => ({
    async request(path: { value: string }, init: { method?: string; body?: unknown } = {}) {
      requests.calls.push({ as, method: init.method ?? 'GET', path: path.value, body: init.body });
      return requests.reply;
    },
  }),
}));

const { ForgeIssues } = await import('../../src/infra/issues');
const { ERASED_ACCOUNT, ERASED_ACCOUNT_NAME } = await import('../../src/domain/personal-data');
const { toProperty } = await import('../../src/domain/determination');
const { record } = await import('../factories');

describe('ForgeIssues.displayName', () => {
  beforeEach(() => {
    requests.calls.length = 0;
    requests.reply = { status: 200, body: { displayName: 'Dana Reviewer' } };
  });

  it('asks Jira for the name of an account', async () => {
    expect(await new ForgeIssues().displayName('acc-a')).toBe('Dana Reviewer');
    expect(requests.calls).toHaveLength(1);
  });

  it('names an erased account "a deleted account" without calling Jira', async () => {
    expect(ERASED_ACCOUNT_NAME).toBe('a deleted account');
    expect(await new ForgeIssues().displayName(ERASED_ACCOUNT)).toBe(ERASED_ACCOUNT_NAME);
    expect(await new ForgeIssues().displayName(ERASED_ACCOUNT, 'user')).toBe(ERASED_ACCOUNT_NAME);
    expect(requests.calls).toEqual([]);
  });
});

describe('ForgeIssues determination property as the app (closed accounts)', () => {
  const path = '/rest/api/3/issue/NRT-1/properties/nightround-determination';
  const value = toProperty(record());

  beforeEach(() => {
    requests.calls.length = 0;
  });

  it('reads the property value as the app; a 404 (no property or no request) is null', async () => {
    requests.reply = { status: 200, body: { key: 'nightround-determination', value } };
    expect(await new ForgeIssues().determinationAsApp('NRT-1')).toEqual(value);
    expect(requests.calls).toEqual([{ as: 'app', method: 'GET', path, body: undefined }]);
    requests.reply = { status: 404, body: { errorMessages: ['Issue does not exist'] } };
    expect(await new ForgeIssues().determinationAsApp('NRT-1')).toBeNull();
  });

  it('throws on any other refusal, so the account is retried next week', async () => {
    requests.reply = { status: 500, body: 'oops' };
    await expect(new ForgeIssues().determinationAsApp('NRT-1')).rejects.toThrow();
  });

  it('writes the property as the app; false when the request is gone', async () => {
    requests.reply = { status: 200, body: '' };
    expect(await new ForgeIssues().setDeterminationAsApp('NRT-1', value)).toBe(true);
    expect(requests.calls).toEqual([{ as: 'app', method: 'PUT', path, body: value }]);
    requests.reply = { status: 404, body: { errorMessages: ['Issue does not exist'] } };
    expect(await new ForgeIssues().setDeterminationAsApp('NRT-1', value)).toBe(false);
    requests.reply = { status: 403, body: 'no' };
    await expect(new ForgeIssues().setDeterminationAsApp('NRT-1', value)).rejects.toThrow();
  });
});
