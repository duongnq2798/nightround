import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { HealthState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { LoadFailed } from '../shared/LoadFailed';
import { Notice } from '../shared/Notice';
import {
  durationText,
  fallbackLabel,
  figure,
  HEALTH,
  statusLabel,
  utcMinute,
} from './health-labels';
import { UsageMeter } from './UsageMeter';

/**
 * A titled block of the tab: an h2, then one table or line. A plain block, not a section: each
 * table's scroll box is the region named by this heading, and two regions with one name repeat.
 */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div>
      <Stack space="space.100">
        <Heading size="small" as="h2" id={id}>
          {title}
        </Heading>
        {children}
      </Stack>
    </div>
  );
}

/** A table that can scroll sideways on a narrow screen and is reachable by keyboard when it does. */
function Table({
  labelledBy,
  caption,
  columns,
  numeric,
  children,
}: {
  labelledBy: string;
  caption: string;
  columns: readonly string[];
  /** Columns from this index on hold numbers: right-aligned, in equal-width digits. */
  numeric: readonly number[];
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard.
    <section className="nr-scroll" aria-labelledby={labelledBy} tabIndex={0}>
      <table className="nr-table">
        <caption className="nr-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((name, at) => (
              <th key={name} scope="col" className={numeric.includes(at) ? 'nr-count' : undefined}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

const count = (n: number) => <td className="nr-count">{figure(n)}</td>;

/** The daily personal data run: lines of counts, and a warning when no reviewer is left. */
function PersonalData({ data }: { data: HealthState['personalData'] }) {
  const lines = HEALTH.personalData;
  return (
    <Stack space="space.100">
      {data.reviewersEmptied && (
        <Notice tone="warning" title={lines.noReviewerTitle} headingLevel="h3">
          <Text>{lines.reviewersEmptied}</Text>
        </Notice>
      )}
      <Text>{lines.reported(data.reportedAt)}</Text>
      {data.lastAttempt && (
        <Text>
          <span className="nr-tabular">{lines.attempt(data.lastAttempt)}</span>
        </Text>
      )}
      <Text>
        <span className="nr-tabular">
          {lines.waiting(data.waitingAccounts, data.oldestWaitingDays)}
        </span>
      </Text>
      {data.waitingRequests > 0 && (
        <Text>
          <span className="nr-tabular">{lines.waitingRequests(data.waitingRequests)}</span>
        </Text>
      )}
      {data.unreachableProperties > 0 && (
        <Text>
          <span className="nr-tabular">{lines.unreachable(data.unreachableProperties)}</span>
        </Text>
      )}
    </Stack>
  );
}

function Figures({ health }: { health: HealthState }) {
  const { today } = health;
  return (
    <Stack space="space.400">
      <Section id="nr-health-today" title={HEALTH.headings.today}>
        <Stack space="space.100">
          <Text>
            <span className="nr-tabular">
              {HEALTH.todayLines.llm(today.llmCalls, today.llmCap)}
            </span>
          </Text>
          <UsageMeter used={today.llmCalls} cap={today.llmCap} />
          <Text>
            <span className="nr-tabular">
              {HEALTH.todayLines.rounds(today.rounds, today.roundCap)}
            </span>
          </Text>
        </Stack>
      </Section>
      <Section id="nr-health-days" title={HEALTH.headings.days}>
        <Table
          labelledBy="nr-health-days"
          caption={HEALTH.captions.days}
          columns={HEALTH.columns.days}
          numeric={[1, 2, 3, 4, 5]}
        >
          {health.days.map((d) => (
            <tr key={d.day}>
              <th scope="row" className="nr-mono">
                {d.day}
              </th>
              {count(d.llmCalls)}
              {count(d.inputTokens)}
              {count(d.outputTokens)}
              {count(d.triage)}
              {count(d.rulesOnly)}
            </tr>
          ))}
        </Table>
      </Section>
      <Section id="nr-health-fallbacks" title={HEALTH.headings.fallbacks}>
        {health.fallbacks.length === 0 ? (
          <Text color="color.text.subtle">{HEALTH.empty.fallbacks}</Text>
        ) : (
          <Table
            labelledBy="nr-health-fallbacks"
            caption={HEALTH.captions.fallbacks}
            columns={HEALTH.columns.fallbacks}
            numeric={[1, 2]}
          >
            {health.fallbacks.map((f) => (
              <tr key={f.reason}>
                <th scope="row">{fallbackLabel(f.reason)}</th>
                {count(f.live)}
                {count(f.nightRound)}
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <Section id="nr-health-scans" title={HEALTH.headings.scans}>
        {health.scans.length === 0 ? (
          <Text color="color.text.subtle">{HEALTH.empty.scans}</Text>
        ) : (
          <Table
            labelledBy="nr-health-scans"
            caption={HEALTH.captions.scans}
            columns={HEALTH.columns.scans}
            numeric={[0, 4, 5, 6, 7, 8, 9]}
          >
            {health.scans.map((s) => (
              <tr key={s.seq}>
                <td className="nr-count">{s.seq}</td>
                <td className="nr-mono">{s.projectKey}</td>
                <td>{statusLabel(s.status)}</td>
                <td className="nr-mono">{utcMinute(s.startedAt)}</td>
                <td className="nr-count">{durationText(s.seconds)}</td>
                {count(s.reviewed)}
                {count(s.skipped)}
                {count(s.possible)}
                {count(s.held)}
                {count(s.llmCalls)}
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <Section id="nr-health-personal-data" title={HEALTH.headings.personalData}>
        <PersonalData data={health.personalData} />
      </Section>
      <Section id="nr-health-errors" title={HEALTH.headings.errors}>
        <Text size="small" color="color.text.subtle">
          {HEALTH.errorsNote}
        </Text>
        {health.errors.length === 0 ? (
          <Text color="color.text.subtle">{HEALTH.empty.errors}</Text>
        ) : (
          <Table
            labelledBy="nr-health-errors"
            caption={HEALTH.captions.errors}
            columns={HEALTH.columns.errors}
            numeric={[]}
          >
            {health.errors.map((e, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the list is read-only and two errors can share a time, a place and a kind.
              <tr key={`${e.at}-${e.source}-${at}`}>
                <td className="nr-mono">{`${e.at.slice(0, 10)} ${e.at.slice(11, 19)}`}</td>
                <td className="nr-mono">{e.source}</td>
                <td className="nr-mono">{e.kind}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </Stack>
  );
}

/** The Health tab: mounted when first selected, it reads the figures once and again on Refresh. */
export function Health() {
  const [health, setHealth] = useState<HealthState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setHealth(await call<HealthState>('getHealth'));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!health) {
    return error ? (
      <LoadFailed message={error} onRetry={load} />
    ) : (
      <Spinner label={HEALTH.loading} />
    );
  }
  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Text size="small" color="color.text.subtle">
          {HEALTH.intro}
        </Text>
        <Button isLoading={busy} onClick={() => void load()}>
          {HEALTH.refresh}
        </Button>
      </Inline>
      {error && <LoadFailed message={error} onRetry={load} />}
      <Figures health={health} />
    </Stack>
  );
}
