import { route } from '@forge/api';
import { SCHEMA_VERSION, TriagePropertySchema, type Verdict } from '@nightround/contract';
import { RULES_VERSION } from '@nightround/screening';
import { field, type Jira, list } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  errorText,
  setProperty,
  TRIAGE_KEY,
} from '../jira-helpers';
import { num, type Op, sleep, str } from '../op';

/** A triage property that passes the contract schema. */
function triageValue(verdict: Verdict) {
  return TriagePropertySchema.parse({
    schemaVersion: SCHEMA_VERSION,
    verdict,
    score: verdict === 'likely' ? 80 : 5,
    harmSignal: false,
    howTo: false,
    categories: [],
    evidence: [],
    ae: null,
    udis: [],
    lots: [],
    rulesVersion: RULES_VERSION,
    model: null,
    mode: 'rules-only',
    at: new Date().toISOString(),
  });
}

async function search(jira: Jira, jql: string, reconcileIssues?: number[]) {
  const reply = await jira.request(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: {
      jql,
      fields: ['summary'],
      maxResults: 50,
      ...(reconcileIssues ? { reconcileIssues } : {}),
    },
  });
  if (reply.status !== 200)
    return { status: reply.status, keys: [] as string[], error: errorText(reply.body) };
  const keys = list(field(reply.body, 'issues')).map((i) => String(field(i, 'key')));
  return { status: 200, keys: keys.sort() };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

export const s4Ops: Record<string, Op> = {
  's4-jql': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const waitMs = num(args, 'waitSeconds', 35) * 1000;
    const a = await createIssue(jira, projectKey, 'S4 likely, complaint');
    const b = await createIssue(jira, projectKey, 'S4 unlikely');
    const c = await createIssue(jira, projectKey, 'S4 no properties');
    await setProperty(jira, a.key, TRIAGE_KEY, triageValue('likely'));
    await setProperty(jira, a.key, DETERMINATION_KEY, determinationValue('COMPLAINT'));
    await setProperty(jira, b.key, TRIAGE_KEY, triageValue('unlikely'));
    const written = Date.now();

    const scope = `project = ${projectKey} AND key in (${a.key}, ${b.key}, ${c.key})`;
    const queries = [
      { id: 'Q1', jql: `${scope} AND nrProbeVerdict = likely`, expected: [a.key] },
      {
        id: 'Q2',
        jql: `${scope} AND issue.property["nightround-triage"].verdict = likely`,
        expected: [a.key],
      },
      { id: 'Q3', jql: `${scope} AND nrProbeOutcome = COMPLAINT`, expected: [a.key] },
      { id: 'Q4', jql: `${scope} AND nrProbeOutcome IS EMPTY`, expected: [b.key, c.key].sort() },
      { id: 'Q5', jql: `${scope} AND nrProbeOutcome IS NOT EMPTY`, expected: [a.key] },
      { id: 'Q6', jql: `${scope} AND nrProbeVerdict != likely`, expected: [b.key] },
    ];
    const results = new Map<string, { matchedAfterMs: number | null; last: unknown }>();
    while (Date.now() - written < waitMs) {
      for (const q of queries) {
        if (results.get(q.id)?.matchedAfterMs != null) continue;
        const r = await search(jira, q.jql);
        results.set(q.id, {
          matchedAfterMs: same(r.keys, q.expected) ? Date.now() - written : null,
          last: r,
        });
      }
      if (queries.every((q) => results.get(q.id)?.matchedAfterMs != null)) break;
      await sleep(2000);
    }

    // Read-after-write: a fresh write, searched at once with and without reconcileIssues.
    const d = await createIssue(jira, projectKey, 'S4 reconcile');
    await setProperty(jira, d.key, TRIAGE_KEY, triageValue('likely'));
    const fresh = `key = ${d.key} AND nrProbeVerdict = likely`;
    const plain = await search(jira, fresh);
    const reconciled = await search(jira, fresh, [Number(d.id)]);

    return {
      issues: { likelyComplaint: a.key, unlikely: b.key, none: c.key },
      queries: queries.map((q) => ({ ...q, ...results.get(q.id) })),
      readAfterWrite: {
        plain: plain.keys.includes(d.key),
        reconciled: reconciled.keys.includes(d.key),
        reconciledError: reconciled.error,
      },
    };
  },
};
