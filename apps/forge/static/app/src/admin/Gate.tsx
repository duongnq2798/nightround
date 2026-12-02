import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { useEffect, useId, useRef, useState } from 'react';
import type {
  AdminState,
  BlockCheck,
  GateChange,
  ProjectGate,
  WorkflowGate,
} from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { shortTime } from '../shared/labels';
import { Notice } from '../shared/Notice';
import {
  attemptLine,
  blockCheckSummary,
  canCheck,
  changeSummary,
  deletionNote,
  GATE_STATE_TEXT,
  gateAppearance,
  gateReadText,
  workflowNote,
} from './admin-labels';
import type { GateRun } from './wizard-labels';

/** Inside the wizard the card sits under a step's h3, so its own headings go one level down. */
type SubLevel = 'h3' | 'h4';

function BlockCheckResult({ check, level }: { check: BlockCheck; level: SubLevel }) {
  const summary = blockCheckSummary(check);
  return (
    <Notice
      tone={summary.ok ? 'success' : 'error'}
      title={summary.ok ? 'The gate holds' : 'The gate did not hold'}
      headingLevel={level}
    >
      <Stack space="space.050">
        <Text>{summary.text}</Text>
        {check.attempts.map((attempt) => (
          <Text key={`${attempt.from}|${attempt.transition}|${attempt.to}`} size="small">
            {attemptLine(attempt)}
          </Text>
        ))}
        <Text size="small">{deletionNote(check)}</Text>
      </Stack>
    </Notice>
  );
}

function WorkflowRow({
  projectKey,
  workflow,
  typeName,
  level,
}: {
  projectKey: string;
  workflow: WorkflowGate;
  typeName: (id: string) => string;
  level: SubLevel;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BlockCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const note = workflowNote(workflow);
  // WCAG 2.4.3: the trigger and the confirmation replace each other, so focus follows the swap.
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const consequence = useId();

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (confirming ? confirm : trigger).current?.focus();
  }, [confirming]);

  const openConfirm = (open: boolean) => {
    moveFocus.current = true;
    setConfirming(open);
  };

  const run = async () => {
    openConfirm(false);
    setBusy(true);
    setError(null);
    try {
      setResult(await call<BlockCheck>('checkGate', { projectKey, workflowId: workflow.id }));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="xxsmall" as={level}>
          {workflow.name}
        </Heading>
        <Lozenge appearance={gateAppearance(workflow.state)}>
          {GATE_STATE_TEXT[workflow.state]}
        </Lozenge>
        <Text size="small">
          {workflow.gatedTransitions} of {workflow.doneTransitions} Done transitions gated
        </Text>
      </Inline>
      <Text size="small" color="color.text.subtle">
        Issue types: {workflow.issueTypeIds.map(typeName).join(', ') || 'none'}
      </Text>
      {note && <Text size="small">{note}</Text>}
      {canCheck(workflow) &&
        (confirming ? (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Text size="small" id={consequence}>
              This creates a test request in {projectKey}, tries every Done transition, then deletes
              it.
            </Text>
            <Button
              ref={confirm}
              appearance="warning"
              spacing="compact"
              aria-describedby={consequence}
              onClick={() => void run()}
            >
              Run block check
            </Button>
            <Button appearance="subtle" spacing="compact" onClick={() => openConfirm(false)}>
              Cancel
            </Button>
          </Inline>
        ) : (
          <Inline shouldWrap>
            <Button
              ref={trigger}
              spacing="compact"
              isLoading={busy}
              onClick={() => openConfirm(true)}
            >
              Run block check
            </Button>
          </Inline>
        ))}
      {error && (
        <Notice tone="error">
          <Text>{error}</Text>
        </Notice>
      )}
      {result && <BlockCheckResult check={result} level={level} />}
    </Stack>
  );
}

/**
 * Spec §6.3 step 4: attach or remove the gate per project, and prove it with the S2 check. Inside
 * the wizard the step shows the title and the state, so the card leaves its own out (`embedded`),
 * keeps Attach off until the demo data is in (`attachBlockedBy`, the ID of the text that says why)
 * and reports each action, so the step can show it and read the state again (`onActivity`).
 */
export function GateCard({
  projectKey,
  record,
  embedded = false,
  attachBlockedBy,
  onActivity,
}: {
  projectKey: string;
  record: AdminState['gates'][string] | null;
  embedded?: boolean;
  attachBlockedBy?: string | undefined;
  onActivity?: (run: GateRun) => void;
}) {
  const [gate, setGate] = useState<ProjectGate | null>(null);
  const [change, setChange] = useState<GateChange | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState('');

  async function run<T>(
    what: 'read' | 'attach' | 'remove',
    request: () => Promise<T>,
    /** Shows the result and says whether the action did what it asked for. */
    done: (result: T) => boolean,
  ) {
    setBusy(what);
    setError(null);
    onActivity?.(what);
    let failed = true;
    try {
      failed = !done(await request());
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
      onActivity?.(failed ? 'failed' : 'idle');
    }
  }

  const read = () =>
    run(
      'read',
      () => call<ProjectGate>('gateStatus', { projectKey }),
      (result) => {
        setGate(result);
        setSaid(gateReadText(result));
        return true;
      },
    );
  const changeGate = (mode: 'attach' | 'remove') =>
    run(
      mode,
      () => call<GateChange>(mode === 'attach' ? 'attachGate' : 'removeGate', { projectKey }),
      (result) => {
        setChange(result);
        setGate(result.status);
        return result.errors.length === 0;
      },
    );
  const typeName = (id: string) => gate?.issueTypes.find((t) => t.id === id)?.name ?? id;
  const shown = gate?.state ?? record?.state ?? null;

  return (
    <Stack space="space.150">
      <div role="status" className="nr-sr-only">
        {said}
      </div>
      {!embedded && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="small" as="h2">
            Resolve gate: {projectKey}
          </Heading>
          {shown && (
            <Lozenge appearance={gateAppearance(shown)} isBold>
              {GATE_STATE_TEXT[shown]}
            </Lozenge>
          )}
        </Inline>
      )}
      {!gate && record && (
        <Text size="small" color="color.text.subtle">
          Last read {shortTime(record.checkedAt)}.
        </Text>
      )}
      <Inline space="space.100" shouldWrap>
        <Button isLoading={busy === 'read'} onClick={() => void read()}>
          Read gate status
        </Button>
        <Button
          appearance="primary"
          isLoading={busy === 'attach'}
          isDisabled={attachBlockedBy !== undefined}
          aria-describedby={attachBlockedBy}
          onClick={() => void changeGate('attach')}
        >
          Attach gate
        </Button>
        <Button
          appearance="subtle"
          isLoading={busy === 'remove'}
          onClick={() => void changeGate('remove')}
        >
          Remove gate
        </Button>
      </Inline>
      {error && (
        <Notice tone="error">
          <Text>{error}</Text>
        </Notice>
      )}
      {change && (
        <Notice tone={change.errors.length > 0 ? 'error' : 'success'}>
          <Text>{changeSummary(change)}</Text>
        </Notice>
      )}
      {gate?.workflows.map((workflow) => (
        <WorkflowRow
          key={workflow.id}
          projectKey={projectKey}
          workflow={workflow}
          typeName={typeName}
          level={embedded ? 'h4' : 'h3'}
        />
      ))}
    </Stack>
  );
}
