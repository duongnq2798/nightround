import Resolver from '@forge/resolver';
import type { Args } from './op';
import { runOp } from './ops';

const app = new Resolver();

app.define('run', async ({ payload }) => {
  const name = typeof payload.op === 'string' ? payload.op.trim() : '';
  let args: Args = {};
  try {
    const text = typeof payload.args === 'string' ? payload.args.trim() : '';
    args = text ? (JSON.parse(text) as Args) : {};
  } catch {
    return { op: name, identity: 'user', ok: false, result: { error: 'Arguments are not JSON' } };
  }
  return runOp('user', name, args);
});

export const resolver = app.getDefinitions();
