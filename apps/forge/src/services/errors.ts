import type { z } from 'zod';
import type { Result } from '../api-types';
import type { Logger } from '../ports';

/** An error whose message the user may see. */
export class UserError extends Error {
  override readonly name = 'UserError';
}

/** Jira answered 429; the job is retried after the Retry-After value (spec §9). */
export class RateLimitError extends Error {
  override readonly name = 'RateLimitError';
  constructor(readonly retryAfterSeconds: number) {
    super(`Jira rate limit; retry after ${retryAfterSeconds} s`);
  }
}

/** Jira refused a new project because its key or its name is in use (R19). */
export class ProjectTaken extends Error {
  override readonly name = 'ProjectTaken';
  constructor(
    readonly field: 'key' | 'name',
    message: string,
  ) {
    super(message);
  }
}

export function userParse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new UserError(parsed.error.issues.map((issue) => issue.message).join(' '));
}

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Runs a resolver call, tells `onError` of an unexpected error, and turns errors into a message the UI can show. */
export async function respond<T>(
  log: Logger,
  what: string,
  run: () => Promise<T>,
  onError?: (error: unknown) => Promise<void>,
): Promise<Result<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    if (error instanceof RateLimitError) {
      return { ok: false, error: 'Jira is busy. Try again in a minute.' };
    }
    log.warn(`${what} failed`, { error: message(error) });
    try {
      await onError?.(error);
    } catch {
      // A Health write never changes the answer.
    }
    return {
      ok: false,
      error:
        'Something went wrong. Try again. If it keeps failing, an admin can check the app logs.',
    };
  }
}
