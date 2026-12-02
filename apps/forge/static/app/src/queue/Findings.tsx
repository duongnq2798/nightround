import Button from '@atlaskit/button/default/button';
import { Checkbox } from '@atlaskit/checkbox';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import TextArea from '@atlaskit/textarea';
import { router } from '@forge/bridge';
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type {
  FindingView,
  NightRoundState,
  ReopenResult,
  ScanView,
} from '../../../../src/api-types';
import type { FindingStatus } from '../../../../src/ports';
import { messageOf } from '../shared/api';
import { errorIdFor, Field } from '../shared/Field';
import {
  type Appearance,
  categoryLabel,
  evidenceSource,
  verdictAppearance,
  verdictLabel,
} from '../shared/labels';
import { Notice } from '../shared/Notice';
import type { NoticeTone } from '../shared/notice-tone';
import { Mark } from './Progress';
import {
  CARD,
  closedLine,
  DISMISS,
  EXPORT,
  emptyResult,
  GROUPS,
  MAX_REOPEN,
  notVisibleLine,
  REOPEN,
  reopenConfirm,
  reopenResultLine,
  reopenSummary,
  STATUS_TEXT,
  statusLine,
  WAITING,
} from './queue-labels';

const STATUS_APPEARANCE: Record<FindingStatus, Appearance> = {
  open: 'default',
  reopened: 'inprogress',
  dismissed: 'default',
};

export interface FindingsActions {
  onReopen: (keys: string[]) => Promise<ReopenResult[]>;
  onDismiss: (key: string, reason: string) => Promise<void>;
  onExport: () => Promise<{ filename: string; csv: string }>;
}

/** Opens the request in Jira: a plain click in place, a modified click in a new tab. */
function openRequest(event: MouseEvent<HTMLAnchorElement>, issueKey: string) {
  event.preventDefault();
  const target = { target: 'issue', issueKey } as const;
  const go = event.metaKey || event.ctrlKey || event.shiftKey ? router.open : router.navigate;
  void go(target).catch(() => undefined);
}

function FindingCard({
  finding,
  siteUrl,
  picked,
  onPick,
  canDismiss,
  result,
  arrives,
  onDismiss,
}: {
  finding: FindingView;
  siteUrl: string | null;
  picked: boolean;
  onPick: (key: string) => void;
  canDismiss: boolean;
  result: ReopenResult | undefined;
  arrives: boolean;
  onDismiss: FindingsActions['onDismiss'];
}) {
  const key = finding.issueKey;
  const open = finding.status === 'open';
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Bumped on every refused attempt, so the reason field takes focus again after the error is
  // drawn and a screen reader hears the field with its error (WCAG 3.3.1), even when the same
  // error repeats.
  const [, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const dismissRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  // WCAG 2.4.3: the control that had focus goes away, so focus moves to what replaced it.
  const focusNext = useRef<'reason' | 'dismiss' | 'status' | null>(null);
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next === 'reason') reasonRef.current?.focus();
    if (next === 'dismiss') dismissRef.current?.focus();
    if (next === 'status') statusRef.current?.focus();
  });

  const reasonId = `nr-reason-${key}`;
  const refuse = (message: string) => {
    setProblem(message);
    focusNext.current = 'reason';
    setAttempt((n) => n + 1);
  };
  const submit = async () => {
    const text = reason.trim();
    if (!text) {
      refuse(DISMISS.required);
      return;
    }
    setBusy(true);
    try {
      await onDismiss(key, text);
      setDismissing(false);
      focusNext.current = 'status';
    } catch (error) {
      refuse(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      className={`nr-finding${arrives ? ' nr-arrive' : ''}`}
      data-selected={picked ? 'true' : undefined}
    >
      <div>
        {open && (
          <Checkbox isChecked={picked} onChange={() => onPick(key)} aria-label={CARD.select(key)} />
        )}
      </div>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="start" spread="space-between" shouldWrap>
          <Heading size="xsmall" as="h3">
            <a
              className="nr-key"
              href={`${siteUrl ?? ''}/browse/${key}`}
              onClick={(event) => openRequest(event, key)}
            >
              {key}
            </a>{' '}
            {finding.summary || CARD.noSummary}
          </Heading>
          <Lozenge appearance={STATUS_APPEARANCE[finding.status]}>
            {STATUS_TEXT[finding.status]}
          </Lozenge>
        </Inline>
        <Text size="small" color="color.text.subtle">
          {closedLine(finding)}
        </Text>
        {(!finding.held || finding.harmSignal || finding.mode === 'rules-only') && (
          <Inline space="space.100" shouldWrap>
            {/* A held finding's verdict is the harm floor's, not the model's: the group says so. */}
            {!finding.held && (
              <Lozenge appearance={verdictAppearance(finding.verdict)} isBold>
                {verdictLabel(finding.verdict)}
              </Lozenge>
            )}
            {finding.harmSignal && <Lozenge appearance="removed">{CARD.harm}</Lozenge>}
            {finding.mode === 'rules-only' && <Lozenge appearance="new">{CARD.rulesOnly}</Lozenge>}
          </Inline>
        )}
        {finding.quote ? (
          <blockquote className="nr-quote">
            <Stack space="space.050">
              <Text as="em">“{finding.quote}”</Text>
              {finding.quoteSource && (
                <Text size="small" color="color.text.subtle">
                  {evidenceSource(finding.quoteSource)}
                </Text>
              )}
            </Stack>
          </blockquote>
        ) : (
          <Text size="small" color="color.text.subtle">
            {CARD.noQuote}
          </Text>
        )}
        {(finding.categories.length > 0 || finding.lots.length > 0) && (
          <Text size="small">
            {[
              finding.categories.length > 0 &&
                CARD.categories(finding.categories.map(categoryLabel)),
              finding.lots.length > 0 && CARD.lots(finding.lots),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}
        {!open && (
          <div className="nr-focus" tabIndex={-1} ref={statusRef}>
            <Text size="small">{statusLine(finding)}</Text>
          </div>
        )}
        {result && (
          <Text size="small" color={result.ok ? 'color.text' : 'color.text.danger'}>
            {reopenResultLine(result)}
          </Text>
        )}
        {open && canDismiss && !dismissing && (
          <Inline shouldWrap>
            <Button
              ref={dismissRef}
              appearance="subtle"
              spacing="compact"
              aria-label={DISMISS.buttonFor(key)}
              onClick={() => {
                setDismissing(true);
                focusNext.current = 'reason';
              }}
            >
              {DISMISS.button}
            </Button>
          </Inline>
        )}
        {open && dismissing && (
          <Stack space="space.100">
            <Field label={DISMISS.reason} htmlFor={reasonId} error={problem ?? undefined}>
              <TextArea
                id={reasonId}
                ref={reasonRef}
                isInvalid={Boolean(problem)}
                aria-describedby={problem ? errorIdFor(reasonId) : undefined}
                value={reason}
                maxLength={300}
                minimumRows={2}
                onChange={(e) => {
                  setReason(e.target.value);
                  setProblem(null);
                }}
              />
            </Field>
            <Inline space="space.100" shouldWrap>
              <Button appearance="primary" isLoading={busy} onClick={() => void submit()}>
                {DISMISS.confirm}
              </Button>
              <Button
                appearance="subtle"
                onClick={() => {
                  setDismissing(false);
                  setProblem(null);
                  focusNext.current = 'dismiss';
                }}
              >
                {DISMISS.cancel}
              </Button>
            </Inline>
          </Stack>
        )}
      </Stack>
    </li>
  );
}

function Group({
  id,
  mark,
  title,
  body,
  children,
}: {
  id: string;
  mark: 'complaint' | 'held';
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <Stack space="space.150">
        <Stack space="space.050">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Mark state={mark} />
            <Heading size="small" as="h2" id={id}>
              {title}
            </Heading>
          </Inline>
          <Text color="color.text.subtle">{body}</Text>
        </Stack>
        {children}
      </Stack>
    </section>
  );
}

/** The CSV of the round (R10): a Blob and <a download> started by the user's click, with a text fallback. */
function useCsvExport(onExport: FindingsActions['onExport']) {
  const [exported, setExported] = useState<{ filename: string; csv: string; url: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      if (exported) URL.revokeObjectURL(exported.url);
    },
    [exported],
  );
  const run = async () => {
    setBusy(true);
    try {
      const { filename, csv } = await onExport();
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      setExported({ filename, csv, url });
      // Still inside the click's activation window: the download counts as the user's own.
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      return null;
    } catch (error) {
      return messageOf(error);
    } finally {
      setBusy(false);
    }
  };
  return { exported, busy, run };
}

/** Spec §6.2 results: the possible complaints, then the held harm mentions (R19), and their handling. */
export function Findings({
  state,
  scan,
  siteUrl,
  onReopen,
  onDismiss,
  onExport,
}: { state: NightRoundState; scan: ScanView; siteUrl: string | null } & FindingsActions) {
  const findings = state.findings;
  // The services order the findings and mark the held ones (R19); the page only splits on `held`.
  const complaints = findings.filter((finding) => !finding.held);
  const held = findings.filter((finding) => finding.held);
  const open = findings.filter((finding) => finding.status === 'open');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const selected = open.filter((finding) => picked.has(finding.issueKey)).map((f) => f.issueKey);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ReadonlyMap<string, ReopenResult>>(new Map());
  const [summary, setSummary] = useState<{ text: string; tone: NoticeTone } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCsv, setShowCsv] = useState(false);
  const csv = useCsvExport(onExport);

  // The findings on screen when this round first rendered stay still; later ones arrive.
  const firstSeen = useRef<ReadonlySet<string> | null>(null);
  firstSeen.current ??= new Set(findings.map((finding) => finding.issueKey));

  const confirmRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const reopenRef = useRef<HTMLButtonElement>(null);
  // WCAG 2.4.3: focus follows the reopen step: to its question, back to the button on cancel,
  // and to the result once Jira has answered.
  const focusNext = useRef<'confirm' | 'summary' | 'reopen' | null>(null);
  useEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next === 'confirm') confirmRef.current?.focus();
    if (next === 'summary') summaryRef.current?.focus();
    if (next === 'reopen') reopenRef.current?.focus();
  });

  const pick = (key: string) => {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  };
  const allPicked = open.length > 0 && selected.length === open.length;

  const reopen = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await onReopen(selected);
      setResults(new Map([...results, ...out.map((r) => [r.issueKey, r] as const)]));
      setSummary({
        text: reopenSummary(out),
        tone: out.every((r) => r.ok) ? 'success' : 'warning',
      });
      setPicked(new Set());
      setConfirming(false);
      focusNext.current = 'summary';
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setError(null);
    const failed = await csv.run();
    if (failed) setError(failed);
  };

  const confirm = reopenConfirm(selected.length, scan.seq);
  const hint =
    selected.length === 0
      ? REOPEN.none
      : selected.length > MAX_REOPEN
        ? REOPEN.tooMany
        : REOPEN.selected(selected.length);

  const card = (finding: FindingView) => (
    <FindingCard
      key={finding.issueKey}
      finding={finding}
      siteUrl={siteUrl}
      picked={picked.has(finding.issueKey)}
      onPick={pick}
      canDismiss={state.canDismiss}
      result={results.get(finding.issueKey)}
      arrives={!firstSeen.current?.has(finding.issueKey)}
      onDismiss={onDismiss}
    />
  );

  if (findings.length === 0) {
    if (scan.status === 'running') return <Text color="color.text.subtle">{WAITING}</Text>;
    const empty = emptyResult(scan, state.notVisible);
    return (
      <Stack space="space.100">
        <Stack space="space.050">
          <Heading size="small" as="h2">
            {empty.title}
          </Heading>
          <Text>{empty.body}</Text>
        </Stack>
        {state.notVisible > 0 && (
          <Text size="small" color="color.text.subtle">
            {notVisibleLine(state.notVisible)}
          </Text>
        )}
      </Stack>
    );
  }

  return (
    <Stack space="space.300">
      <Stack space="space.150">
        <Inline space="space.200" alignBlock="center" spread="space-between" shouldWrap>
          {open.length > 0 && (
            <Inline space="space.150" alignBlock="center" shouldWrap>
              <Checkbox
                label={REOPEN.selectAll(open.length)}
                isChecked={allPicked}
                isIndeterminate={selected.length > 0 && !allPicked}
                onChange={() =>
                  setPicked(allPicked ? new Set() : new Set(open.map((f) => f.issueKey)))
                }
              />
              <Button
                ref={reopenRef}
                appearance="primary"
                isDisabled={selected.length === 0 || selected.length > MAX_REOPEN || confirming}
                onClick={() => {
                  setConfirming(true);
                  setSummary(null);
                  setError(null);
                  focusNext.current = 'confirm';
                }}
              >
                {REOPEN.button}
              </Button>
              <Text size="small" color="color.text.subtle">
                {hint}
              </Text>
            </Inline>
          )}
          <Button isLoading={csv.busy} onClick={() => void exportCsv()}>
            {EXPORT.button}
          </Button>
        </Inline>
        {!state.canDismiss && open.length > 0 && (
          <Text size="small" color="color.text.subtle">
            {DISMISS.notReviewer}
          </Text>
        )}
        {confirming && selected.length > 0 && (
          <div className="nr-focus" tabIndex={-1} ref={confirmRef}>
            <Notice tone="information" title={confirm.title} headingLevel="h3">
              <Text>{confirm.body}</Text>
              <Inline space="space.100" shouldWrap>
                <Button appearance="primary" isLoading={busy} onClick={() => void reopen()}>
                  {confirm.confirm}
                </Button>
                <Button
                  appearance="subtle"
                  isDisabled={busy}
                  onClick={() => {
                    setConfirming(false);
                    focusNext.current = 'reopen';
                  }}
                >
                  {REOPEN.cancel}
                </Button>
              </Inline>
            </Notice>
          </div>
        )}
        <div className="nr-focus" tabIndex={-1} ref={summaryRef}>
          {summary && (
            <Notice tone={summary.tone}>
              <Text>{summary.text}</Text>
            </Notice>
          )}
          {error && (
            <Notice tone="error">
              <Text>{error}</Text>
            </Notice>
          )}
        </div>
        {/* WCAG 4.1.3: the region is in the page before the export, so its message is heard. */}
        <div role="status">
          {csv.exported && <Text size="small">{EXPORT.ready(csv.exported.filename)}</Text>}
        </div>
        {csv.exported && (
          <Stack space="space.100">
            <Inline space="space.150" alignBlock="center" shouldWrap>
              <a className="nr-key" href={csv.exported.url} download={csv.exported.filename}>
                {EXPORT.again(csv.exported.filename)}
              </a>
              <Button
                appearance="subtle"
                spacing="compact"
                aria-expanded={showCsv}
                onClick={() => setShowCsv(!showCsv)}
              >
                {showCsv ? EXPORT.hideText : EXPORT.showText}
              </Button>
            </Inline>
            {showCsv && (
              <Field label={EXPORT.textLabel} htmlFor="nr-csv">
                <TextArea id="nr-csv" isReadOnly value={csv.exported.csv} minimumRows={6} />
              </Field>
            )}
          </Stack>
        )}
      </Stack>
      <Group
        id="nr-group-complaints"
        mark="complaint"
        title={`${GROUPS.complaints.title} (${complaints.length})`}
        body={GROUPS.complaints.body}
      >
        {complaints.length > 0 ? (
          <ul className="nr-list">{complaints.map(card)}</ul>
        ) : (
          <Text>{GROUPS.complaints.none}</Text>
        )}
      </Group>
      {held.length > 0 && (
        <Group
          id="nr-group-held"
          mark="held"
          title={`${GROUPS.held.title} (${held.length})`}
          body={GROUPS.held.body}
        >
          <ul className="nr-list">{held.map(card)}</ul>
        </Group>
      )}
      {state.notVisible > 0 && (
        <Text size="small" color="color.text.subtle">
          {notVisibleLine(state.notVisible)}
        </Text>
      )}
    </Stack>
  );
}
