// "Set up the demo": wizard steps 1 to 4 in a row. No DOM and no bridge: the page passes in the
// same calls the step buttons make, so a step skips on the same condition its card shows as done.
import type { WizardState } from '../../../../src/api-types';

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
 * Reads the site, then runs each step that is not done, in order. A step that throws stops the run
 * with that step's own error; nothing after it runs.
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

  await run('project', state.demoProject.exists, () => ports.createProject());
  await run('load', state.demo.finishedAt !== null, () => ports.load(state));
  await run('devices', state.devices.registry !== null, () => ports.devices());
  await run('gate', state.gate === 'gated' || state.gate === 'partly-gated', () => ports.gate());
  return { state, ms: ports.now() - began };
}
