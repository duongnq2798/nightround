import { type Route, route } from '@forge/api';
import { field, type Jira } from '../http';
import {
  DETERMINATION_KEY,
  deleteProperty,
  determinationValue,
  errorText,
  setProperty,
} from '../jira-helpers';
import { type Op, str } from '../op';

export const EXPRESSIONS: Record<string, string> = {
  E1: "issue.properties['nightround-determination'] != null",
  E2: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination']?.outcome ?? '')",
  E3: "['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties.get('nightround-determination')?.outcome ?? '')",
  E4: "typeof issue.properties['nightround-determination'] == 'Map' && ['COMPLAINT', 'NOT_COMPLAINT'].includes(issue.properties['nightround-determination'].outcome)",
};
// E1 only checks presence and is kept for comparison; the gate must also check the outcome.
const GATE_CANDIDATES = ['E2', 'E3', 'E4'];

interface Case {
  name: string;
  value: () => unknown;
  expected: boolean;
  /** A bare string cannot be read as an object; an evaluation error blocks, which is acceptable. */
  errorIsFalse: boolean;
}

const CASES: Case[] = [
  { name: 'absent', value: () => undefined, expected: false, errorIsFalse: false },
  {
    name: 'complaint',
    value: () => determinationValue('COMPLAINT'),
    expected: true,
    errorIsFalse: false,
  },
  {
    name: 'not-complaint',
    value: () => determinationValue('NOT_COMPLAINT'),
    expected: true,
    errorIsFalse: false,
  },
  {
    name: 'unknown-outcome',
    value: () => ({ ...determinationValue('COMPLAINT'), outcome: 'MAYBE' }),
    expected: false,
    errorIsFalse: false,
  },
  { name: 'no-outcome', value: () => ({ schemaVersion: 1 }), expected: false, errorIsFalse: false },
  { name: 'bare-string', value: () => 'COMPLAINT', expected: false, errorIsFalse: true },
];

type Evaluation =
  | { endpoint: string; value: unknown; expensive: unknown }
  | { endpoint: string; error: string };

async function evaluate(jira: Jira, expression: string, issueKey: string): Promise<Evaluation> {
  const endpoints: [string, Route][] = [
    // meta.complexity is only returned when expanded.
    ['evaluate', route`/rest/api/3/expression/evaluate?expand=meta.complexity`],
    ['eval', route`/rest/api/3/expression/eval?expand=meta.complexity`],
  ];
  for (const [endpoint, path] of endpoints) {
    const reply = await jira.request(path, {
      method: 'POST',
      body: { expression, context: { issue: { key: issueKey } } },
    });
    if (reply.status === 404) continue;
    if (reply.status === 200) {
      return {
        endpoint,
        value: field(reply.body, 'value'),
        expensive: field(reply.body, 'meta', 'complexity', 'expensiveOperations'),
      };
    }
    return { endpoint, error: errorText(reply.body) || `HTTP ${reply.status}` };
  }
  return { endpoint: 'none', error: 'Both expression endpoints returned 404' };
}

export const s3Ops: Record<string, Op> = {
  's3-expression': async (jira, args) => {
    const issueKey = str(args, 'issueKey');
    const rows: { case: Case; results: Record<string, Evaluation> }[] = [];
    for (const c of CASES) {
      const value = c.value();
      if (value === undefined) await deleteProperty(jira, issueKey, DETERMINATION_KEY);
      else await setProperty(jira, issueKey, DETERMINATION_KEY, value);
      const results: Record<string, Evaluation> = {};
      for (const [id, expression] of Object.entries(EXPRESSIONS)) {
        results[id] = await evaluate(jira, expression, issueKey);
      }
      rows.push({ case: c, results });
    }
    await deleteProperty(jira, issueKey, DETERMINATION_KEY);
    const passing = GATE_CANDIDATES.filter((id) =>
      rows.every(({ case: c, results }) => {
        const r = results[id];
        if (!r) return false;
        return 'value' in r ? r.value === c.expected : c.errorIsFalse;
      }),
    );
    return {
      issueKey,
      expressions: EXPRESSIONS,
      rows: rows.map(({ case: c, results }) => ({ case: c.name, expected: c.expected, results })),
      passing,
      chosen: passing[0] ?? null,
    };
  },
};
