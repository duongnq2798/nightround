import type { Reply } from '../../src/infra/jira';
import type { Identity } from '../../src/ports';

export interface JiraCall {
  as: Identity;
  method: string;
  path: string;
  body: unknown;
}

/**
 * A stand-in for `jiraAs`: every request is recorded and answered by `answer`, which sees the
 * identity, the method, the path with its query, and the parsed body.
 */
export function fakeJira(answer: (call: JiraCall) => Reply | Promise<Reply>) {
  const calls: JiraCall[] = [];
  const as = (identity: Identity) => ({
    async request(
      path: { readonly value: string },
      init: { method?: string; body?: unknown } = {},
    ) {
      const call: JiraCall = {
        as: identity,
        method: init.method ?? 'GET',
        path: path.value,
        body: structuredClone(init.body),
      };
      calls.push(call);
      return answer(call);
    },
  });
  return { as, calls };
}

export const okReply = (body: unknown): Reply => ({ status: 200, body });
