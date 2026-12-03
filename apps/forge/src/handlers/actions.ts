import { consoleLog, forgeDeps } from '../infra/deps';
import type { Deps } from '../ports';
import {
  automationDetermination,
  determinationStatus,
  reportabilityPending,
} from '../services/actions/determinations';
import { complaintFile, findUnevaluated } from '../services/actions/requests';
import { lotSummary, nightRoundResults } from '../services/actions/rounds';
import { parseUdiText, screenText } from '../services/actions/text';
import { RateLimitError, UserError } from '../services/errors';
import { noteError } from '../services/health';

const ERROR_CHARS = 300;
export const ACTION_FAILED =
  'Nightround could not answer. Try again; if it keeps failing, an admin can check the app logs.';
export const JIRA_BUSY = 'Jira is busy. Try again in a minute.';

/** The names of the inputs the caller sent, never their values (the platform adds `context`). */
const MAX_LOGGED_INPUTS = 10;
const inputNames = (payload: unknown) =>
  typeof payload === 'object' && payload !== null
    ? Object.keys(payload)
        .filter((key) => key !== 'context')
        .sort()
    : [];

/**
 * R1: every action runs through here. A refusal reaches the caller as a plain Error with its
 * message (spec §8); anything unexpected is logged and answered with one message. The `action
 * done` line is how Task 13 measures the time and size budgets and reads the payload's shape.
 */
export async function runAction<T>(
  what: string,
  payload: unknown,
  service: (payload: unknown, deps: Deps) => Promise<T> | T,
): Promise<T> {
  const started = Date.now();
  let deps: Deps | undefined;
  try {
    deps = forgeDeps();
    const answer = await service(payload, deps);
    const inputs = inputNames(payload);
    deps.log.info('action done', {
      action: what,
      ms: Date.now() - started,
      chars: JSON.stringify(answer).length,
      inputs: inputs.slice(0, MAX_LOGGED_INPUTS),
      moreInputs: Math.max(0, inputs.length - MAX_LOGGED_INPUTS),
    });
    return answer;
  } catch (error) {
    if (error instanceof UserError) throw new Error(error.message);
    if (error instanceof RateLimitError) throw new Error(JIRA_BUSY);
    // Building the deps can be what failed; the console logger needs none of them.
    (deps?.log ?? consoleLog).warn(`${what} failed`, {
      error: (error instanceof Error ? error.message : String(error)).slice(0, ERROR_CHARS),
    });
    if (deps) await noteError(deps, what, error);
    throw new Error(ACTION_FAILED);
  }
}

export const findUnevaluatedAction = (payload: unknown) =>
  runAction('find-unevaluated-complaints', payload, findUnevaluated);
export const complaintFileAction = (payload: unknown) =>
  runAction('get-complaint-file', payload, complaintFile);
export const lotSummaryAction = (payload: unknown) =>
  runAction('lot-complaint-summary', payload, lotSummary);
export const nightRoundResultsAction = (payload: unknown) =>
  runAction('get-night-round-results', payload, nightRoundResults);
export const screenTextAction = (payload: unknown) => runAction('screen-text', payload, screenText);
export const parseUdiAction = (payload: unknown) => runAction('parse-udi', payload, parseUdiText);
export const determinationStatusAction = (payload: unknown) =>
  runAction('get-determination-status', payload, determinationStatus);
export const reportabilityPendingAction = (payload: unknown) =>
  runAction('list-reportability-pending', payload, reportabilityPending);
export const automationDeterminationAction = (payload: unknown) =>
  runAction('check-complaint-determination', payload, automationDetermination);
