import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { useCallback, useEffect, useState } from 'react';
import type { AdminState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { LoadFailed } from '../shared/LoadFailed';
import { DECISION_SUPPORT } from '../shared/labels';
import { llmLine } from './admin-labels';
import { GateCard } from './Gate';
import { MeasurementCard } from './Measurement';
import { SettingsCard } from './Settings';
import { UsageMeter } from './UsageMeter';

export function App() {
  const [admin, setAdmin] = useState<AdminState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAdmin(await call<AdminState>('getAdmin'));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!admin) {
    return error ? (
      <Box padding="space.300">
        <LoadFailed message={error} onRetry={load} />
      </Box>
    ) : (
      <Spinner label="Loading" />
    );
  }
  // No h1 here: Jira's own header above the app already reads "Nightround setup" as the page h1.
  return (
    <Box padding="space.300">
      <div className="nr-page">
        <Stack space="space.400">
          <Stack space="space.100">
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
      </div>
    </Box>
  );
}
