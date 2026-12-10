import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import type { Deps } from '../ports';
import { respond } from '../services/errors';
import { noteError } from '../services/health';
import {
  getPanelState,
  requestRetriage,
  submitDetermination,
  submitReportability,
} from '../services/panel';
import { panelContext } from './context';

const resolver = new Resolver();

function run<T>(what: string, call: (deps: Deps) => Promise<T>) {
  const deps = forgeDeps();
  return respond(
    deps.log,
    what,
    () => call(deps),
    (error) => noteError(deps, what, error),
  );
}

/** The context, with the panel's local date the clocks may use (fix round 1, I3). */
const contextOf = (context: unknown, payload: unknown) => ({
  ...panelContext(context),
  localToday: (payload as { localToday?: unknown } | undefined)?.localToday,
});

resolver.define('getState', ({ payload, context }) =>
  run('getState', (deps) => getPanelState(contextOf(context, payload), deps)),
);

resolver.define('rerun', ({ payload, context }) =>
  run('rerun', (deps) => requestRetriage(contextOf(context, payload), deps)),
);

resolver.define('submit', ({ payload, context }) =>
  run('submit', (deps) => submitDetermination(contextOf(context, payload), payload, deps)),
);

resolver.define('recordReportability', ({ payload, context }) =>
  run('recordReportability', (deps) =>
    submitReportability(contextOf(context, payload), payload, deps),
  ),
);

export const panelResolver = resolver.getDefinitions();
