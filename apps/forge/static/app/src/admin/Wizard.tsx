import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { AdminState, GateChange, WizardState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { Notice } from '../shared/Notice';
import { cssVar, meterTokens } from './admin-labels';
import {
  type BatchReply,
  type LoadEvent,
  resumeDemoLoad,
  runDemoLoad,
  SlowdownWaits,
} from './demo-loader';
import { GateCard } from './Gate';
import { JudgePath } from './JudgePath';
import { demoReady, gateCardKey, type SetupPorts, type SetupStep, setupDemo } from './setup-demo';
import {
  DEMO_COPY,
  DEVICES_COPY,
  demoStep,
  devicesStep,
  type GateRun,
  gateStep,
  type LoadRun,
  loadProgress,
  MCP_COPY,
  mcpCommand,
  mcpStep,
  PROJECT_COPY,
  progressTenth,
  projectStep,
  REMOVE_COPY,
  type Run,
  removeConfirm,
  SETUP_COPY,
  STEP_STATUS_TEXT,
  STEP_TITLES,
  type StepView,
  setupDoneLine,
  setupFailedTitle,
  setupHelp,
  setupStepLine,
  slowDownLine,
  stepAppearance,
  stepPosition,
  WIZARD_INTRO,
  WIZARD_TITLE,
} from './wizard-labels';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Settings.tsx's Protected projects field, where "Use an existing project" sends focus. */
const PROJECTS_FIELD = 'nr-projects';

function StepMark({ index, status }: { index: number; status: StepView['status'] }) {
  // Decoration: the lozenge beside the heading says the state in words.
  return (
    <span className="nr-step-mark" aria-hidden="true">
      {status === 'done' ? (
        <svg width="12" height="12" viewBox="0 0 12 12" focusable="false" aria-hidden="true">
          <path d="M2.5 6.5l2.25 2.25L9.5 3.75" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      ) : status === 'failed' ? (
        '!'
      ) : (
        index
      )}
    </span>
  );
}

/**
 * One step: a numbered mark on the rail, the title with its state, the state line, the controls.
 * The state line takes focus when the step's button goes away (`lineRef`).
 */
function Step({
  index,
  view,
  lineId,
  lineRef,
  children,
}: {
  index: number;
  view: StepView;
  lineId?: string;
  lineRef: (node: HTMLDivElement | null) => void;
  children?: ReactNode;
}) {
  return (
    <li className="nr-step" data-status={view.status}>
      <StepMark index={index} status={view.status} />
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="xsmall" as="h3">
            <span className="nr-sr-only">{stepPosition(index)}</span>
            {STEP_TITLES[index - 1]}
          </Heading>
          <Lozenge appearance={stepAppearance(view.status)} isBold={view.status !== 'not-started'}>
            {STEP_STATUS_TEXT[view.status]}
          </Lozenge>
        </Inline>
        <div className="nr-focus" tabIndex={-1} ref={lineRef}>
          <Text id={lineId}>{view.line}</Text>
        </div>
        {children}
      </Stack>
    </li>
  );
}

function Failure({ title, message }: { title?: string; message: string | null }) {
  if (!message) return null;
  return (
    <Notice tone="error" title={title} headingLevel="h4">
      <Text>{message}</Text>
    </Notice>
  );
}

/** The demo load's determinate bar: the dataviz meter of the usage line, in its "ok" colours. */
function LoadBar({ loaded, total }: { loaded: number; total: number }) {
  const tokens = meterTokens('ok');
  const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
  const text = loadProgress(loaded, total);
  return (
    <Stack space="space.050">
      <div
        role="progressbar"
        aria-label={DEMO_COPY.barLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={loaded}
        aria-valuetext={text}
        className="nr-bar"
        style={{ backgroundColor: cssVar(tokens.track) }}
      >
        <div
          className="nr-bar-fill"
          style={{ transform: `scaleX(${ratio})`, backgroundColor: cssVar(tokens.fill) }}
        />
      </div>
      <Text size="small" color="color.text.subtle">
        <span className="nr-tabular">{text}</span>
      </Text>
    </Stack>
  );
}

/**
 * Spec §6.3 steps 1 to 4. Every state shown comes from the service: the wizard state after each
 * call, the batch replies while loading. `refresh` reads the admin and wizard state again;
 * `onLoading` tells the page when a demo load starts and stops (Remove demo data waits for it).
 */
export function Wizard({
  state,
  gateRecord,
  onState,
  onLoading,
  refresh,
}: {
  state: WizardState;
  gateRecord: AdminState['gates'][string] | null;
  onState: (next: WizardState) => void;
  onLoading: (loading: boolean) => void;
  refresh: () => Promise<void>;
}) {
  const [projectRun, setProjectRun] = useState<Run>('idle');
  const [devicesRun, setDevicesRun] = useState<Run>('idle');
  const [gateRun, setGateRun] = useState<GateRun>('idle');
  const [loadRun, setLoadRun] = useState<LoadRun>({ phase: 'idle' });
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [errors, setErrors] = useState<Record<'project' | 'demo' | 'devices', string | null>>({
    project: null,
    demo: null,
    devices: null,
  });
  // "Set up the demo": the step it is on and what it showed last, and how it ended.
  const [setupRun, setSetupRun] = useState<{
    running: boolean;
    line: string;
    tookMs: number | null;
    failed: { step: SetupStep; message: string } | null;
  }>({ running: false, line: '', tookMs: null, failed: null });
  const [gateEpoch, setGateEpoch] = useState(0);
  const setupActive = useRef(false);
  const waits = useRef(new SlowdownWaits());
  const setupLineId = useId();
  // WCAG 4.1.3: what finished or moved on, said without moving focus.
  const [said, setSaid] = useState('');
  const spokenTenth = useRef(-1);
  const gateLine = useId();
  const devicesBlocked = useId();
  const loadBlocked = useId();
  // WCAG 2.4.3: Create, Load, Resume and Set up devices go away once they have run (or, for a
  // load, once it starts), so focus moves to that step's state line instead of the page.
  const lines = useRef<(HTMLDivElement | null)[]>([]);
  const focusStep = useRef<number | null>(null);
  const lineRef = (step: number) => (node: HTMLDivElement | null) => {
    lines.current[step - 1] = node;
  };
  useEffect(() => {
    const step = focusStep.current;
    if (step === null) return;
    focusStep.current = null;
    lines.current[step - 1]?.focus();
  });

  const loading = loadRun.phase !== 'idle' && loadRun.phase !== 'failed';
  // A load batch and a device setup both rewrite the setup record, so neither starts during the
  // other (review minor 1).
  const settingUp = devicesRun === 'running';
  const setupBusy = setupRun.running;

  useEffect(() => onLoading(loading || setupBusy), [loading, setupBusy, onLoading]);

  // Ruling 3: closing or reloading the page mid-load leaves a half-filled batch behind.
  useEffect(() => {
    if (!loading && !setupBusy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [loading, setupBusy]);

  const fail = (step: 'project' | 'demo' | 'devices', error: unknown) =>
    setErrors((current) => ({ ...current, [step]: messageOf(error) }));
  const clear = (step: 'project' | 'demo' | 'devices') =>
    setErrors((current) => ({ ...current, [step]: null }));

  /** Runs one step's call and shows its state on the card; a failure shows there and is thrown. */
  async function perform(
    step: 'project' | 'devices',
    index: 1 | 3 | null,
    setRun: (run: Run) => void,
    request: () => Promise<WizardState>,
  ) {
    setRun('running');
    clear(step);
    try {
      const next = await request();
      // The focused line is read out, so the status region stays quiet here.
      if (index !== null) focusStep.current = index;
      onState(next);
      setRun('idle');
      return next;
    } catch (error) {
      fail(step, error);
      setRun('failed');
      throw error;
    }
  }

  /** A step button: whatever happens, the state shown afterwards is read again. */
  async function act(
    step: 'project' | 'devices',
    index: 1 | 3,
    setRun: (run: Run) => void,
    request: () => Promise<WizardState>,
  ) {
    await perform(step, index, setRun, request).catch(() => undefined);
    await refresh().catch(() => undefined);
  }

  const createProject = () =>
    act('project', 1, setProjectRun, () => call<WizardState>('createDemoProject'));
  const setUpDevices = () =>
    act('devices', 3, setDevicesRun, () => call<WizardState>('setupDevices'));

  const onEvent = (event: LoadEvent) => {
    switch (event.kind) {
      case 'progress': {
        const counts = { loaded: event.loaded, total: event.total };
        setProgress(counts);
        // A batch still waiting keeps the slow-down line on screen.
        setLoadRun((run) =>
          run.phase === 'slowdown' && waits.current.active
            ? { ...run, ...counts }
            : { phase: 'loading', ...counts },
        );
        const tenth = progressTenth(event.loaded, event.total);
        if (tenth !== spokenTenth.current) {
          spokenTenth.current = tenth;
          if (setupActive.current) {
            setSaid(`${setupStepLine('load', counts)}.`);
            setSetupRun((run) => ({ ...run, line: setupStepLine('load', counts) }));
          } else {
            setSaid(`${loadProgress(event.loaded, event.total)}.`);
          }
        }
        return;
      }
      case 'slowdown':
      case 'retrying': {
        // Several batches can wait at once: show the longest wait, and say it once on entry.
        const wait = waits.current.apply(event);
        setLoadRun((run) => {
          const counts = 'loaded' in run ? run : { loaded: 0, total: state.demo.total };
          return wait
            ? { phase: 'slowdown', ...counts, seconds: wait.seconds }
            : run.phase === 'slowdown'
              ? { phase: 'loading', ...counts }
              : run;
        });
        if (wait?.entered) setSaid(`${slowDownLine(wait.seconds)}.`);
        return;
      }
      case 'resuming':
        setLoadRun({ phase: 'resuming' });
        return;
      case 'finishing':
        setLoadRun({ phase: 'finishing' });
        return;
    }
  };

  const ports = {
    loadBatch: (batch: number) => call<BatchReply>('loadDemoBatch', { batch }),
    finish: () => call<WizardState>('finishDemoLoad'),
    readState: () => call<WizardState>('wizardState'),
    sleep,
    onEvent,
  };

  /** Step 2's call: a fresh load from `from`, or a resume. A failure shows on the card and is thrown. */
  async function runLoad(from: WizardState, resume: boolean) {
    clear('demo');
    spokenTenth.current = -1;
    waits.current.clear();
    setLoadRun(resume ? { phase: 'resuming' } : { phase: 'loading', ...from.demo });
    try {
      const next = resume ? await resumeDemoLoad(ports) : await runDemoLoad(from.demo, ports);
      onState(next);
      setLoadRun({ phase: 'idle' });
      return next;
    } catch (error) {
      fail('demo', error);
      setLoadRun({ phase: 'failed', error: messageOf(error) });
      throw error;
    } finally {
      waits.current.clear();
      setProgress(null);
    }
  }

  async function load(resume: boolean) {
    focusStep.current = 2;
    try {
      const next = await runLoad(state, resume);
      setSaid(demoStep(next, { phase: 'idle' }).line);
    } catch {
      // The card shows the failure.
    }
    await refresh().catch(() => undefined);
  }

  /** "Set up the demo": steps 1 to 4 through the same calls the step buttons make. */
  async function setUpDemo() {
    if (setupActive.current) return;
    const key = state.demoProject.key;
    setupActive.current = true;
    setSetupRun({ running: true, line: '', tookMs: null, failed: null });
    let at: SetupStep = 'project';
    const setupPorts: SetupPorts = {
      state: () => call<WizardState>('wizardState'),
      createProject: () =>
        perform('project', null, setProjectRun, () => call<WizardState>('createDemoProject')),
      // A load with batches already in resumes, as the Resume button does.
      load: (from) => runLoad(from, from.demo.loaded > 0),
      devices: () =>
        perform('devices', null, setDevicesRun, () => call<WizardState>('setupDevices')),
      gate: async () => {
        setGateRun('attach');
        try {
          const change = await call<GateChange>('attachGate', { projectKey: key });
          if (change.errors.length > 0) throw new Error(change.errors.join(' '));
          const next = await call<WizardState>('wizardState');
          onState(next);
          setGateRun('idle');
          return next;
        } catch (error) {
          setGateRun('failed');
          throw error;
        }
      },
      now: () => Date.now(),
      onStep: (step, status) => {
        setGateEpoch((n) => gateCardKey(n, step, status));
        if (status === 'running') {
          at = step;
          spokenTenth.current = -1;
          const line = setupStepLine(step);
          setSetupRun((run) => ({ ...run, line }));
          setSaid(`${line}.`);
        }
      },
    };
    try {
      const { state: next, ms } = await setupDemo(setupPorts);
      onState(next);
      setSetupRun({ running: false, line: '', tookMs: ms, failed: null });
      setSaid(setupDoneLine(ms));
    } catch (error) {
      setSetupRun({
        running: false,
        line: '',
        tookMs: null,
        failed: { step: at, message: messageOf(error) },
      });
      setSaid(`${setupFailedTitle(at)}.`);
    }
    setupActive.current = false;
    await refresh().catch(() => undefined);
  }

  const onGate = (run: GateRun) => {
    setGateRun(run);
    if (run === 'idle' || run === 'failed') void refresh().catch(() => undefined);
  };

  const project = projectStep(state, projectRun);
  const demo = demoStep(state, loadRun);
  const devices = devicesStep(state, devicesRun);
  const gate = gateStep(state, gateRun);
  const mcp = mcpStep(state);
  const counts = progress ?? { loaded: state.demo.loaded, total: state.demo.total };
  const showBar = loading || demo.status === 'failed' || demo.status === 'incomplete';
  const exists = state.demoProject.exists;
  const canLoad = exists && demo.status === 'not-started';
  const canResume = demo.status === 'failed' || demo.status === 'incomplete';
  // One definition of ready (setup-demo.ts): the guide card and "Demo ready" both follow it.
  const allDone = demoReady(state);
  const anyRunning =
    loading ||
    settingUp ||
    projectRun === 'running' ||
    ['read', 'attach', 'remove'].includes(gateRun);

  return (
    <Stack space="space.200">
      <div role="status" className="nr-sr-only">
        {said}
      </div>
      <Heading size="small" as="h2">
        {WIZARD_TITLE}
      </Heading>
      <Text>{WIZARD_INTRO}</Text>
      {allDone ? (
        <JudgePath took={setupRun.tookMs === null ? null : setupDoneLine(setupRun.tookMs)} />
      ) : (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button
              appearance="primary"
              isDisabled={setupBusy || anyRunning}
              aria-describedby={setupBusy ? setupLineId : undefined}
              onClick={() => void setUpDemo()}
            >
              {SETUP_COPY.button}
            </Button>
            <Text size="small" color="color.text.subtle">
              {setupHelp()}
            </Text>
          </Inline>
          {setupBusy && (
            <Text id={setupLineId}>
              <span className="nr-tabular">{setupRun.line}</span>
            </Text>
          )}
          {setupRun.failed && (
            <Notice tone="error" title={setupFailedTitle(setupRun.failed.step)} headingLevel="h3">
              <Text>{setupRun.failed.message}</Text>
            </Notice>
          )}
        </Stack>
      )}
      <ol className="nr-steps">
        <Step index={1} view={project} lineRef={lineRef(1)}>
          {!exists && (
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button
                appearance="primary"
                isLoading={projectRun === 'running'}
                onClick={() => void createProject()}
              >
                {PROJECT_COPY.create}
              </Button>
              <Button
                appearance="subtle"
                onClick={() => document.getElementById(PROJECTS_FIELD)?.focus()}
              >
                {PROJECT_COPY.existing}
              </Button>
            </Inline>
          )}
          {!exists && (
            <Text size="small" color="color.text.subtle">
              {PROJECT_COPY.existingHint}
            </Text>
          )}
          {project.status === 'incomplete' && (
            <Inline shouldWrap>
              <Button onClick={() => document.getElementById(PROJECTS_FIELD)?.focus()}>
                {PROJECT_COPY.goTo}
              </Button>
            </Inline>
          )}
          <Failure message={errors.project} />
        </Step>

        <Step index={2} view={demo} lineRef={lineRef(2)}>
          {showBar && <LoadBar loaded={counts.loaded} total={counts.total} />}
          {canLoad && (
            <Inline shouldWrap>
              <Button
                appearance="primary"
                isDisabled={settingUp}
                aria-describedby={settingUp ? loadBlocked : undefined}
                onClick={() => void load(false)}
              >
                {DEMO_COPY.load}
              </Button>
            </Inline>
          )}
          {canResume && (
            <Inline shouldWrap>
              <Button
                appearance="primary"
                isDisabled={settingUp}
                aria-describedby={settingUp ? loadBlocked : undefined}
                onClick={() => void load(true)}
              >
                {DEMO_COPY.resume}
              </Button>
            </Inline>
          )}
          {settingUp && (canLoad || canResume) && (
            <Text size="small" color="color.text.subtle" id={loadBlocked}>
              {DEMO_COPY.blocked}
            </Text>
          )}
          <Failure title={DEMO_COPY.failedTitle} message={errors.demo} />
        </Step>

        <Step index={3} view={devices} lineRef={lineRef(3)}>
          {exists && state.devices.registry === null && (
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button
                isLoading={devicesRun === 'running'}
                isDisabled={loading}
                aria-describedby={loading ? devicesBlocked : undefined}
                onClick={() => void setUpDevices()}
              >
                {DEVICES_COPY.setUp}
              </Button>
              {loading && (
                <Text size="small" color="color.text.subtle" id={devicesBlocked}>
                  {DEVICES_COPY.blocked}
                </Text>
              )}
            </Inline>
          )}
          <Failure message={errors.devices} />
        </Step>

        <Step index={4} view={gate} lineId={gateLine} lineRef={lineRef(4)}>
          {exists && (
            <GateCard
              // Remounts only after "Set up the demo" attached the gate, so the card drops the
              // status it cached; its own actions keep their rows and messages.
              key={gateEpoch}
              projectKey={state.demoProject.key}
              record={gateRecord}
              embedded
              attachBlockedBy={
                setupBusy ? setupLineId : state.demo.finishedAt ? undefined : gateLine
              }
              onActivity={onGate}
            />
          )}
        </Step>

        <Step index={5} view={mcp} lineRef={lineRef(5)}>
          <Text>{MCP_COPY.enable}</Text>
          <Text>{MCP_COPY.add}</Text>
          {/* Task 14: a read-only text area, so a keyboard user can reach the command, and focus
              selects it whole for copying. */}
          <textarea
            className="nr-command"
            readOnly
            rows={2}
            spellCheck={false}
            aria-label={MCP_COPY.commandLabel}
            onFocus={(event) => event.currentTarget.select()}
            value={mcpCommand(state.mcp.appId)}
          />
          <Text>{MCP_COPY.signIn}</Text>
        </Step>
      </ol>
    </Stack>
  );
}

/**
 * R17 and ruling 5: an inline confirmation that says what goes where, then the service's answer.
 * It stays mounted with the page, so its answer outlives the demo it removed.
 */
export function RemoveDemoData({
  available,
  blocked,
  onRemoved,
}: {
  /** Nightround holds something for the demo: the project, loaded requests or devices. */
  available: boolean;
  /** A demo load is running on this page. */
  blocked: boolean;
  onRemoved: (next: WizardState) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ note: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const copy = removeConfirm();
  const titleId = useId();
  const pointsId = useId();
  const blockedId = useId();
  // WCAG 2.4.3: the trigger and the confirmation replace each other, so focus follows the swap.
  // The confirmation opens on its safe button: a stray Enter keeps the data. After a removal the
  // trigger may be gone, so focus goes to the answer.
  const trigger = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const focusNext = useRef<'keep' | 'trigger' | 'answer' | null>(null);

  // After every render, so the target exists when it is focused; a no-op unless one is asked for.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    ({ keep, trigger, answer })[target].current?.focus();
  });

  const openConfirm = (open: boolean) => {
    focusNext.current = open ? 'keep' : 'trigger';
    setConfirming(open);
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const next = await call<WizardState>('removeDemoData');
      focusNext.current = 'answer';
      setResult({ note: next.note ?? null });
      await onRemoved(next);
    } catch (e) {
      focusNext.current = 'trigger';
      setError(messageOf(e));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  if (!available && !result && !error) return null;
  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">
        {REMOVE_COPY.title}
      </Heading>
      <Text>{REMOVE_COPY.intro}</Text>
      {confirming && !blocked ? (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset draws its legend in the border.
        <div className="nr-confirm" role="group" aria-labelledby={titleId}>
          <Stack space="space.100">
            <Text weight="bold" id={titleId}>
              {copy.title}
            </Text>
            <ul className="nr-points" id={pointsId}>
              {copy.points.map((point) => (
                <li key={point}>
                  <Text>{point}</Text>
                </li>
              ))}
            </ul>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button
                appearance="danger"
                isLoading={busy}
                aria-describedby={pointsId}
                onClick={() => void remove()}
              >
                {copy.confirm}
              </Button>
              <Button
                ref={keep}
                appearance="subtle"
                isDisabled={busy}
                onClick={() => openConfirm(false)}
              >
                {copy.cancel}
              </Button>
            </Inline>
          </Stack>
        </div>
      ) : (
        available && (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button
              ref={trigger}
              isDisabled={blocked}
              aria-describedby={blocked ? blockedId : undefined}
              onClick={() => openConfirm(true)}
            >
              {REMOVE_COPY.title}
            </Button>
            {blocked && (
              <Text size="small" color="color.text.subtle" id={blockedId}>
                {REMOVE_COPY.blocked}
              </Text>
            )}
          </Inline>
        )
      )}
      {error && (
        <Notice tone="error">
          <Text>{error}</Text>
        </Notice>
      )}
      {result && (
        <div className="nr-focus" tabIndex={-1} ref={answer}>
          <Notice tone="success">
            <Text>{REMOVE_COPY.done}</Text>
            {result.note && <Text>{result.note}</Text>}
          </Notice>
        </div>
      )}
    </Stack>
  );
}
