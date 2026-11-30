import { kvs } from '@forge/kvs';
import { type Identity, jiraAs } from './http';
import type { Args, Op } from './op';
import { s1Ops } from './ops/s1-site';
import { s2Ops } from './ops/s2-workflow';
import { s3Ops } from './ops/s3-expression';
import { s4Ops } from './ops/s4-jql';
import { s5Ops } from './ops/s5-assets';
import { s7Ops } from './ops/s7-llm';
import { s8Ops } from './ops/s8-projects';
import { s9Ops } from './ops/s9-bundle';

export interface RunRecord {
  op: string;
  identity: Identity;
  ok: boolean;
  ms: number;
  at: string;
  result: unknown;
}

const baseOps: Record<string, Op> = {
  ping: async (jira) => ({ pong: true, identity: jira.identity }),
  // Reads a stored record: { op, identity } for an op run, or { key } for an action record.
  last: async (_jira, args) => {
    const key =
      typeof args.key === 'string'
        ? args.key
        : `last:${String(args.op)}:${args.identity === 'app' ? 'app' : 'user'}`;
    return (await kvs.get(key)) ?? { missing: key };
  },
};

export const OPS: Record<string, Op> = {
  ...baseOps,
  ...s1Ops,
  ...s2Ops,
  ...s3Ops,
  ...s4Ops,
  ...s5Ops,
  ...s7Ops,
  ...s8Ops,
  ...s9Ops,
};

const MAX_STORED_CHARS = 200_000;

export async function runOp(identity: Identity, name: string, args: Args): Promise<RunRecord> {
  const started = Date.now();
  const op = OPS[name];
  let ok = true;
  let result: unknown;
  if (op) {
    try {
      result = await op(jiraAs(identity), args);
    } catch (error) {
      ok = false;
      result = { error: error instanceof Error ? error.message : String(error) };
    }
  } else {
    ok = false;
    result = { error: `Unknown op "${name}". Known ops: ${Object.keys(OPS).sort().join(', ')}` };
  }
  const record: RunRecord = {
    op: name,
    identity,
    ok,
    ms: Date.now() - started,
    at: new Date().toISOString(),
    result,
  };
  const text = JSON.stringify(record);
  if (name !== 'last') {
    const stored =
      text.length > MAX_STORED_CHARS
        ? { ...record, result: { truncated: text.slice(0, MAX_STORED_CHARS) } }
        : record;
    await kvs.set(`last:${name}:${identity}`, stored);
  }
  console.log(text.slice(0, 4000));
  return record;
}
