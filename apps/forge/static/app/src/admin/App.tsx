import Heading from '@atlaskit/heading';
import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { useEffect, useState } from 'react';
import type { AdminState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { DECISION_SUPPORT } from '../shared/labels';
import { Notice } from '../shared/Notice';
import { llmLine } from './admin-labels';
import { GateCard } from './Gate';
import { MeasurementCard } from './Measurement';
import { SettingsCard } from './Settings';
import { UsageMeter } from './UsageMeter';

export function App() {
  const [admin, setAdmin] = useState<AdminState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call<AdminState>('getAdmin').then(setAdmin, (e: unknown) => setError(messageOf(e)));
  }, []);

  if (!admin) {
    return error ? (
      <Notice tone="error">
        <Text>{error}</Text>
      </Notice>
    ) : (
      <Spinner label="Loading" />
    );
  }
  return (
    <Box padding="space.300">
      <Stack space="space.400">
        <Stack space="space.100">
          <Heading size="large" as="h1">
            Nightround setup
          </Heading>
          <Text>
            Nightround screens Jira Service Management requests for possible complaints. Where its
            gate is attached, Resolve is blocked until a determination is recorded; elsewhere the
            safety net reopens a request resolved without one.
          </Text>
          <Text size="small">{DECISION_SUPPORT}</Text>
          <Text size="small" color="color.text.subtle">
            {llmLine(admin.llm)}
          </Text>
          <UsageMeter used={admin.llm.usedToday} cap={admin.llm.cap} />
        </Stack>
        <SettingsCard admin={admin} onSaved={setAdmin} />
        {admin.settings.protectedProjects.map((key) => (
          <GateCard key={key} projectKey={key} record={admin.gates[key] ?? null} />
        ))}
        {admin.development && <MeasurementCard />}
      </Stack>
    </Box>
  );
}
