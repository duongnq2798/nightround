import { beforeEach, describe, expect, it, vi } from 'vitest';

const requests = vi.hoisted(() => ({ paths: [] as string[] }));

vi.mock('../../src/infra/jira', async (original) => ({
  ...(await original<typeof import('../../src/infra/jira')>()),
  jiraAs: () => ({
    async request(path: { value: string }) {
      requests.paths.push(path.value);
      return { status: 200, body: { displayName: 'Dana Reviewer' } };
    },
  }),
}));

const { ForgeIssues } = await import('../../src/infra/issues');
const { ERASED_ACCOUNT, ERASED_ACCOUNT_NAME } = await import('../../src/domain/personal-data');

describe('ForgeIssues.displayName', () => {
  beforeEach(() => {
    requests.paths.length = 0;
  });

  it('asks Jira for the name of an account', async () => {
    expect(await new ForgeIssues().displayName('acc-a')).toBe('Dana Reviewer');
    expect(requests.paths).toHaveLength(1);
  });

  it('names an erased account "a deleted account" without calling Jira', async () => {
    expect(ERASED_ACCOUNT_NAME).toBe('a deleted account');
    expect(await new ForgeIssues().displayName(ERASED_ACCOUNT)).toBe(ERASED_ACCOUNT_NAME);
    expect(await new ForgeIssues().displayName(ERASED_ACCOUNT, 'user')).toBe(ERASED_ACCOUNT_NAME);
    expect(requests.paths).toEqual([]);
  });
});
