import { describe, expect, it } from 'vitest';
import type { WizardState } from '../../src/api-types';
import { type SetupPorts, type SetupStep, setupDemo } from '../../static/app/src/admin/setup-demo';

const ALL = Array.from({ length: 21 }, (_, i) => i + 1);

function state(over: Partial<WizardState> = {}): WizardState {
  return {
    demoProject: { key: 'CORV', exists: false, protected: false },
    demo: { loaded: 0, total: 418, doneBatches: [], finishedAt: null, seeding: false },
    devices: { registry: null, reason: null },
    gate: null,
    mcp: { appId: 'app-1', environment: 'development' },
    ...over,
  };
}

const withProject = (s: WizardState): WizardState => ({
  ...s,
  demoProject: { key: 'CORV', exists: true, protected: true },
});
const withData = (s: WizardState): WizardState => ({
  ...s,
  demo: {
    loaded: 418,
    total: 418,
    doneBatches: ALL,
    finishedAt: '2026-12-01T10:04:00.000Z',
    seeding: false,
  },
});
const withDevices = (s: WizardState): WizardState => ({
  ...s,
  devices: { registry: 'assets', reason: null },
});
const withGate = (s: WizardState): WizardState => ({ ...s, gate: 'gated' });

/** Fake ports over one site: each step moves the site on, and every call is logged. */
function fake(start: WizardState, failAt?: { step: SetupStep; error: Error }) {
  let site = start;
  let clock = 0;
  const calls: string[] = [];
  const marks: [SetupStep, string, number][] = [];
  const loadFrom: WizardState[] = [];
  const step = async (name: SetupStep, next: (s: WizardState) => WizardState) => {
    calls.push(name);
    clock += 1000;
    if (failAt?.step === name) throw failAt.error;
    site = next(site);
    return site;
  };
  const ports: SetupPorts = {
    state: async () => site,
    createProject: () => step('project', withProject),
    load: (from) => {
      loadFrom.push(from);
      return step('load', withData);
    },
    devices: () => step('devices', withDevices),
    gate: () => step('gate', withGate),
    now: () => clock,
    onStep: (name, status, ms) => marks.push([name, status, ms]),
  };
  return { ports, calls, marks, loadFrom };
}

describe('setupDemo', () => {
  it('runs the four steps in order on an empty site and times each', async () => {
    const f = fake(state());
    const result = await setupDemo(f.ports);
    expect(f.calls).toEqual(['project', 'load', 'devices', 'gate']);
    expect(f.marks).toEqual([
      ['project', 'running', 0],
      ['project', 'done', 1000],
      ['load', 'running', 0],
      ['load', 'done', 1000],
      ['devices', 'running', 0],
      ['devices', 'done', 1000],
      ['gate', 'running', 0],
      ['gate', 'done', 1000],
    ]);
    expect(result.ms).toBe(4000);
    expect(result.state).toMatchObject({ gate: 'gated', devices: { registry: 'assets' } });
  });

  it('skips a step whose state is done', async () => {
    const f = fake(withData(withProject(state())));
    await setupDemo(f.ports);
    expect(f.marks.slice(0, 2)).toEqual([
      ['project', 'skipped', 0],
      ['load', 'skipped', 0],
    ]);
    expect(f.calls).toEqual(['devices', 'gate']);
  });

  it('skips everything on a site that is already set up, and says so', async () => {
    const f = fake(withGate(withDevices(withData(withProject(state())))));
    await setupDemo(f.ports);
    expect(f.calls).toEqual([]);
    expect(f.marks.map(([, status]) => status)).toEqual([
      'skipped',
      'skipped',
      'skipped',
      'skipped',
    ]);
  });

  it('counts a partly-gated project as the gate step done', async () => {
    const f = fake({ ...withDevices(withData(withProject(state()))), gate: 'partly-gated' });
    await setupDemo(f.ports);
    expect(f.calls).toEqual([]);
  });

  it('stops at the first failure with that step’s message', async () => {
    const f = fake(withData(withProject(state())), {
      step: 'devices',
      error: new Error('Assets is not available.'),
    });
    await expect(setupDemo(f.ports)).rejects.toThrow('Assets is not available.');
    expect(f.calls).toEqual(['devices']);
    expect(f.marks.at(-1)).toEqual(['devices', 'failed', 1000]);
  });

  it('resumes a stopped load from what is loaded', async () => {
    const stopped = withProject(
      state({
        demo: {
          loaded: 60,
          total: 418,
          doneBatches: [1, 2, 3],
          finishedAt: null,
          seeding: true,
        },
      }),
    );
    const f = fake(stopped);
    await setupDemo(f.ports);
    expect(f.calls[0]).toBe('load');
    expect(f.loadFrom[0]?.demo).toMatchObject({ loaded: 60, doneBatches: [1, 2, 3] });
  });
});
