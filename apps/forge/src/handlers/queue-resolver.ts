import Resolver from '@forge/resolver';
import { forgeDeps } from '../infra/deps';
import type { Deps } from '../ports';
import { respond } from '../services/errors';
import { noteError } from '../services/health';
import { startScan } from '../services/night-round';
import {
  dismissFinding,
  exportFindings,
  getFindings,
  getLots,
  getNightRound,
  type QueueContext,
  reopenFindings,
} from '../services/night-round-view';
import { getReporting } from '../services/reporting-view';
import { queueContext } from './context';

const resolver = new Resolver();

/** Every call reads its project from the Forge context, inside respond() so a refusal is a message. */
function run<T>(
  what: string,
  context: unknown,
  call: (ctx: QueueContext, deps: Deps) => Promise<T>,
) {
  const deps = forgeDeps();
  return respond(
    deps.log,
    what,
    () => call(queueContext(context), deps),
    (error) => noteError(deps, what, error),
  );
}

resolver.define('getNightRound', ({ payload, context }) =>
  run('getNightRound', context, (ctx, deps) =>
    getNightRound(ctx, deps, {
      light: (payload as { light?: unknown } | undefined)?.light === true,
    }),
  ),
);
resolver.define('getFindings', ({ payload, context }) =>
  run('getFindings', context, (ctx, deps) => getFindings(ctx, payload, deps)),
);
resolver.define('startScan', ({ payload, context }) =>
  run('startScan', context, (ctx, deps) => startScan(ctx, payload, deps)),
);
resolver.define('reopen', ({ payload, context }) =>
  run('reopen', context, (ctx, deps) => reopenFindings(ctx, payload, deps)),
);
resolver.define('dismiss', ({ payload, context }) =>
  run('dismiss', context, (ctx, deps) => dismissFinding(ctx, payload, deps)),
);
resolver.define('exportCsv', ({ payload, context }) =>
  run('exportCsv', context, (ctx, deps) => exportFindings(ctx, payload, deps)),
);
resolver.define('getLots', ({ context }) =>
  run('getLots', context, (ctx, deps) => getLots(ctx, deps)),
);

resolver.define('getReporting', ({ payload, context }) =>
  run('getReporting', context, (ctx, deps) =>
    getReporting(ctx, deps, {
      localToday: (payload as { localToday?: unknown } | undefined)?.localToday,
    }),
  ),
);

export const queueResolver = resolver.getDefinitions();
