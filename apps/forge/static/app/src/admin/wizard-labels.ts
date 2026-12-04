// Text for the setup wizard (spec §6.3 steps 1–5). No DOM, and no run-time imports from the domain
// except the leaf constants of src/keys.ts, so Vitest checks this file and the admin bundle stays small; test/ui/wizard-labels.test.ts keeps
// the copied constants in step with the service.
import type { WizardState } from '../../../../src/api-types';
import { ACTION_KEYS } from '../../../../src/keys';
import { type Appearance, shortTime } from '../shared/labels';

/** domain/demo-load.ts DEMO_BATCH: requests per loadDemoBatch call. */
export const DEMO_BATCH_SIZE = 20;
/**
 * P5: demo batches loaded at once. The sequential load took 6.8 minutes and a judge's whole path
 * must fit in 5. A live measurement may set this back to 1; the loader works the same at 1.
 */
export const DEMO_PARALLEL = 3;
/** domain/demo/dataset.ts DEMO_PROJECT.name; the key comes with the wizard state. */
export const DEMO_NAME = 'Corvane Support';
const KEY = 'CORV';
/** domain/demo/dataset.ts CORVANE_DEVICES, counted. */
export const DEVICE_COUNTS = { products: 2, lots: 6 } as const;
/** Ruling 2: the service's recovery search is eventually consistent, so Resume waits this long. */
export const RESUME_DELAY_MS = 3000;

export type StepStatus = 'not-started' | 'running' | 'done' | 'failed' | 'incomplete' | 'optional';

export const STEP_STATUS_TEXT: Record<StepStatus, string> = {
  'not-started': 'Not started',
  running: 'In progress',
  done: 'Done',
  failed: 'Failed',
  incomplete: 'Incomplete',
  optional: 'Optional',
};

const APPEARANCE: Record<StepStatus, Appearance> = {
  'not-started': 'default',
  running: 'inprogress',
  done: 'success',
  failed: 'removed',
  incomplete: 'moved',
  optional: 'default',
};
export const stepAppearance = (status: StepStatus) => APPEARANCE[status];

export interface StepView {
  status: StepStatus;
  line: string;
}

/** What this page is doing for a step: nothing, a call in flight, or a call that failed. */
export type Run = 'idle' | 'running' | 'failed';

/** The demo load as this page runs it; the counts come from the service's replies. */
export type LoadRun =
  | { phase: 'idle' }
  | { phase: 'loading'; loaded: number; total: number }
  | { phase: 'slowdown'; loaded: number; total: number; seconds: number }
  | { phase: 'resuming' }
  | { phase: 'finishing' }
  | { phase: 'failed'; error: string };

/** The gate card's last action: in flight (which one), failed, or nothing. */
export type GateRun = 'idle' | 'failed' | 'read' | 'attach' | 'remove';

const PROJECT_FIRST = 'Create the project first.';
const FULL_NAME = `${DEMO_NAME} (${KEY})`;

export const WIZARD_TITLE = 'Set up the Corvane demo';

export const STEP_TITLES = [
  'Project',
  'Demo data',
  'Devices',
  'Resolve gate',
  'MCP tools',
] as const;

/** Said before each step's title, so a screen reader hears where the step sits. */
export const stepPosition = (index: number) => `Step ${index} of ${STEP_TITLES.length}: `;

export const WIZARD_INTRO =
  'Five steps set up the Corvane demo on this site. Run the first four in order; the fifth is optional. Each shows its current state.';

export const PROJECT_COPY = {
  create: `Create ${FULL_NAME}`,
  existing: 'Use an existing project',
  existingHint: 'Or protect a project you already have: add its key under Protected projects.',
  goTo: 'Go to Protected projects',
} as const;

export function projectStep(w: WizardState, run: Run): StepView {
  const { exists, protected: guarded } = w.demoProject;
  if (run === 'running') return { status: 'running', line: `Creating ${FULL_NAME}…` };
  if (exists && guarded) {
    return { status: 'done', line: `${FULL_NAME} is ready, and Nightround protects it.` };
  }
  if (exists) {
    return {
      status: 'incomplete',
      line: `${KEY} exists, but Nightround does not protect it. Add ${KEY} under Protected projects.`,
    };
  }
  if (run === 'failed') return { status: 'failed', line: `${FULL_NAME} was not created.` };
  return {
    status: 'not-started',
    line: `Creates the service project ${DEMO_NAME}, key ${KEY}, and protects it.`,
  };
}

export const loadProgress = (loaded: number, total: number) =>
  `Loaded ${loaded} of ${total} requests`;

export const slowDownLine = (seconds: number) =>
  `Jira asked us to slow down, continuing in ${seconds} s`;

export const DEMO_COPY = {
  load: 'Load demo data',
  resume: 'Resume',
  failedTitle: 'The load stopped',
  barLabel: 'Demo requests loaded',
  /** A load batch writes the whole setup record, so it waits for a device setup in flight. */
  blocked: 'The demo load can start again when the device setup finishes.',
} as const;

export function demoStep(w: WizardState, run: LoadRun): StepView {
  const { loaded, total, finishedAt, seeding } = w.demo;
  switch (run.phase) {
    case 'loading':
      return { status: 'running', line: 'Loading. Keep this page open until it finishes.' };
    case 'slowdown':
      return { status: 'running', line: slowDownLine(run.seconds) };
    case 'resuming':
      return {
        status: 'running',
        line: `Waiting ${RESUME_DELAY_MS / 1000} s for Jira to catch up, then resuming.`,
      };
    case 'finishing':
      return {
        status: 'running',
        line: 'All requests are in. Queuing live triage for the open ones…',
      };
    case 'failed':
      return {
        status: 'failed',
        line: `Stopped at ${loaded} of ${total} requests. Resume loads the batches that are left.`,
      };
  }
  if (!w.demoProject.exists) return { status: 'not-started', line: PROJECT_FIRST };
  if (finishedAt) {
    return {
      status: 'done',
      line: `${loadProgress(loaded, total)}. Finished ${shortTime(finishedAt)}.`,
    };
  }
  if (loaded >= total) {
    return {
      status: 'incomplete',
      line: `All ${total} requests are loaded, but the load did not finish. Resume to finish it.`,
    };
  }
  if (loaded > 0) {
    const elsewhere = seeding ? ' A load may still be running in another tab or window.' : '';
    return {
      status: 'incomplete',
      line: `Stopped at ${loaded} of ${total} requests. Resume to load the rest.${elsewhere}`,
    };
  }
  const batches = Math.ceil(total / DEMO_BATCH_SIZE);
  return {
    status: 'not-started',
    line: `Loads ${total} demo requests into ${KEY} in ${batches} batches. Keep this page open while it runs.`,
  };
}

export const DEVICES_COPY = {
  setUp: 'Set up devices',
  /** A load batch writes the whole setup record, so a device setup during a load can be lost. */
  blocked: 'Set up devices is available again when the demo load stops.',
} as const;

export function devicesStep(w: WizardState, run: Run): StepView {
  if (run === 'running') return { status: 'running', line: 'Setting up devices…' };
  if (w.devices.registry === 'assets') {
    return { status: 'done', line: 'Jira Assets: schema Nightround Devices' };
  }
  if (w.devices.registry === 'sql') {
    const reason = w.devices.reason ? `: ${w.devices.reason}` : '';
    return { status: 'done', line: `Stored in Nightround (Assets unavailable${reason})` };
  }
  if (run === 'failed') return { status: 'failed', line: 'Devices were not set up.' };
  if (!w.demoProject.exists) return { status: 'not-started', line: PROJECT_FIRST };
  return {
    status: 'not-started',
    line: `Adds the ${DEVICE_COUNTS.products} Corvane products and their ${DEVICE_COUNTS.lots} lots to Jira Assets. If Assets is unavailable, Nightround stores them itself.`,
  };
}

/** Spec §7, required order: why Attach waits for the demo data. */
export const GATE_AFTER_DATA =
  'Attach the gate after the demo data is loaded: the load resolves requests, and the gate would block that.';

const GATE_DOING: Record<'read' | 'attach' | 'remove', string> = {
  read: 'Reading the gate status…',
  attach: 'Attaching the gate…',
  remove: 'Removing the gate…',
};

export function gateStep(w: WizardState, run: GateRun): StepView {
  if (run === 'read' || run === 'attach' || run === 'remove') {
    return { status: 'running', line: GATE_DOING[run] };
  }
  if (run === 'failed') return { status: 'failed', line: 'The last gate action failed.' };
  if (w.gate === 'gated') {
    return { status: 'done', line: `Gated: Resolve on ${KEY} waits for a determination.` };
  }
  if (w.gate === 'partly-gated') {
    return {
      status: 'incomplete',
      line: 'Partly gated: some Done transitions are not blocked. The safety net reopens a request resolved without a determination.',
    };
  }
  if (!w.demoProject.exists) return { status: 'not-started', line: PROJECT_FIRST };
  if (!w.demo.finishedAt) return { status: 'not-started', line: GATE_AFTER_DATA };
  return {
    status: 'not-started',
    line: `Attach the gate so Resolve on ${KEY} waits for a determination.`,
  };
}

/** R17 and ruling 5: what goes to the trash, what is deleted for good, what stays. */
export function removeConfirm() {
  return {
    title: 'Remove the Corvane demo?',
    points: [
      `Nightround takes the gate off ${KEY}, then moves the project ${FULL_NAME} to Jira’s trash. A Jira admin can restore it from there for a while.`,
      `Nightround deletes its own records for ${KEY} for good: determinations, Night round scans and findings, lot counts, device list and request marks. A project restored from the trash comes back without them.`,
      'The Assets schema Nightround Devices, if there is one, stays in Jira Assets.',
    ],
    confirm: 'Remove demo data',
    cancel: 'Keep demo data',
  } as const;
}

export const REMOVE_COPY = {
  title: 'Remove demo data',
  intro: `Takes the Corvane demo off this site: the ${KEY} project and everything Nightround holds for it.`,
  done: 'Demo data removed.',
  blocked:
    'Remove demo data is available again when the load stops. Removing mid-load would leave half a batch behind.',
} as const;

/** The load is announced at most once per tenth of the way (WCAG 4.1.3 without the chatter). */
export const progressTenth = (loaded: number, total: number) =>
  total > 0 ? Math.floor((loaded / total) * 10) : 0;

/** Spec §6.3 step 5 and §14.4: the skills pre-approve `mcp__nightround`, so the name is fixed. */
export const MCP_SERVER_NAME = 'nightround';
export const mcpUrl = (appId: string) => `https://mcp.atlassian.com/forge/${appId}`;
export const mcpCommand = (appId: string) =>
  `claude mcp add --transport http ${MCP_SERVER_NAME} ${mcpUrl(appId)}`;

export const MCP_COPY = {
  enable:
    'A site admin turns the tools on first: in Atlassian Administration, open Connected apps, then Nightround, then Details, and under Tools, next to “Expose tools to MCP-compatible apps”, select “Enable tools”.',
  commandLabel: 'Command to add Nightround to Claude Code',
  add: 'Then add the server to Claude Code with this command:',
  signIn: `In Claude Code, run /mcp and sign in to Atlassian. Keep the name ${MCP_SERVER_NAME}: the Nightround skills pre-approve the tools of a server with that name.`,
} as const;

/** Step 5 never blocks the demo and has no state Nightround can read, so it is always optional. */
export function mcpStep(w: WizardState): StepView {
  return {
    status: 'optional',
    line: `Lets Claude Code and other MCP clients call the ${ACTION_KEYS.length} Nightround tools as the signed-in user. Tool names end in _${w.mcp.environment}.`,
  };
}

/**
 * Minutes "Set up the demo" takes, from the live measurement (Task 11): 2 min 30 s on 3 Dec, and
 * about 4 min 10 s of loading and setup work on 4 Dec, rounded up to the whole minute. Null would
 * mean not measured: the help line then promises no time.
 */
export const JUDGE_PATH_MINUTES: number | null = 5;

export const SETUP_COPY = { button: 'Set up the demo' } as const;

export const setupHelp = (minutes: number | null = JUDGE_PATH_MINUTES) =>
  minutes === null
    ? 'Runs steps 1 to 4 in a row.'
    : `Runs steps 1 to 4 in a row. It takes about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;

const SETUP_STEPS = ['project', 'load', 'devices', 'gate'] as const;
type SetupStepName = (typeof SETUP_STEPS)[number];
const SETUP_DOING: Record<SetupStepName, string> = {
  project: 'Creating the project',
  load: 'Loading demo data',
  devices: 'Setting up devices',
  gate: 'Attaching the gate',
};

const setupPosition = (step: SetupStepName) => `${SETUP_STEPS.indexOf(step) + 1} of 4`;

export const setupStepLine = (step: SetupStepName, counts?: { loaded: number; total: number }) =>
  `Step ${setupPosition(step)}: ${SETUP_DOING[step]}${counts ? `, ${counts.loaded} of ${counts.total}` : ''}`;

/**
 * One progress event of the demo load. The visible step line of a setup run follows every batch;
 * the live region speaks only when a new tenth is reached, so a screen reader is not flooded.
 */
export function loadProgressUpdate(
  counts: { loaded: number; total: number },
  spokenTenth: number,
  inSetup: boolean,
): { line: string | null; say: string | null; tenth: number } {
  const tenth = progressTenth(counts.loaded, counts.total);
  const line = inSetup ? setupStepLine('load', counts) : null;
  const said = inSetup ? `${line}.` : `${loadProgress(counts.loaded, counts.total)}.`;
  return { line, say: tenth === spokenTenth ? null : said, tenth };
}

export function setupDoneLine(ms: number) {
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return `Demo ready in ${seconds} s.`;
  return `Demo ready in ${minutes} min${seconds > 0 ? ` ${seconds} s` : ''}.`;
}

export const setupFailedTitle = (step: SetupStepName) =>
  `Set up the demo stopped at step ${setupPosition(step)}`;

/** What the demo data was written to show (domain/demo/dataset.ts); a test keeps them equal. */
export const DEMO_FACTS = {
  closed: 412,
  hidden: 7,
  request: 'CORV-418',
  lot: '2406A',
  /** Lot complaints in 30 days once the judge records the main demo request as a complaint. */
  lotAfter: 3,
  windowDays: 365,
} as const;

/**
 * The guide card. Counts are what the demo data was written to hold, never a promise of what a
 * scan returns.
 */
export const GUIDE_COPY = {
  title: 'Your demo is ready',
  items: [
    `In ${DEMO_NAME}, open Queues, then Night round, and start a round over ${DEMO_FACTS.windowDays} days. The demo data holds ${DEMO_FACTS.closed} closed requests, written to hide ${DEMO_FACTS.hidden} complaints.`,
    'Open the first finding: the quote is the sentence behind it.',
    `Open ${DEMO_FACTS.request} and record the determination as Complaint in the Nightround panel: the quote and the lot are already there.`,
    `Open the Lots tab: lot ${DEMO_FACTS.lot} now has ${DEMO_FACTS.lotAfter} complaints in 30 days and says “Consider CAPA”.`,
  ],
} as const;
