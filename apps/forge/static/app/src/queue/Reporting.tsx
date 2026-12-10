import Button from '@atlaskit/button/default/button';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { router } from '@forge/bridge';
import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import type { ReportingPage } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { Notice } from '../shared/Notice';
import {
  clockAppearance,
  clockRule,
  clockStatusText,
  localToday,
} from '../shared/reporting-labels';
import { REPORTING_TAB } from './queue-labels';

function openRequest(event: MouseEvent<HTMLAnchorElement>, issueKey: string) {
  event.preventDefault();
  const target = { target: 'issue', issueKey } as const;
  const go = event.metaKey || event.ctrlKey || event.shiftKey ? router.open : router.navigate;
  void go(target).catch(() => undefined);
}

/**
 * The Reporting tab (spec 2026-12-11): every complaint of the project with an open reporting
 * clock, nearest unconditional deadline first. Read only: a reviewer records reportability in the
 * request panel. It loads each time the tab opens, so decisions made meanwhile show, and has a
 * Refresh button (review M4).
 */
export function Reporting({ active, siteUrl }: { active: boolean; siteUrl: string | null }) {
  const [page, setPage] = useState<ReportingPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setPage(await call<ReportingPage>('getReporting', { localToday: localToday() }));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
  }, [active, load]);

  return (
    <Stack space="space.200">
      <Text>{REPORTING_TAB.intro}</Text>
      {page && (
        <Inline space="space.150" alignBlock="center" shouldWrap>
          <Text size="small" color="color.text.subtle">
            {REPORTING_TAB.readOn(page.today)}
          </Text>
          <Button spacing="compact" isLoading={busy} onClick={() => void load()}>
            {REPORTING_TAB.refresh}
          </Button>
        </Inline>
      )}
      {page?.truncated && (
        <Notice tone="information">
          <Text>{REPORTING_TAB.truncated}</Text>
        </Notice>
      )}
      {error ? (
        <Notice tone="error" title={REPORTING_TAB.failed}>
          <Text>{error}</Text>
          <Inline shouldWrap>
            <Button isLoading={busy} onClick={() => void load()}>
              {REPORTING_TAB.retry}
            </Button>
          </Inline>
        </Notice>
      ) : page === null ? (
        <Spinner label={REPORTING_TAB.loading} />
      ) : page.rows.length === 0 ? (
        <Text>{REPORTING_TAB.empty}</Text>
      ) : (
        <Stack space="space.100">
          {/* A narrow page scrolls the table itself, so the region takes focus for keyboard users. */}
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard. */}
          <section className="nr-scroll" aria-label={REPORTING_TAB.caption} tabIndex={0}>
            <table className="nr-table">
              <caption>{REPORTING_TAB.caption}</caption>
              <thead>
                <tr>
                  <th scope="col">{REPORTING_TAB.columns.request}</th>
                  <th scope="col">{REPORTING_TAB.columns.summary}</th>
                  <th scope="col">{REPORTING_TAB.columns.clock}</th>
                  <th scope="col">{REPORTING_TAB.columns.due}</th>
                  <th scope="col">{REPORTING_TAB.columns.status}</th>
                  <th scope="col" className="nr-count">
                    {REPORTING_TAB.columns.open}
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => (
                  <tr key={row.issueKey}>
                    <th scope="row">
                      <a
                        className="nr-key"
                        href={`${siteUrl ?? ''}/browse/${row.issueKey}`}
                        onClick={(event) => openRequest(event, row.issueKey)}
                      >
                        {row.issueKey}
                      </a>
                    </th>
                    <td>{row.summary || REPORTING_TAB.noSummary}</td>
                    <td>{clockRule(row.nearest)}</td>
                    <td className="nr-tabular">{row.nearest.due}</td>
                    <td>
                      <Lozenge appearance={clockAppearance(row.nearest)}>
                        {clockStatusText(row.nearest)}
                      </Lozenge>
                    </td>
                    <td className="nr-count">{row.openClocks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {page.more > 0 && (
            <Text size="small" color="color.text.subtle">
              {REPORTING_TAB.more(page.more)}
            </Text>
          )}
        </Stack>
      )}
    </Stack>
  );
}
