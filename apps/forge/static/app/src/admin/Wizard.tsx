import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { AdminState, WizardState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { Notice } from '../shared/Notice';
import { cssVar, meterTokens } from './admin-labels';
import { type BatchReply, type LoadEvent, resumeDemoLoad, runDemoLoad } from './demo-loader';
import { GateCard } from './Gate';
import {
  DEMO_COPY,
  DEVICES_COPY,
  demoStep,
  devicesStep,
  type GateRun,
  gateStep,
  type LoadRun,
  loadProgress,
  PROJECT_COPY,
  progressTenth,
  projectStep,
  REMOVE_COPY,
  type Run,
  removeConfirm,
  STEP_STATUS_TEXT,
  STEP_TITLES,
  type StepView,
  slowDownLine,
  stepAppearance,
  WIZARD_INTRO,
} from './wizard-labels';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Settings.tsx's Protected projects field, where "Use an existing project" sends focus. */
const PROJECTS_FIELD = 'nr-projects';

function StepMark({ index, status }: { index: number; status: StepView['status'] }) {
  // Decoration: the lozenge beside the heading says the state in words.
  return (
    <span className="nr-step-mark" aria-hidden="true">
      {status === 'done' ? (
        <svg width="12" height="12" viewBox="0 0 12 12" focusable="false">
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

/** One step: a numbered mark on the rail, the title with its state, the state line, the controls. */
function Step({
  index,
  view,
  lineId,
  children,
}: {
  index: number;
  view: StepView;
  lineId?: string;
  children?: ReactNode;
}) {
  return (
    <li className="nr-step" data-status={view.status}>
      <StepMark index={index} status={view.status} />
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="xsmall" as="h2">
            <span className="nr-sr-only">
              Step {index} of {STEP_TITLES.length}:{' '}
            </span>
            {STEP_TITLES[index - 1]}
          </Heading>
          <Lozenge appearance={stepAppearance(view.status)} isBold={view.status !== 'not-started'}>
            {STEP_STATUS_TEXT[view.status]}
          </Lozenge>
        </Inline>
        <Text id={lineId}>{view.line}</Text>
        {children}
      </Stack>
    </li>
  );
}

function Failure({ title, message }: { title?: string; message: string | null }) {
  if (!message) return null;
  return (
    <Notice tone="error" title={title} headingLevel="h3">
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
        aria-label="Demo data"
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
        <span className="nr-figures">{text}</span>
      </Text>
    </Stack>
  );
}

/**
 * Spec §6.3 steps 1 to 4. Every state shown comes from the service: the wizard state after each
 * call, the batch replies while loading. `refresh` reads the admin and wizard state again.
 */
export function Wizard({
  state,
  gateRecord,
  onState,
  refresh,
}: {
  state: WizardState;
  gateRecord: AdminState['gates'][string] | null;
  onState: (next: WizardState) => void;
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
  // WCAG 4.1.3: what finished or moved on, said without moving focus.
  const [said, setSaid] = useState('');
  const spokenTenth = useRef(-1);
  const gateLine = useId();

  const loading = loadRun.phase !== 'idle' && loadRun.phase !== 'failed';

  // Ruling 3: closing or reloading the page mid-load leaves a half-filled batch behind.
  useEffect(() => {
    if (!loading) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [loading]);

  const fail = (step: 'project' | 'demo' | 'devices', error: unknown) =>
    setErrors((current) => ({ ...current, [step]: messageOf(error) }));
  const clear = (step: 'project' | 'demo' | 'devices') =>
    setErrors((current) => ({ ...current, [step]: null }));

  /** Runs one step's call; whatever happens, the state shown afterwards is read again. */
  async function act(
    step: 'project' | 'devices',
    setRun: (run: Run) => void,
    request: () => Promise<WizardState>,
    line: (next: WizardState) => string,
  ) {
    setRun('running');
    clear(step);
    try {
      const next = await request();
      onState(next);
      setRun('idle');
      setSaid(line(next));
    } catch (error) {
      fail(step, error);
      setRun('failed');
    }
    await refresh().catch(() => undefined);
  }

  const createProject = () =>
    act(
      'project',
      setProjectRun,
      () => call<WizardState>('createDemoProject'),
      (next) => projectStep(next, 'idle').line,
    );
  const setUpDevices = () =>
    act(
      'devices',
      setDevicesRun,
      () => call<WizardState>('setupDevices'),
      (next) => devicesStep(next, 'idle').line,
    );

  const onEvent = (event: LoadEvent) => {
    switch (event.kind) {
      case 'progress': {
        setProgress({ loaded: event.loaded, total: event.total });
        setLoadRun({ phase: 'loading', loaded: event.loaded, total: event.total });
        const tenth = progressTenth(event.loaded, event.total);
        if (tenth !== spokenTenth.current) {
          spokenTenth.current = tenth;
          setSaid(`${loadProgress(event.loaded, event.total)}.`);
        }
        return;
      }
      case 'slowdown':
        setLoadRun((run) => {
          const counts = 'loaded' in run ? run : { loaded: 0, total: state.demo.total };
          if (run.phase !== 'slowdown') setSaid(`${slowDownLine(event.seconds)}.`);
          return { phase: 'slowdown', ...counts, seconds: event.seconds };
        });
        return;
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

  async function load(resume: boolean) {
    clear('demo');
    spokenTenth.current = -1;
    setLoadRun(resume ? { phase: 'resuming' } : { phase: 'loading', ...state.demo });
    try {
      const next = resume ? await resumeDemoLoad(ports) : await runDemoLoad(state.demo, ports);
      onState(next);
      setLoadRun({ phase: 'idle' });
      setSaid(demoStep(next, { phase: 'idle' }).line);
    } catch (error) {
      fail('demo', error);
      setLoadRun({ phase: 'failed', error: messageOf(error) });
    }
    setProgress(null);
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
  const counts = progress ?? { loaded: state.demo.loaded, total: state.demo.total };
  const showBar = loading || demo.status === 'failed' || demo.status === 'incomplete';
  const exists = state.demoProject.exists;

  return (
    <Stack space="space.200">
      <div role="status" className="nr-sr-only">
        {said}
      </div>
      <Text>{WIZARD_INTRO}</Text>
      <ol className="nr-steps">
        <Step index={1} view={project}>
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

        <Step index={2} view={demo}>
          {showBar && <LoadBar loaded={counts.loaded} total={counts.total} />}
          {exists && demo.status === 'not-started' && (
            <Inline shouldWrap>
              <Button appearance="primary" onClick={() => void load(false)}>
                {DEMO_COPY.load}
              </Button>
            </Inline>
          )}
          {(demo.status === 'failed' || demo.status === 'incomplete') && (
            <Inline shouldWrap>
              <Button appearance="primary" onClick={() => void load(true)}>
                {DEMO_COPY.resume}
              </Button>
            </Inline>
          )}
          <Failure title={DEMO_COPY.failedTitle} message={errors.demo} />
        </Step>

        <Step index={3} view={devices}>
          {exists && state.devices.registry === null && (
            <Inline shouldWrap>
              <Button isLoading={devicesRun === 'running'} onClick={() => void setUpDevices()}>
                {DEVICES_COPY.setUp}
              </Button>
            </Inline>
          )}
          <Failure message={errors.devices} />
        </Step>

        <Step index={4} view={gate} lineId={gateLine}>
          {exists && (
            <GateCard
              projectKey={state.demoProject.key}
              record={gateRecord}
              embedded
              attachBlockedBy={state.demo.finishedAt ? undefined : gateLine}
              onActivity={onGate}
            />
          )}
        </Step>
      </ol>
    </Stack>
  );
}

/** R17 and ruling 5: an inline confirmation that says what goes where, then the service's answer. */
export function RemoveDemoData({ onRemoved }: { onRemoved: (next: WizardState) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ note: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const copy = removeConfirm();
  const titleId = useId();
  const pointsId = useId();
  // WCAG 2.4.3: the trigger and the confirmation replace each other, so focus follows the swap.
  // The confirmation opens on its safe button: a stray Enter keeps the data.
  const trigger = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (confirming ? keep : trigger).current?.focus();
  }, [confirming]);

  const openConfirm = (open: boolean) => {
    moveFocus.current = true;
    setConfirming(open);
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const next = await call<WizardState>('removeDemoData');
      setResult({ note: next.note ?? null });
      await onRemoved(next);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
      openConfirm(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">
        {REMOVE_COPY.title}
      </Heading>
      <Text>{REMOVE_COPY.intro}</Text>
      {confirming ? (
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
        <Inline shouldWrap>
          <Button ref={trigger} onClick={() => openConfirm(true)}>
            {REMOVE_COPY.title}
          </Button>
        </Inline>
      )}
      {error && (
        <Notice tone="error">
          <Text>{error}</Text>
        </Notice>
      )}
      {result && (
        <Notice tone="success">
          <Text>{REMOVE_COPY.done}</Text>
          {result.note && <Text>{result.note}</Text>}
        </Notice>
      )}
    </Stack>
  );
}
