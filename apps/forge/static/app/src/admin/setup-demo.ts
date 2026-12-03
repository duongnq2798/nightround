// "Set up the demo": wizard steps 1 to 4 in a row. No DOM and no bridge: the page passes in the
// same calls the step buttons make, so a step skips on the same condition its card shows as done.
import type { WizardState } from '../../../../src/api-types';
import { demoStep, devicesStep, gateStep, projectStep } from './wizard-labels';

export type SetupStep = 'project' | 'load' | 'devices' | 'gate';

export interface SetupPorts {
  state(): Promise<WizardState>;
  createProject(): Promise<WizardState>;
  /** runDemoLoad or resumeDemoLoad bound to the page's ports; `from` is the state it starts from. */
  load(from: WizardState): Promise<WizardState>;
  devices(): Promise<WizardState>;
  gate(): Promise<WizardState>;
  now(): number;
  onStep(step: SetupStep, status: 'skipped' | 'running' | 'done' | 'failed', ms: number): void;
}

/**
 * The first of steps 1 to 4 that is not done, or null when the demo is ready. The project and
 * data steps are done as their cards show them. The gate counts as done when 'gated' or
 * 'partly-gated': on a JSM site the system workflow cannot be edited, so a partly-gated demo
 * project is how an attach ends there (its card still reads Incomplete).
 */
export function firstUndone(state: WizardState): SetupStep | null {
  if (!(state.demoProject.exists && state.demoProject.protected)) return 'project';
  if (state.demo.finishedAt === null) return 'load';
  if (state.devices.registry === null) return 'devices';
  if (state.gate !== 'gated' && state.gate !== 'partly-gated') return 'gate';
  return null;
}

/** The demo is ready for the judge path: the guide card shows and "Demo ready" is said. */
export const demoReady = (state: WizardState) => firstUndone(state) === null;

/** That step's own card line, as the wizard shows it. */
function lineOf(step: SetupStep, state: WizardState): string {
  switch (step) {
    case 'project':
      return projectStep(state, 'idle').line;
    case 'load':
      return demoStep(state, { phase: 'idle' }).line;
    case 'devices':
      return devicesStep(state, 'idle').line;
    case 'gate':
      return gateStep(state, 'idle').line;
  }
}

/**
 * Reads the site, then runs each step that is not done, in order. A step that throws stops the run
 * with that step's own error; nothing after it runs. A run that ends with the demo not ready fails
 * on the first step that is not done, with that step's card line.
 */
export async function setupDemo(ports: SetupPorts): Promise<{ state: WizardState; ms: number }> {
  const began = ports.now();
  let state = await ports.state();

  async function run(step: SetupStep, done: boolean, go: () => Promise<WizardState>) {
    if (done) {
      ports.onStep(step, 'skipped', 0);
      return;
    }
    const start = ports.now();
    ports.onStep(step, 'running', 0);
    try {
      state = await go();
    } catch (error) {
      ports.onStep(step, 'failed', ports.now() - start);
      throw error;
    }
    ports.onStep(step, 'done', ports.now() - start);
  }

  // createDemoProject refuses any existing CORV ("A project with key CORV already exists..."); an
  // existing project that is not protected stops the run with that refusal.
  await run('project', state.demoProject.exists && state.demoProject.protected, () =>
    ports.createProject(),
  );
  await run('load', state.demo.finishedAt !== null, () => ports.load(state));
  await run('devices', state.devices.registry !== null, () => ports.devices());
  // Attach is idempotent, so a partly-gated project runs it again; only 'gated' skips.
  await run('gate', state.gate === 'gated', () => ports.gate());

  const undone = firstUndone(state);
  if (undone !== null) {
    ports.onStep(undone, 'failed', 0);
    throw new Error(lineOf(undone, state));
  }
  return { state, ms: ports.now() - began };
}

/**
 * The key of the gate card. The card keeps its own rows and messages across its own actions, so
 * the key changes only when the gate was changed from outside it: after a setup run attached it.
 */
export const gateCardKey = (
  key: number,
  step: SetupStep,
  status: 'skipped' | 'running' | 'done' | 'failed',
) => (step === 'gate' && status === 'done' ? key + 1 : key);
