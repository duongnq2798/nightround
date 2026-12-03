import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { realtime, view } from '@forge/bridge';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { FindingsPage, NightRoundState, ReopenResult } from '../../../../src/api-types';
import type { ScanProgress } from '../../../../src/ports';
import { call, messageOf } from '../shared/api';
import { LoadFailed } from '../shared/LoadFailed';
import { Notice } from '../shared/Notice';
import { Findings } from './Findings';
import { withFindings } from './findings-page';
import { Lots } from './Lots';
import { watchScan } from './live';
import { ScanCard, SWEEP_COLOURS } from './Progress';
import {
  type Announced,
  DECISION_SUPPORT,
  INTRO_WHAT,
  INTRO_WHY,
  NO_SCAN,
  NOT_ACTIVE,
  PAGE,
  progressAnnouncement,
  QUEUE_LOAD_HINT,
  START,
} from './queue-labels';
import { reopenInChunks } from './reopen-chunks';
import { StartRound } from './Start';
import { currentCounts } from './sweep';

type Tab = 'findings' | 'lots';
const TABS: readonly Tab[] = ['findings', 'lots'];

/** Two tabs with the ARIA tabs pattern: arrows, Home and End move between them. */
function Tabs({ tab, onSelect }: { tab: Tab; onSelect: (tab: Tab) => void }) {
  const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ findings: null, lots: null });
  const move = (event: KeyboardEvent) => {
    const at = TABS.indexOf(tab);
    const next =
      event.key === 'ArrowRight'
        ? TABS[(at + 1) % TABS.length]
        : event.key === 'ArrowLeft'
          ? TABS[(at - 1 + TABS.length) % TABS.length]
          : event.key === 'Home'
            ? TABS[0]
            : event.key === 'End'
              ? TABS[TABS.length - 1]
              : undefined;
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="nr-tabs" role="tablist" aria-label={PAGE.tabs.label}>
      {TABS.map((name) => (
        <button
          key={name}
          ref={(node) => {
            refs.current[name] = node;
          }}
          type="button"
          role="tab"
          className="nr-tab"
          id={`nr-tab-${name}`}
          aria-selected={tab === name}
          aria-controls={`nr-panel-${name}`}
          tabIndex={tab === name ? 0 : -1}
          onClick={() => onSelect(name)}
          onKeyDown={move}
        >
          {PAGE.tabs[name]}
        </button>
      ))}
    </div>
  );
}

export function App() {
  const [state, setState] = useState<NightRoundState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [findingsError, setFindingsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [live, setLive] = useState<ScanProgress | null>(null);
  const [starting, setStarting] = useState(false);
  const [tab, setTab] = useState<Tab>('findings');
  const [siteUrl, setSiteUrl] = useState<string | null>(null);
  // WCAG 4.1.3: progress, finding counts and the end of a round are said in a status region.
  const [status, setStatus] = useState('');
  const announced = useRef<Announced | null>(null);
  const startedAt = useRef<number | undefined>(undefined);
  const reported = useRef(false);
  // WCAG 2.4.3: Start goes away while a round runs, so focus moves to the round card.
  const card = useRef<HTMLElement>(null);
  const focusCard = useRef(false);

  /** Reads the page state; throws, so a caller can tell a failed read from an empty one. */
  const refresh = useCallback(async (light = false) => {
    try {
      const next = await call<NightRoundState>(
        'getNightRound',
        light ? { light: true } : undefined,
      );
      setState(next);
      setLoadError(null);
      // A full answer carries the findings, so an earlier findings failure no longer applies.
      if (!light) setFindingsError(null);
      if (!reported.current) {
        reported.current = true;
        // Measured live in Task 10: time from the iframe's start to the first answer rendered.
        console.info(`nightround queue ready in ${Math.round(performance.now())} ms`);
      }
      return next;
    } catch (e) {
      setLoadError(messageOf(e));
      throw e;
    }
  }, []);
  /** R17: the findings of the round the light call returned. */
  const loadFindings = useCallback(async (scanId: string) => {
    setFindingsError(null);
    try {
      const page = await call<FindingsPage>('getFindings', { scanId });
      setState((current) => withFindings(current, page));
      setStatus(PAGE.findingsLoaded);
    } catch (e) {
      setFindingsError(messageOf(e));
    }
  }, []);
  const load = useCallback(async () => {
    try {
      const first = await refresh(true);
      if (first.scan && !first.findingsLoaded) await loadFindings(first.scan.id);
    } catch {
      // refresh() keeps the error for LoadFailed.
    }
  }, [refresh, loadFindings]);

  useEffect(() => {
    void load();
    view
      .getContext()
      .then((context) => setSiteUrl(context.siteUrl ?? null))
      .catch(() => undefined);
  }, [load]);

  const scan = state?.scan ?? null;
  const runningId = scan?.status === 'running' ? scan.id : null;
  useEffect(() => {
    if (!runningId) return;
    return watchScan({
      scanId: runningId,
      subscribe: realtime.subscribeGlobal,
      refetch: async () => {
        const next = await refresh();
        return next.scan?.id === runningId ? next.scan.status : null;
      },
      onProgress: setLive,
      since: startedAt.current,
    });
  }, [runningId, refresh]);

  useEffect(() => {
    if (!scan) return;
    const now: Announced = { scanId: scan.id, status: scan.status, ...currentCounts(scan, live) };
    const said = progressAnnouncement(announced.current, now);
    announced.current = now;
    if (said) setStatus(said);
  }, [scan, live]);

  useEffect(() => {
    if (focusCard.current && scan) {
      focusCard.current = false;
      card.current?.focus();
    }
  }, [scan]);

  const start = async (windowDays: number) => {
    setStarting(true);
    setActionError(null);
    startedAt.current = Date.now();
    try {
      const started = await call<{ seq: number }>('startScan', { windowDays });
      setLive(null);
      setStatus(START.started(started.seq));
      focusCard.current = true;
      await refresh().catch(() => undefined);
    } catch (e) {
      setActionError(messageOf(e));
    } finally {
      setStarting(false);
    }
  };

  const withScan = (payload: Record<string, unknown> = {}) => ({
    scanId: scan?.id ?? '',
    ...payload,
  });

  const reopen = async (issueKeys: string[]): Promise<ReopenResult[]> => {
    const out = await reopenInChunks(issueKeys, (chunk) =>
      call<{ results: ReopenResult[]; state: NightRoundState }>(
        'reopen',
        withScan({ issueKeys: chunk }),
      ),
    );
    if (out.state) setState(out.state);
    if (out.failedChunks > 0) await refresh().catch(() => undefined);
    return out.results;
  };
  const dismiss = async (issueKey: string, reason: string) => {
    setState(await call<NightRoundState>('dismiss', withScan({ issueKey, reason })));
  };
  const exportCsv = () => call<{ filename: string; csv: string }>('exportCsv', withScan());

  if (!state) {
    return (
      <Box padding="space.300">
        {loadError ? (
          <LoadFailed message={loadError} onRetry={load} hint={QUEUE_LOAD_HINT} />
        ) : (
          <Spinner label={PAGE.loading} />
        )}
      </Box>
    );
  }
  // Ruling 5: an unprotected project shows the not-active state and nothing else.
  if (!state.protectedProject) {
    return (
      <Box padding="space.300">
        <div className="nr-page">
          <Notice tone="information">
            <Text>{NOT_ACTIVE}</Text>
          </Notice>
        </div>
      </Box>
    );
  }
  const running = scan?.status === 'running';
  return (
    <Box padding="space.300">
      <div className="nr-page" style={SWEEP_COLOURS}>
        <Stack space="space.300">
          <div role="status" className="nr-sr-only">
            {status}
          </div>
          {/* Jira titles the queue page "Night round" right above the app (checked live in Task 11),
              so the page starts with its intro and leaves the h1 to Jira, as the admin page does. */}
          <Stack space="space.100">
            <Text>{INTRO_WHY}</Text>
            <Text>{INTRO_WHAT}</Text>
            <Text size="small" color="color.text.subtle">
              {DECISION_SUPPORT}
            </Text>
          </Stack>
          {!running && <StartRound state={state} busy={starting} onStart={(d) => void start(d)} />}
          {actionError && (
            <Notice tone="error">
              <Text>{actionError}</Text>
            </Notice>
          )}
          {loadError && (
            <Notice tone="warning">
              <Text>{PAGE.answerFailed}</Text>
              <Text size="small" color="color.text.subtle">
                {loadError}
              </Text>
            </Notice>
          )}
          {scan && (
            <ScanCard
              scan={scan}
              counts={currentCounts(scan, live)}
              findings={state.findingsLoaded ? state.findings : null}
              cardRef={card}
            />
          )}
          <Stack space="space.200">
            <Tabs tab={tab} onSelect={setTab} />
            <div
              role="tabpanel"
              className="nr-panel"
              id="nr-panel-findings"
              aria-labelledby="nr-tab-findings"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the ARIA tabs pattern puts the panel in the tab order.
              tabIndex={0}
              hidden={tab !== 'findings'}
            >
              {scan && !state.findingsLoaded ? (
                findingsError ? (
                  <LoadFailed message={findingsError} onRetry={() => loadFindings(scan.id)} />
                ) : (
                  <Spinner label={PAGE.loadingFindings} />
                )
              ) : scan ? (
                <Findings
                  key={scan.id}
                  state={state}
                  scan={scan}
                  siteUrl={siteUrl}
                  onReopen={reopen}
                  onDismiss={dismiss}
                  onExport={exportCsv}
                />
              ) : (
                <Text color="color.text.subtle">{NO_SCAN}</Text>
              )}
            </div>
            <div
              role="tabpanel"
              className="nr-panel"
              id="nr-panel-lots"
              aria-labelledby="nr-tab-lots"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the ARIA tabs pattern puts the panel in the tab order.
              tabIndex={0}
              hidden={tab !== 'lots'}
            >
              <Lots
                active={tab === 'lots'}
                threshold={state.lotThreshold}
                days={state.lotWindowDays}
                hasRound={scan !== null}
              />
            </div>
          </Stack>
        </Stack>
      </div>
    </Box>
  );
}
