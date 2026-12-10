import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { events } from '@forge/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PanelState, ReportabilityPayload, SubmitPayload } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { LoadFailed } from '../shared/LoadFailed';
import { DECISION_SUPPORT, mirrorMessage, statusChip } from '../shared/labels';
import { Notice } from '../shared/Notice';
import { localToday } from '../shared/reporting-labels';
import { announcement } from './announce';
import { DeterminationForm, DeterminationSummary } from './Determination';
import { FastPath, SuggestionCard } from './Suggestion';

/** While a triage is pending the panel asks again every 5 s, for at most 3 minutes. */
const POLL_MS = 5000;
const POLL_LIMIT_MS = 180_000;

export function App() {
  const [state, setState] = useState<PanelState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pollingSince = useRef<number | null>(null);
  const reported = useRef(false);
  // WCAG 4.1.3: changes that arrive without a focus move are said in a status region.
  const [status, setStatus] = useState('');
  const previous = useRef<PanelState | null>(null);
  // WCAG 2.4.3: a submit unmounts the form and its button, so focus goes to the record.
  const record = useRef<HTMLElement>(null);
  const focusRecord = useRef(false);

  const load = useCallback(async () => {
    try {
      setState(await call<PanelState>('getState', { localToday: localToday() }));
      setError(null);
      if (!reported.current) {
        reported.current = true;
        // Measured live in Task 12: time from the iframe's start to the first state.
        console.info(`nightround panel ready in ${Math.round(performance.now())} ms`);
      }
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!state) return;
    const said = announcement(previous.current, state);
    previous.current = state;
    if (said) setStatus(said);
    if (focusRecord.current && state.determination) {
      focusRecord.current = false;
      record.current?.focus();
    }
  }, [state]);

  useEffect(() => {
    if (!state?.pending) {
      pollingSince.current = null;
      return;
    }
    pollingSince.current ??= Date.now();
    if (Date.now() - pollingSince.current > POLL_LIMIT_MS) return;
    const timer = setTimeout(() => void load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [state, load]);

  useEffect(() => {
    const subscription = events.on('JIRA_ISSUE_CHANGED', () => void load());
    return () => {
      void subscription.then((s) => s.unsubscribe()).catch(() => undefined);
    };
  }, [load]);

  const act = async (key: 'rerun' | 'submit', payload?: SubmitPayload) => {
    setBusy(true);
    try {
      // I3: every call sends the local date, so the clocks read on the reviewer's today.
      setState(await call<PanelState>(key, { ...payload, localToday: localToday() }));
      setError(null);
      if (key === 'submit') focusRecord.current = true;
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Fix round 2, N3: a reportability decision. A refusal is returned, so the confirm notice says
   * it where the reviewer is; on success the recorded line takes focus (Reporting.tsx).
   */
  const recordDecision = async (payload: ReportabilityPayload): Promise<string | null> => {
    setBusy(true);
    try {
      setState(
        await call<PanelState>('recordReportability', { ...payload, localToday: localToday() }),
      );
      setError(null);
      return null;
    } catch (e) {
      return messageOf(e);
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return error ? <LoadFailed message={error} onRetry={load} /> : <Spinner label="Loading" />;
  }
  if (!state.protectedProject) {
    return (
      <Text color="color.text.subtle">
        Nightround is not active for this project. A Jira admin can turn it on in Nightround setup.
      </Text>
    );
  }
  const chip = statusChip(state);
  const mirror = mirrorMessage(state.mirror);
  return (
    <Stack space="space.200">
      <div role="status" className="nr-sr-only">
        {status}
      </div>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={chip.appearance} isBold>
          {chip.text}
        </Lozenge>
        <Text size="small" color="color.text.subtle">
          Nightround suggests; a reviewer decides.
        </Text>
      </Inline>
      {error && (
        <Notice tone="error">
          <Text>{error}</Text>
        </Notice>
      )}
      {state.gateActive === false && (
        <Notice tone="warning" title="Gate not active">
          <Text>
            Resolve is not blocked for this request type. If it is resolved without a determination,
            Nightround reopens it. A Jira admin can attach the gate in Nightround setup.
          </Text>
        </Notice>
      )}
      {mirror && (
        <Notice tone="error" title={mirror.title}>
          <Text>{mirror.body}</Text>
        </Notice>
      )}
      {state.determination && (
        <DeterminationSummary
          view={state.determination}
          state={state}
          busy={busy}
          onRecord={recordDecision}
          ref={record}
        />
      )}
      <SuggestionCard state={state} busy={busy} onRerun={() => void act('rerun')} />
      <FastPath state={state} busy={busy} onSubmit={(p) => void act('submit', p)} />
      <DeterminationForm
        key={state.determination?.recordId ?? 'new'}
        state={state}
        busy={busy}
        onSubmit={(p) => void act('submit', p)}
      />
      <Text size="small" color="color.text.subtle">
        {DECISION_SUPPORT}
      </Text>
    </Stack>
  );
}
