import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import type { Deps } from '../ports';
import {
  changeGate,
  checkGate,
  evalReports,
  findUsers,
  gateStatus,
  getAdminState,
  saveSettings,
  startEval,
} from '../services/admin';
import { respond } from '../services/errors';
import { adminContext, projectKeyIn, workflowIdIn } from './context';

const resolver = new Resolver();

function run<T>(what: string, call: (deps: Deps) => Promise<T>) {
  const deps = forgeDeps();
  return respond(deps.log, what, () => call(deps));
}

resolver.define('getAdmin', () => run('getAdmin', (deps) => getAdminState(deps)));
resolver.define('saveSettings', ({ payload, context }) =>
  run('saveSettings', (deps) => saveSettings(adminContext(context), payload, deps)),
);
resolver.define('findUsers', ({ payload }) =>
  run('findUsers', (deps) => findUsers(String(payload?.query ?? ''), deps)),
);
resolver.define('gateStatus', ({ payload }) =>
  run('gateStatus', (deps) => gateStatus(projectKeyIn(payload), deps)),
);
resolver.define('attachGate', ({ payload }) =>
  run('attachGate', (deps) => changeGate(projectKeyIn(payload), 'attach', deps)),
);
resolver.define('removeGate', ({ payload }) =>
  run('removeGate', (deps) => changeGate(projectKeyIn(payload), 'remove', deps)),
);
resolver.define('checkGate', ({ payload }) =>
  run('checkGate', (deps) => checkGate(projectKeyIn(payload), workflowIdIn(payload), deps)),
);
resolver.define('startEval', ({ payload, context }) =>
  run('startEval', (deps) => startEval(payload?.set, adminContext(context), deps)),
);
resolver.define('evalReports', () => run('evalReports', (deps) => evalReports(deps)));

export const adminResolver = resolver.getDefinitions();
