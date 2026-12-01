import { invoke } from '@forge/bridge';
import type { Result } from '../../../../src/api-types';

/** Calls a resolver and unwraps its Result; a refused call throws with the user message. */
export async function call<T>(key: string, payload?: Record<string, unknown>): Promise<T> {
  const result = (await invoke(key, payload)) as Result<T> | undefined;
  if (!result) throw new Error('Nightround did not answer. Reload the page.');
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
