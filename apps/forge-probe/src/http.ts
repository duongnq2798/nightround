import api, { type Route } from '@forge/api';

export type Identity = 'app' | 'user';

export interface Reply {
  status: number;
  body: unknown;
}

export interface Jira {
  identity: Identity;
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

export function jiraAs(identity: Identity): Jira {
  const requester = identity === 'app' ? api.asApp() : api.asUser();
  return {
    identity,
    async request(path, init = {}) {
      const res = await requester.requestJira(path, {
        method: init.method ?? 'GET',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const text = await res.text();
      let body: unknown = text;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        // Not JSON: keep the raw text so the record shows what Jira sent.
      }
      return { status: res.status, body };
    },
  };
}

/** Returns the body of a 2xx reply; throws with the status and the start of the body otherwise. */
export function ok<T = unknown>(reply: Reply, what: string): T {
  if (reply.status < 200 || reply.status > 299) {
    throw new Error(`${what}: HTTP ${reply.status} ${JSON.stringify(reply.body).slice(0, 1500)}`);
  }
  return reply.body as T;
}

/** Reads a nested value from parsed JSON without trusting its shape. */
export function field(value: unknown, ...path: (string | number)[]): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
