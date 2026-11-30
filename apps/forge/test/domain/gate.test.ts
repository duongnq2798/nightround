import { describe, expect, it } from 'vitest';
import {
  gateRule,
  gateStatusFrom,
  gateTargets,
  isGateRule,
  regate,
  summarizeWorkflows,
  updatePayload,
  type WorkflowBundle,
  type WorkflowUsage,
} from '../../src/domain/gate';
import type { Json } from '../../src/domain/json';

const statuses = [
  { id: '1', name: 'Waiting for support', statusCategory: 'TODO', statusReference: 'r-new' },
  { id: '2', name: 'In progress', statusCategory: 'IN_PROGRESS', statusReference: 'r-prog' },
  { id: '3', name: 'Resolved', statusCategory: 'DONE', statusReference: 'r-done' },
  { id: '4', name: 'Canceled', statusCategory: 'DONE', statusReference: 'r-cancel' },
  { id: '5', name: 'Unused', statusCategory: 'TODO', statusReference: 'r-unused' },
];
const other = { ruleKey: 'system:check-permission-validator', parameters: { permissionKey: 'X' } };
const t = (id: string, to: string, validators: Json[] = []): Json => ({
  id,
  name: `to ${to}`,
  type: 'DIRECTIONAL',
  toStatusReference: to,
  validators,
});
const wf = (id: string, name: string, transitions: Json[], extra: Json = {}): Json => ({
  id,
  name,
  version: { id: `v-${id}`, versionNumber: 3 },
  scope: { type: 'GLOBAL' },
  statuses: ['r-new', 'r-prog', 'r-done', 'r-cancel'].map((statusReference) => ({
    statusReference,
  })),
  transitions,
  ...extra,
});
const rule = gateRule('app-1', 'env-1');
const fulfilment = wf('w1', 'NRT: Service Request Fulfilment workflow', [
  t('11', 'r-prog', [other]),
  t('21', 'r-done', [other]),
  t('31', 'r-cancel'),
]);
const bundle: WorkflowBundle = {
  statuses,
  workflows: [
    fulfilment,
    wf('w2', 'jira', [t('41', 'r-done')]),
    wf('w3', 'Locked', [t('51', 'r-done')], { isEditable: false }),
    wf('w4', 'Shared one', [t('61', 'r-done')]),
  ],
};
const usage = new Map<string, WorkflowUsage>([
  ['w1', { otherProjects: 0, issueTypeIds: ['10001', '10002'] }],
  ['w2', { otherProjects: 5, issueTypeIds: ['10005'] }],
  ['w3', { otherProjects: 0, issueTypeIds: ['10006'] }],
  ['w4', { otherProjects: null, issueTypeIds: ['10007'] }],
]);

describe('gateRule', () => {
  it('points at the nightround-gate extension of this app and environment', () => {
    expect(rule).toEqual({
      ruleKey: 'forge:expression-validator',
      parameters: {
        key: 'ari:cloud:ecosystem::extension/app-1/env-1/static/nightround-gate',
        config: '{}',
        disabled: 'false',
        tag: '',
      },
    });
    expect(isGateRule(rule)).toBe(true);
    expect(isGateRule(other)).toBe(false);
  });
});

describe('regate', () => {
  it('adds the gate to every transition into a Done status, Cancel included', () => {
    const transitions = regate(bundle, fulfilment, rule);
    const validators = (id: string) =>
      (transitions.find((x) => x.id === id)?.validators as Json[]) ?? [];
    expect(validators('11')).toEqual([other]);
    expect(validators('21')).toEqual([other, rule]);
    expect(validators('31')).toEqual([rule]);
  });
  it('is idempotent and removes only the gate', () => {
    const gated = { ...fulfilment, transitions: regate(bundle, fulfilment, rule) };
    expect(regate(bundle, gated, rule)).toEqual(gated.transitions);
    const removed = regate(bundle, gated, null);
    expect(removed.find((x) => x.id === '21')?.validators).toEqual([other]);
    expect(removed.find((x) => x.id === '31')?.validators).toEqual([]);
  });
});

describe('summarizeWorkflows and gateStatusFrom', () => {
  it('marks system, locked and shared workflows as not gateable', () => {
    const summary = summarizeWorkflows(bundle, usage);
    expect(summary.map((w) => [w.name, w.state])).toEqual([
      ['NRT: Service Request Fulfilment workflow', 'not-gated'],
      ['jira', 'not-editable'],
      ['Locked', 'not-editable'],
      ['Shared one', 'shared'],
    ]);
    expect(summary[0]).toMatchObject({ doneTransitions: 2, gatedTransitions: 0 });
  });
  it('reports partly-gated and gated workflows and the issue types left uncovered', () => {
    const half = { ...fulfilment, transitions: [t('21', 'r-done', [rule]), t('31', 'r-cancel')] };
    const full = { ...fulfilment, transitions: regate(bundle, fulfilment, rule) };
    const partly = summarizeWorkflows({ statuses, workflows: [half] }, usage);
    expect(partly[0]?.state).toBe('partly-gated');
    const summary = summarizeWorkflows(
      { ...bundle, workflows: [full, ...bundle.workflows.slice(1)] },
      usage,
    );
    expect(summary[0]?.state).toBe('gated');
    expect(gateStatusFrom(summary)).toEqual({
      state: 'partly-gated',
      notGatedIssueTypeIds: ['10005', '10006', '10007'],
    });
    expect(gateStatusFrom(summary.slice(0, 1))).toEqual({
      state: 'gated',
      notGatedIssueTypeIds: [],
    });
    expect(gateStatusFrom(summary.slice(1)).state).toBe('not-gated');
    expect(gateStatusFrom([]).state).toBe('not-gated');
  });
});

describe('gateTargets and updatePayload', () => {
  it('attaches only to editable, unshared workflows and removes from any editable one', () => {
    const summary = summarizeWorkflows(bundle, usage);
    expect(gateTargets(bundle, summary, 'attach').map((w) => w.id)).toEqual(['w1']);
    const gatedShared = wf('w4', 'Shared one', [t('61', 'r-done', [rule])]);
    const withGate = { ...bundle, workflows: [fulfilment, gatedShared] };
    const summary2 = summarizeWorkflows(withGate, usage);
    expect(gateTargets(withGate, summary2, 'remove').map((w) => w.id)).toEqual(['w4']);
  });
  it('sends the update fields and only the statuses the workflows use', () => {
    const payload = updatePayload(bundle, [fulfilment], rule);
    const workflows = payload.workflows as Json[];
    expect(Object.keys(workflows[0] ?? {}).sort()).toEqual(
      ['id', 'statuses', 'transitions', 'version'].sort(),
    );
    expect((payload.statuses as Json[]).map((s) => s.statusReference)).toEqual([
      'r-new',
      'r-prog',
      'r-done',
      'r-cancel',
    ]);
    expect((payload.statuses as Json[])[0]).toEqual({
      id: '1',
      name: 'Waiting for support',
      statusCategory: 'TODO',
      statusReference: 'r-new',
    });
  });
});
