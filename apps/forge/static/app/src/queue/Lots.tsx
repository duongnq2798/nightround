import Button from '@atlaskit/button/default/button';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LotSummary } from '../../../../src/domain/lots';
import { call, messageOf } from '../shared/api';
import { Notice } from '../shared/Notice';
import { LOTS } from './queue-labels';

/**
 * The Lots tab (spec §6.2, R11): complaints per lot over the lot window, the open findings that name the
 * lot, and the "Consider CAPA" flag, in the order summarizeLots gives. A table, not a chart: five
 * columns of counts are read row by row (dataviz). It loads the first time the tab opens.
 */
export function Lots({
  active,
  threshold,
  days,
  hasRound,
}: {
  active: boolean;
  threshold: number;
  days: number;
  /** False before the project's first night round: "0 open findings" would read as a clean round. */
  hasRound: boolean;
}) {
  const [lots, setLots] = useState<LotSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setLots(await call<LotSummary[]>('getLots'));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!active || asked.current) return;
    asked.current = true;
    void load();
  }, [active, load]);

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Text>{LOTS.intro(days)}</Text>
        <Text size="small" color="color.text.subtle">
          {LOTS.threshold(threshold, days)}
        </Text>
      </Stack>
      {error ? (
        <Notice tone="error" title={LOTS.failed}>
          <Text>{error}</Text>
          <Inline shouldWrap>
            <Button isLoading={busy} onClick={() => void load()}>
              {LOTS.retry}
            </Button>
          </Inline>
        </Notice>
      ) : lots === null ? (
        <Spinner label={LOTS.loading} />
      ) : lots.length === 0 ? (
        <Text>{LOTS.empty(days)}</Text>
      ) : (
        // A narrow page scrolls the table itself, so the region takes focus for keyboard users.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard.
        <section className="nr-scroll" aria-label={LOTS.caption(days)} tabIndex={0}>
          <table className="nr-table">
            <caption>{LOTS.caption(days)}</caption>
            <thead>
              <tr>
                <th scope="col">{LOTS.columns.lot}</th>
                <th scope="col">{LOTS.columns.product}</th>
                <th scope="col" className="nr-count">
                  {LOTS.columns.complaints(days)}
                </th>
                <th scope="col" className="nr-count">
                  {LOTS.columns.openFindings}
                </th>
                <th scope="col">{LOTS.columns.flag}</th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.lot}>
                  <th scope="row" className="nr-mono">
                    {lot.lot}
                  </th>
                  <td>{lot.productName ?? lot.udiDi ?? LOTS.unknownProduct}</td>
                  <td className="nr-count">{lot.complaints}</td>
                  <td className="nr-count">{hasRound ? lot.openFindings : LOTS.noRound}</td>
                  <td>
                    {lot.considerCapa ? (
                      <Lozenge appearance="moved">{LOTS.flag}</Lozenge>
                    ) : (
                      LOTS.noFlag
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </Stack>
  );
}
