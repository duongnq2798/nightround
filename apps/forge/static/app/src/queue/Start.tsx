import Button from '@atlaskit/button/default/button';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { Radio } from '@atlaskit/radio';
import { useState } from 'react';
import type { NightRoundState } from '../../../../src/api-types';
import { Field } from '../shared/Field';
import { capsLine, START, startWindow, WINDOWS } from './queue-labels';

/**
 * Spec §6.2 initial state: the window (30, 90 or 365 days; the last round's, else the settings),
 * Start night round, and the caps line, which also says why Start is off when no round is left.
 */
export function StartRound({
  state,
  busy,
  onStart,
}: {
  state: NightRoundState;
  busy: boolean;
  onStart: (windowDays: number) => void;
}) {
  const [windowDays, setWindowDays] = useState(() => startWindow(state));
  const roundsLeft = state.maxScansPerDay - state.scansToday > 0;
  return (
    <Stack space="space.150">
      <Field label={START.legend} group>
        <Inline space="space.200" shouldWrap>
          {WINDOWS.map((days) => (
            <Radio
              key={days}
              name="nr-window"
              value={String(days)}
              label={START.windowOption(days)}
              isChecked={windowDays === days}
              onChange={() => setWindowDays(days)}
            />
          ))}
        </Inline>
      </Field>
      <Inline space="space.150" alignBlock="center" shouldWrap>
        <Button
          appearance="primary"
          isLoading={busy}
          isDisabled={!roundsLeft}
          onClick={() => onStart(windowDays)}
        >
          {START.button}
        </Button>
        <Text size="small" color="color.text.subtle">
          {capsLine(state)}
        </Text>
      </Inline>
    </Stack>
  );
}
