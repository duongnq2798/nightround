import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import { respond } from '../services/errors';
import { getPanelState, requestRetriage, submitDetermination } from '../services/panel';
import { panelContext } from './context';

const resolver = new Resolver();

resolver.define('getState', ({ context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'getState', () => getPanelState(panelContext(context), deps));
});

resolver.define('rerun', ({ context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'rerun', () => requestRetriage(panelContext(context), deps));
});

resolver.define('submit', ({ payload, context }) => {
  const deps = forgeDeps();
  return respond(deps.log, 'submit', () =>
    submitDetermination(panelContext(context), payload, deps),
  );
});

export const panelResolver = resolver.getDefinitions();
