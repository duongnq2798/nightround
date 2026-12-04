import { describe, expect, it } from 'vitest';
import type { WizardState } from '../../src/api-types';
import { CORVANE_DEVICES, corvaneDataset, DEMO_PROJECT } from '../../src/domain/demo/dataset';
import { DEMO_BATCH } from '../../src/domain/demo-load';
import { SettingsSchema } from '../../src/domain/settings';
import { ACTION_KEYS } from '../../src/keys';
import {
  DEMO_BATCH_SIZE,
  DEMO_COPY,
  DEMO_FACTS,
  DEMO_NAME,
  DEVICE_COUNTS,
  DEVICES_COPY,
  demoStep,
  devicesStep,
  GUIDE_COPY,
  gateStep,
  JUDGE_PATH_MINUTES,
  loadProgress,
  loadProgressUpdate,
  MCP_COPY,
  MCP_SERVER_NAME,
  mcpCommand,
  mcpStep,
  mcpUrl,
  PROJECT_COPY,
  progressTenth,
  projectStep,
  REMOVE_COPY,
  removeConfirm,
  SETUP_COPY,
  STEP_STATUS_TEXT,
  STEP_TITLES,
  setupDoneLine,
  setupFailedTitle,
  setupHelp,
  setupStepLine,
  slowDownLine,
  stepAppearance,
  stepPosition,
  WIZARD_INTRO,
  WIZARD_TITLE,
} from '../../static/app/src/admin/wizard-labels';

const ALL_BATCHES = Array.from({ length: 21 }, (_, i) => i + 1);
const FIRST_SEVEN = ALL_BATCHES.slice(0, 7);

function wizard(overrides: Partial<WizardState> = {}): WizardState {
  return {
    demoProject: { key: 'CORV', exists: true, protected: true },
    demo: { loaded: 0, total: 418, doneBatches: [], finishedAt: null, seeding: false },
    devices: { registry: null, reason: null },
    gate: null,
    mcp: { appId: 'app-1', environment: 'development' },
    ...overrides,
  };
}

const empty = wizard({ demoProject: { key: 'CORV', exists: false, protected: false } });
const loaded = wizard({
  demo: {
    loaded: 418,
    total: 418,
    doneBatches: ALL_BATCHES,
    finishedAt: '2026-12-01T10:04:00.000Z',
    seeding: false,
  },
});

describe('wizard copy constants', () => {
  it('keeps the service’s batch size, project name and device counts without importing them', () => {
    expect(DEMO_BATCH_SIZE).toBe(DEMO_BATCH);
    expect(DEMO_NAME).toBe(DEMO_PROJECT.name);
    expect(DEVICE_COUNTS).toEqual({
      products: CORVANE_DEVICES.products.length,
      lots: CORVANE_DEVICES.lots.length,
    });
  });

  it('names every status in words, so the lozenge never rests on colour', () => {
    expect(STEP_STATUS_TEXT).toEqual({
      'not-started': 'Not started',
      running: 'In progress',
      done: 'Done',
      failed: 'Failed',
      incomplete: 'Incomplete',
      optional: 'Optional',
    });
    expect(stepAppearance('done')).toBe('success');
    expect(stepAppearance('failed')).toBe('removed');
    expect(stepAppearance('running')).toBe('inprogress');
    expect(stepAppearance('optional')).toBe('default');
  });
});

describe('step 1, the project', () => {
  it('not started: says what the step creates', () => {
    expect(projectStep(empty, 'idle')).toEqual({
      status: 'not-started',
      line: 'Creates the service project Corvane Support, key CORV, and protects it.',
    });
  });
  it('running', () => {
    expect(projectStep(empty, 'running')).toEqual({
      status: 'running',
      line: 'Creating Corvane Support (CORV)…',
    });
  });
  it('done, from the state after the call', () => {
    expect(projectStep(wizard(), 'idle')).toEqual({
      status: 'done',
      line: 'Corvane Support (CORV) is ready, and Nightround protects it.',
    });
  });
  it('failed: the project is not there', () => {
    expect(projectStep(empty, 'failed')).toEqual({
      status: 'failed',
      line: 'Corvane Support (CORV) was not created.',
    });
  });
  it('incomplete: the project exists but is not protected, whatever the last call did', () => {
    const unprotected = wizard({ demoProject: { key: 'CORV', exists: true, protected: false } });
    for (const run of ['idle', 'failed'] as const) {
      expect(projectStep(unprotected, run)).toEqual({
        status: 'incomplete',
        line: 'CORV exists, but Nightround does not protect it. Add CORV under Protected projects.',
      });
    }
  });
});

describe('step 2, the demo data', () => {
  it('waits for the project', () => {
    expect(demoStep(empty, { phase: 'idle' })).toEqual({
      status: 'not-started',
      line: 'Create the project first.',
    });
  });
  it('not started: says how much it loads, in batches computed from the total', () => {
    expect(demoStep(wizard(), { phase: 'idle' })).toEqual({
      status: 'not-started',
      line: 'Loads 418 demo requests into CORV in 21 batches. Keep this page open while it runs.',
    });
  });
  it('running, and each phase of the run', () => {
    expect(demoStep(wizard(), { phase: 'loading', loaded: 140, total: 418 })).toEqual({
      status: 'running',
      line: 'Loading. Keep this page open until it finishes.',
    });
    expect(demoStep(wizard(), { phase: 'slowdown', loaded: 140, total: 418, seconds: 12 })).toEqual(
      { status: 'running', line: 'Jira asked us to slow down, continuing in 12 s' },
    );
    expect(demoStep(wizard(), { phase: 'resuming' })).toEqual({
      status: 'running',
      line: 'Waiting 3 s for Jira to catch up, then resuming.',
    });
    expect(demoStep(wizard(), { phase: 'finishing' })).toEqual({
      status: 'running',
      line: 'All requests are in. Queuing live triage for the open ones…',
    });
  });
  it('done, with when it finished', () => {
    expect(demoStep(loaded, { phase: 'idle' })).toEqual({
      status: 'done',
      line: 'Loaded 418 of 418 requests. Finished 2026-12-01 10:04 UTC.',
    });
  });
  it('failed: says where it stopped', () => {
    const stopped = wizard({
      demo: { loaded: 140, total: 418, doneBatches: FIRST_SEVEN, finishedAt: null, seeding: true },
    });
    expect(demoStep(stopped, { phase: 'failed', error: 'Jira said no.' })).toEqual({
      status: 'failed',
      line: 'Stopped at 140 of 418 requests. Resume loads the batches that are left.',
    });
  });
  it('incomplete: a load that stopped earlier, and one that loaded everything but did not finish', () => {
    const stopped = wizard({
      demo: { loaded: 140, total: 418, doneBatches: FIRST_SEVEN, finishedAt: null, seeding: false },
    });
    expect(demoStep(stopped, { phase: 'idle' })).toEqual({
      status: 'incomplete',
      line: 'Stopped at 140 of 418 requests. Resume to load the rest.',
    });
    const busy = wizard({
      demo: { loaded: 140, total: 418, doneBatches: FIRST_SEVEN, finishedAt: null, seeding: true },
    });
    expect(demoStep(busy, { phase: 'idle' }).line).toBe(
      'Stopped at 140 of 418 requests. Resume to load the rest. A load may still be running in another tab or window.',
    );
    const unfinished = wizard({
      demo: { loaded: 418, total: 418, doneBatches: ALL_BATCHES, finishedAt: null, seeding: false },
    });
    expect(demoStep(unfinished, { phase: 'idle' })).toEqual({
      status: 'incomplete',
      line: 'All 418 requests are loaded, but the load did not finish. Resume to finish it.',
    });
  });
});

describe('the load progress text', () => {
  it('counts requests', () => {
    expect(loadProgress(140, 418)).toBe('Loaded 140 of 418 requests');
    expect(loadProgress(0, 418)).toBe('Loaded 0 of 418 requests');
  });
  it('says the slow-down wait in seconds', () => {
    expect(slowDownLine(30)).toBe('Jira asked us to slow down, continuing in 30 s');
  });
});

describe('step 3, the devices', () => {
  it('waits for the project', () => {
    expect(devicesStep(empty, 'idle')).toEqual({
      status: 'not-started',
      line: 'Create the project first.',
    });
  });
  it('not started: says what it adds and the fallback', () => {
    expect(devicesStep(wizard(), 'idle')).toEqual({
      status: 'not-started',
      line: 'Adds the 2 Corvane products and their 6 lots to Jira Assets. If Assets is unavailable, Nightround stores them itself.',
    });
  });
  it('running', () => {
    expect(devicesStep(wizard(), 'running')).toEqual({
      status: 'running',
      line: 'Setting up devices…',
    });
  });
  it('done in Assets, or in Nightround with the reason Assets was unavailable', () => {
    expect(devicesStep(wizard({ devices: { registry: 'assets', reason: null } }), 'idle')).toEqual({
      status: 'done',
      line: 'Jira Assets: schema Nightround Devices',
    });
    const sql = wizard({ devices: { registry: 'sql', reason: 'Assets is not enabled.' } });
    expect(devicesStep(sql, 'idle')).toEqual({
      status: 'done',
      line: 'Stored in Nightround (Assets unavailable: Assets is not enabled.)',
    });
    const noReason = wizard({ devices: { registry: 'sql', reason: null } });
    expect(devicesStep(noReason, 'idle').line).toBe('Stored in Nightround (Assets unavailable)');
  });
  it('failed', () => {
    expect(devicesStep(wizard(), 'failed')).toEqual({
      status: 'failed',
      line: 'Devices were not set up.',
    });
  });
});

describe('step 4, the gate', () => {
  it('waits for the demo data (spec §7, required order)', () => {
    expect(gateStep(wizard(), 'idle')).toEqual({
      status: 'not-started',
      line: 'Attach the gate after the demo data is loaded: the load resolves requests, and the gate would block that.',
    });
    expect(gateStep(empty, 'idle').line).toBe('Create the project first.');
  });
  it('not started once the data is in', () => {
    for (const gate of [null, 'not-gated'] as const) {
      expect(gateStep({ ...loaded, gate }, 'idle')).toEqual({
        status: 'not-started',
        line: 'Attach the gate so Resolve on CORV waits for a determination.',
      });
    }
  });
  it('running, with what it is doing', () => {
    expect(gateStep(loaded, 'attach')).toEqual({ status: 'running', line: 'Attaching the gate…' });
    expect(gateStep(loaded, 'read').line).toBe('Reading the gate status…');
    expect(gateStep(loaded, 'remove').line).toBe('Removing the gate…');
  });
  it('done, and partly done', () => {
    expect(gateStep({ ...loaded, gate: 'gated' }, 'idle')).toEqual({
      status: 'done',
      line: 'Gated: Resolve on CORV waits for a determination.',
    });
    expect(gateStep({ ...loaded, gate: 'partly-gated' }, 'idle')).toEqual({
      status: 'incomplete',
      line: 'Partly gated: some Done transitions are not blocked. The safety net reopens a request resolved without a determination.',
    });
  });
  it('failed', () => {
    expect(gateStep(loaded, 'failed')).toEqual({
      status: 'failed',
      line: 'The last gate action failed.',
    });
  });
});

describe('the Remove demo data confirmation (R17)', () => {
  const confirm = removeConfirm();

  it('asks with the action, not "Are you sure?"', () => {
    expect(confirm.title).toBe('Remove the Corvane demo?');
    expect(confirm.confirm).toBe('Remove demo data');
    expect(confirm.cancel).toBe('Keep demo data');
  });
  it('names the project and says it goes to Jira’s trash', () => {
    expect(confirm.points[0]).toBe(
      'Nightround takes the gate off CORV, then moves the project Corvane Support (CORV) to Jira’s trash. A Jira admin can restore it from there for a while.',
    );
  });
  it('says what is deleted for good, and what stays', () => {
    expect(confirm.points[1]).toBe(
      'Nightround deletes its own records for CORV for good: determinations, Night round scans and findings, lot counts, device list and request marks. A project restored from the trash comes back without them.',
    );
    expect(confirm.points[2]).toBe(
      'The Assets schema Nightround Devices, if there is one, stays in Jira Assets.',
    );
  });
});

describe('the wizard frame', () => {
  it('names the section and tells a screen reader where each step sits', () => {
    expect(WIZARD_TITLE).toBe('Set up the Corvane demo');
    expect(STEP_TITLES).toEqual(['Project', 'Demo data', 'Devices', 'Resolve gate', 'MCP tools']);
    expect(stepPosition(1)).toBe('Step 1 of 5: ');
    expect(stepPosition(5)).toBe('Step 5 of 5: ');
    expect(WIZARD_INTRO).toBe(
      'Five steps set up the Corvane demo on this site. Run the first four in order; the fifth is optional. Each shows its current state.',
    );
  });
  it('offers both ways to a project, and the way to protect an unprotected CORV', () => {
    expect(PROJECT_COPY).toEqual({
      create: 'Create Corvane Support (CORV)',
      existing: 'Use an existing project',
      existingHint: 'Or protect a project you already have: add its key under Protected projects.',
      goTo: 'Go to Protected projects',
    });
  });
  it('names the progress bar by what it counts', () => {
    expect(DEMO_COPY.barLabel).toBe('Demo requests loaded');
  });
  it('announces the load at most once per tenth', () => {
    expect(progressTenth(0, 418)).toBe(0);
    expect(progressTenth(140, 418)).toBe(3);
    expect(progressTenth(418, 418)).toBe(10);
    expect(progressTenth(0, 0)).toBe(0);
  });
  it('moves the visible line with every batch and announces only a new tenth', () => {
    const counts = { loaded: 360, total: 418 };
    // 340 and 360 are both in the 8th tenth: the line still moves, nothing new is said.
    expect(loadProgressUpdate(counts, 8, true)).toEqual({
      line: 'Step 2 of 4: Loading demo data, 360 of 418',
      say: null,
      tenth: 8,
    });
    expect(loadProgressUpdate(counts, 7, true)).toEqual({
      line: 'Step 2 of 4: Loading demo data, 360 of 418',
      say: 'Step 2 of 4: Loading demo data, 360 of 418.',
      tenth: 8,
    });
    expect(loadProgressUpdate(counts, 7, false)).toEqual({
      line: null,
      say: 'Loaded 360 of 418 requests.',
      tenth: 8,
    });
  });
  it('says why Load and Resume wait while devices are being set up', () => {
    expect(DEMO_COPY.blocked).toBe('The demo load can start again when the device setup finishes.');
  });
  it('says why Set up devices waits while a load runs', () => {
    expect(DEVICES_COPY.blocked).toBe(
      'Set up devices is available again when the demo load stops.',
    );
  });
  it('says why Remove demo data waits while a load runs', () => {
    expect(REMOVE_COPY.blocked).toBe(
      'Remove demo data is available again when the load stops. Removing mid-load would leave half a batch behind.',
    );
  });
});

describe('step 5, MCP tools (spec §6.3)', () => {
  const appId = '7d76671e-1b94-44a5-a0b5-78e5950f669b';

  it('builds the Claude Code command from the app ID, with the server name the skills pre-approve', () => {
    expect(mcpUrl(appId)).toBe(`https://mcp.atlassian.com/forge/${appId}`);
    expect(mcpCommand(appId)).toBe(
      `claude mcp add --transport http nightround https://mcp.atlassian.com/forge/${appId}`,
    );
    expect(MCP_SERVER_NAME).toBe('nightround');
  });

  it('counts the tools from the action list', () => {
    expect(mcpStep(empty).line).toContain(`the ${ACTION_KEYS.length} Nightround tools`);
  });

  it('is optional whatever the other steps say, and names the tool suffix of this environment', () => {
    for (const w of [empty, loaded]) {
      expect(mcpStep(w)).toEqual({
        status: 'optional',
        line: 'Lets Claude Code and other MCP clients call the 8 Nightround tools as the signed-in user. Tool names end in _development.',
      });
    }
  });

  it('says where a site admin turns the tools on, and how to sign in', () => {
    expect(MCP_COPY).toEqual({
      enable:
        'A site admin turns the tools on first: in Atlassian Administration, open Connected apps, then Nightround, then Details, and under Tools, next to “Expose tools to MCP-compatible apps”, select “Enable tools”.',
      commandLabel: 'Command to add Nightround to Claude Code',
      add: 'Then add the server to Claude Code with this command:',
      signIn:
        'In Claude Code, run /mcp and sign in to Atlassian. Keep the name nightround: the Nightround skills pre-approve the tools of a server with that name.',
    });
  });
});

describe('the judge path copy', () => {
  it('names the button and its help line, with the time only once it is measured', () => {
    expect(SETUP_COPY.button).toBe('Set up the demo');
    expect(setupHelp(null)).toBe('Runs steps 1 to 4 in a row.');
    expect(setupHelp(5)).toBe('Runs steps 1 to 4 in a row. It takes about 5 minutes.');
    expect(setupHelp(1)).toBe('Runs steps 1 to 4 in a row. It takes about 1 minute.');
    // Task 11 measured setup at 2 min 30 s (3 Dec) and about 4 min 10 s of work (4 Dec), rounded up.
    expect(JUDGE_PATH_MINUTES).toBe(5);
    expect(setupHelp()).toBe('Runs steps 1 to 4 in a row. It takes about 5 minutes.');
  });

  it('says which step is running, with the load counts', () => {
    expect(setupStepLine('project')).toBe('Step 1 of 4: Creating the project');
    expect(setupStepLine('load', { loaded: 120, total: 418 })).toBe(
      'Step 2 of 4: Loading demo data, 120 of 418',
    );
    expect(setupStepLine('load')).toBe('Step 2 of 4: Loading demo data');
    expect(setupStepLine('devices')).toBe('Step 3 of 4: Setting up devices');
    expect(setupStepLine('gate')).toBe('Step 4 of 4: Attaching the gate');
  });

  it('says the time taken in minutes and seconds', () => {
    expect(setupDoneLine(192_000)).toBe('Demo ready in 3 min 12 s.');
    expect(setupDoneLine(180_000)).toBe('Demo ready in 3 min.');
    expect(setupDoneLine(42_400)).toBe('Demo ready in 42 s.');
  });

  it('names the step it stopped at', () => {
    expect(setupFailedTitle('devices')).toBe('Set up the demo stopped at step 3 of 4');
  });

  it('keeps the guide card’s counts equal to what the demo data was written to show', () => {
    const data = corvaneDataset();
    expect(DEMO_FACTS.closed).toBe(data.filter((t) => t.closed).length);
    expect(DEMO_FACTS.hidden).toBe(data.filter((t) => t.role === 'hidden-complaint').length);
    expect(`CORV-${data.findIndex((t) => t.role === 'main-demo') + 1}`).toBe(DEMO_FACTS.request);
    expect(CORVANE_DEVICES.lots.map((l) => l.lot)).toContain(DEMO_FACTS.lot);
  });

  it('reaches “Consider CAPA” on the guide’s lot only once the main demo request is recorded', () => {
    const data = corvaneDataset();
    const onLot = (t: unknown) => JSON.stringify(t).includes(DEMO_FACTS.lot);
    const determined = data.filter((t) => t.role === 'determined' && onLot(t));
    const main = data.find((t) => t.role === 'main-demo');
    expect(main && onLot(main)).toBe(true);
    expect(determined.every((t) => (t.determination?.dayZeroDaysAgo ?? 99) < 30)).toBe(true);
    expect(determined.length + 1).toBe(DEMO_FACTS.lotAfter);
    const threshold = SettingsSchema.parse({}).lotThreshold;
    expect(determined.length).toBeLessThan(threshold);
    expect(DEMO_FACTS.lotAfter).toBeGreaterThanOrEqual(threshold);
  });

  it('gives the guide card four items, and no promise of a scan result', () => {
    expect(GUIDE_COPY.title).toBe('Your demo is ready');
    expect(GUIDE_COPY.items).toHaveLength(4);
    expect(GUIDE_COPY.items[0]).toBe(
      'In Corvane Support, open Queues, then Night round, and start a round over 365 days. The demo data holds 412 closed requests, written to hide 7 complaints.',
    );
    expect(GUIDE_COPY.items[1]).toBe(
      'Open the first finding: the quote is the sentence behind it.',
    );
    expect(GUIDE_COPY.items[2]).toBe(
      'Open CORV-418 and record the determination as Complaint in the Nightround panel: the quote and the lot are already there.',
    );
    expect(GUIDE_COPY.items[3]).toBe(
      'Open the Lots tab: lot 2406A now has 3 complaints in 30 days and says “Consider CAPA”.',
    );
  });
});
