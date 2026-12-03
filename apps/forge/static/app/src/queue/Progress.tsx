import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { type CSSProperties, Fragment, type Ref, useEffect, useMemo, useRef } from 'react';
import type { FindingView, ScanView } from '../../../../src/api-types';
import type { ScanStatus } from '../../../../src/ports';
import { type Appearance, cssVar } from '../shared/labels';
import { Notice } from '../shared/Notice';
import {
  type Counts,
  doneDetail,
  failedNotice,
  LEGEND,
  PAGE,
  partialNotice,
  progressLine,
  SCAN,
  scanMeta,
  summaryFigures,
  summarySentence,
  sweepLabel,
} from './queue-labels';
import { freshMarks, type MarkState, markStates, SWEEP_TOKENS, staggerMs } from './sweep';

const STATUS_APPEARANCE: Record<ScanStatus, Appearance> = {
  running: 'inprogress',
  done: 'success',
  partial: 'moved',
  failed: 'removed',
};

/**
 * The marks' colours, from SWEEP_TOKENS (the contrast test reads the same constant), set once on
 * the page so the strip, its legend and the group headings draw the same marks.
 */
export const SWEEP_COLOURS = {
  '--nr-complaint': cssVar(SWEEP_TOKENS.complaint),
  '--nr-held': cssVar(SWEEP_TOKENS.held),
  '--nr-pending': cssVar(SWEEP_TOKENS.pending),
  '--nr-quiet': cssVar(SWEEP_TOKENS.quiet),
} as CSSProperties;

/** One mark as the strip and the legend draw it. */
export function Mark({ state, delay }: { state: MarkState; delay?: number | undefined }) {
  const fresh = delay !== undefined;
  return (
    <span
      aria-hidden="true"
      className={`nr-mark nr-mark-${state}${fresh ? ' nr-fresh' : ''}`}
      style={fresh && delay > 0 ? { animationDelay: `${delay}ms` } : undefined}
    />
  );
}

/**
 * The sweep (ruling 3): one mark per request, in scan order. Only the marks that changed since the
 * last drawing move, in a short wave in scan order; a finished round loads still.
 */
function Sweep({ states, label }: { states: MarkState[]; label: string }) {
  const signature = states.join(',');
  const drawn = useRef<MarkState[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature stands for the states.
  const delays = useMemo(() => {
    const changed = freshMarks(drawn.current, states);
    return new Map(changed.map((index, order) => [index, staggerMs(order, changed.length)]));
  }, [signature]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature stands for the states.
  useEffect(() => {
    drawn.current = states;
  }, [signature]);
  return (
    <div className="nr-sweep" role="img" aria-label={label}>
      {states.map((state, index) => (
        // The marks never reorder: a mark is its position in the scan.
        // biome-ignore lint/suspicious/noArrayIndexKey: the index is the scan position.
        <Mark key={index} state={state} delay={delays.get(index)} />
      ))}
    </div>
  );
}

function Legend({ running }: { running: boolean }) {
  const items: MarkState[] = running
    ? ['complaint', 'held', 'quiet', 'pending']
    : ['complaint', 'held', 'quiet'];
  return (
    <ul className="nr-legend" aria-hidden="true">
      {items.map((state) => (
        <li key={state}>
          <Mark state={state} />
          {LEGEND[state]}
        </li>
      ))}
    </ul>
  );
}

/** "412 closed requests reviewed → 7 possible missed complaints · 4 harm mentions held". */
function Figures({ counts }: { counts: Counts }) {
  return (
    <>
      <p className="nr-sr-only">{summarySentence(counts)}</p>
      <div className="nr-figures" aria-hidden="true">
        {summaryFigures(counts).map((figure, index) => (
          <Fragment key={figure.key}>
            {index === 1 && <span className="nr-figure-arrow">→</span>}
            <p className="nr-figure">
              <span className="nr-figure-value">{figure.value}</span>
              <span className="nr-figure-label">{figure.label}</span>
            </p>
          </Fragment>
        ))}
      </div>
    </>
  );
}

/** The round card: its number and state, the figures or the live line, and the sweep. */
export function ScanCard({
  scan,
  counts,
  findings,
  cardRef,
}: {
  scan: ScanView;
  counts: Counts;
  findings: FindingView[] | null;
  cardRef: Ref<HTMLElement>;
}) {
  const running = scan.status === 'running';
  // No sweep until the findings arrive, so no mark is drawn in the wrong state (R17).
  const states = findings
    ? markStates(counts.total, counts.reviewed + counts.skipped, findings)
    : [];
  const notice =
    scan.status === 'partial'
      ? { tone: 'warning' as const, ...partialNotice(scan) }
      : scan.status === 'failed'
        ? { tone: 'error' as const, ...failedNotice(scan) }
        : null;
  return (
    <section
      className="nr-card nr-focus"
      aria-labelledby="nr-scan-title"
      tabIndex={-1}
      ref={cardRef}
    >
      <Box padding="space.200" backgroundColor="elevation.surface.sunken">
        <Stack space="space.200">
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Heading size="small" as="h2" id="nr-scan-title">
                {SCAN.heading(scan.seq)}
              </Heading>
              <Lozenge appearance={STATUS_APPEARANCE[scan.status]}>
                {SCAN.status[scan.status]}
              </Lozenge>
            </Inline>
            <Text size="small" color="color.text.subtle">
              {scanMeta(scan)}
            </Text>
          </Stack>
          {notice && (
            <Notice tone={notice.tone} title={notice.title} headingLevel="h3">
              <Text>{notice.body}</Text>
              <Text size="small" color="color.text.subtle">
                {notice.reason}
              </Text>
            </Notice>
          )}
          {scan.status === 'done' ? (
            <Stack space="space.050">
              <Figures counts={counts} />
              <Text size="small" color="color.text.subtle">
                {doneDetail(scan)}
              </Text>
            </Stack>
          ) : (
            scan.status !== 'failed' && (
              <Inline space="space.100" alignBlock="center" shouldWrap>
                {running && counts.total === null && <Spinner size="small" label={PAGE.loading} />}
                <div className="nr-tabular">
                  <Text>{progressLine(counts)}</Text>
                </div>
              </Inline>
            )
          )}
          {states.length > 0 && (
            <Stack space="space.100">
              <Sweep states={states} label={sweepLabel(counts)} />
              <Legend running={running} />
            </Stack>
          )}
        </Stack>
      </Box>
    </section>
  );
}
