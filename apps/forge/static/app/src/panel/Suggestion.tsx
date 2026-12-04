import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import TextArea from '@atlaskit/textarea';
import { router, view } from '@forge/bridge';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import type { PanelState, SubmitPayload } from '../../../../src/api-types';
import { FAST_PATH_RATIONALE } from '../../../../src/domain/copy';
import { Field } from '../shared/Field';
import {
  categoryLabel,
  evidenceSource,
  LOT_LINK_HINT,
  lotLine,
  lotsBeyondDevices,
  lotsWithComplaints,
  nightRoundPath,
  rulesOnlyNote,
  udiLine,
  verdictAppearance,
  verdictLabel,
} from '../shared/labels';
import { arrives } from './motion';

type Route = { path: string; href: string };

/**
 * R16: one line per lot with complaints in the last 30 days, under the device line. It opens the
 * Lots tab of this project's Night round page with router.navigate (a modified click opens a new tab); when
 * the Forge context cannot name the route, the line is plain text.
 */
function LotLines({ lots }: { lots: PanelState['lots'] }) {
  const [route, setRoute] = useState<Route | null>(null);
  const counted = lots.length > 0;
  useEffect(() => {
    if (!counted) return;
    let live = true;
    view
      .getContext()
      .then((context) => {
        const path = nightRoundPath(context, 'lots');
        if (live && path) setRoute({ path, href: `${context.siteUrl ?? ''}${path}` });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [counted]);

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!route) return;
    event.preventDefault();
    const modified = event.metaKey || event.ctrlKey || event.shiftKey;
    void (modified ? router.open(route.path) : router.navigate(route.path)).catch(() => undefined);
  };

  return lots.map((lot) => (
    <Text key={lot.lot} size="small">
      {route ? (
        <a className="nr-link" href={route.href} onClick={open}>
          {lotLine(lot)}
          <span className="nr-sr-only">{LOT_LINK_HINT}</span>
        </a>
      ) : (
        lotLine(lot)
      )}
    </Text>
  ));
}

/** Spec §6.1: the triage suggestion is advice; the reviewer decides. */
export function SuggestionCard({
  state,
  busy,
  onRerun,
}: {
  state: PanelState;
  busy: boolean;
  onRerun: () => void;
}) {
  const triage = state.triage;
  const openedWith = useRef(triage?.at);
  const counts = lotsWithComplaints(state.lots);
  const counted = new Set(counts.map((count) => count.lot));
  // A lot with a count line is not listed again on the plain lot line.
  const lots = triage
    ? lotsBeyondDevices(triage.lots, triage.udis).filter((lot) => !counted.has(lot))
    : [];
  return (
    <div className="nr-card">
      <Box padding="space.150" backgroundColor="elevation.surface.sunken">
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Heading size="xsmall" as="h2">
              Triage suggestion
            </Heading>
            <Button
              appearance="subtle"
              spacing="compact"
              isDisabled={busy || state.pending}
              onClick={onRerun}
            >
              {triage ? 'Re-run triage' : 'Run triage'}
            </Button>
          </Inline>
          {state.pending && (
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Spinner size="small" label="Triage running" />
              <Text size="small">Triage is running. The result appears here.</Text>
            </Inline>
          )}
          {!triage && !state.pending && <Text>No triage yet. Run triage to get a suggestion.</Text>}
          {triage && (
            // keyed by the triage time, so a newer result remounts and plays nr-arrive once
            <div
              key={triage.at}
              className={arrives(openedWith.current, triage.at) ? 'nr-arrive' : undefined}
            >
              <Stack space="space.100">
                <Inline space="space.100" shouldWrap>
                  <Lozenge appearance={verdictAppearance(triage.verdict)} isBold>
                    {verdictLabel(triage.verdict)}
                  </Lozenge>
                  {triage.harmSignal && <Lozenge appearance="removed">Harm signal</Lozenge>}
                  {triage.howTo && <Lozenge>Phrased as a question</Lozenge>}
                  <Lozenge appearance="new">
                    {triage.mode === 'rules-only' ? 'Rules only' : 'Rules + LLM'}
                  </Lozenge>
                  {!state.triageCurrent && <Lozenge appearance="moved">Out of date</Lozenge>}
                </Inline>
                {triage.mode === 'rules-only' && (
                  <Text size="small" color="color.text.subtle">
                    {rulesOnlyNote(state.llm)}
                  </Text>
                )}
                {triage.rationale && <Text>{triage.rationale}</Text>}
                {triage.categories.length > 0 && (
                  <Text size="small">
                    Possible categories: {triage.categories.map(categoryLabel).join(', ')}
                  </Text>
                )}
                {triage.evidence.map((e) => (
                  <Stack key={`${e.source}:${e.quote}`} space="space.050">
                    <Text as="em">“{e.quote}”</Text>
                    <Text size="small" color="color.text.subtle">
                      {evidenceSource(e.source)}
                    </Text>
                  </Stack>
                ))}
                {triage.udis.map((u) => (
                  <Text key={`${u.issuer}:${u.di}:${u.lot ?? ''}:${u.serial ?? ''}`} size="small">
                    Device: {udiLine(u)}
                  </Text>
                ))}
                {lots.length > 0 && <Text size="small">Lot: {lots.join(', ')}</Text>}
                <LotLines lots={counts} />
              </Stack>
            </div>
          )}
        </Stack>
      </Box>
    </div>
  );
}

/**
 * Spec §6.1 fast path: one click for a routine request that triage found harmless. The template
 * rationale is prefilled and editable; an emptied box falls back to the template on the server.
 */
export function FastPath({
  state,
  busy,
  onSubmit,
}: {
  state: PanelState;
  busy: boolean;
  onSubmit: (payload: SubmitPayload) => void;
}) {
  const [rationale, setRationale] = useState(FAST_PATH_RATIONALE);
  if (state.determination) return null;
  if (!state.fastPath.eligible) {
    return state.fastPath.reason ? (
      <Text size="small" color="color.text.subtle">
        {state.fastPath.reason}
      </Text>
    ) : null;
  }
  const trimmed = rationale.trim();
  return (
    <Stack space="space.100">
      <Field label="Rationale" htmlFor="nr-fast-rationale">
        <TextArea
          id="nr-fast-rationale"
          value={rationale}
          maxLength={2000}
          minimumRows={2}
          onChange={(e) => setRationale(e.target.value)}
        />
      </Field>
      <Inline shouldWrap>
        <Button
          appearance="primary"
          isDisabled={busy}
          onClick={() => onSubmit({ path: 'fast', ...(trimmed ? { rationale: trimmed } : {}) })}
        >
          Not a complaint: routine request
        </Button>
      </Inline>
    </Stack>
  );
}
