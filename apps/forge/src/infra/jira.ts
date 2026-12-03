import api, { type Route } from '@forge/api';
import type { Identity } from '../ports';
import { RateLimitError } from '../services/errors';
import { errorText, retryAfterSeconds } from './jira-map';

export interface Reply {
  status: number;
  body: unknown;
}

export interface Jira {
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

/** Jira REST as the app or as the calling user. A 429 throws RateLimitError (spec §9). */
export function jiraAs(identity: Identity): Jira {
  const requester = identity === 'app' ? api.asApp() : api.asUser();
  return {
    async request(path, init = {}) {
      const res = await requester.requestJira(path, {
        method: init.method ?? 'GET',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (res.status === 429) {
        throw new RateLimitError(retryAfterSeconds(res.headers.get('Retry-After')));
      }
      const text = await res.text();
      let body: unknown = text;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        // Not JSON: keep the text.
      }
      return { status: res.status, body };
    },
  };
}

/** Jira answered with a status that is not 2xx. The message is the caller's; `status` feeds Health. */
export class JiraError extends Error {
  override readonly name = 'JiraError';
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The body of a 2xx reply. Otherwise throws with Jira's error text, never the body itself. */
export function ok<T = unknown>(reply: Reply, what: string): T {
  if (reply.status < 200 || reply.status > 299) {
    throw new JiraError(
      `${what}: HTTP ${reply.status} ${errorText(reply.body)}`.trim(),
      reply.status,
    );
  }
  return reply.body as T;
}

export const success = (reply: Reply) => reply.status >= 200 && reply.status < 300;
