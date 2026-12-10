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

resolver.define('getState', ({ context }) =>
  run('getState', (deps) => getPanelState(panelContext(context), deps)),
);

resolver.define('rerun', ({ context }) =>
  run('rerun', (deps) => requestRetriage(panelContext(context), deps)),
);

resolver.define('submit', ({ payload, context }) =>
  run('submit', (deps) => submitDetermination(panelContext(context), payload, deps)),
);

resolver.define('recordReportability', ({ payload, context }) =>
  run('recordReportability', (deps) => submitReportability(panelContext(context), payload, deps)),
);

export const panelResolver = resolver.getDefinitions();
