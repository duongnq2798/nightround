import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import Spinner from '@atlaskit/spinner';
import { useCallback, useEffect, useState } from 'react';
import type { AdminState, WizardState } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { LoadFailed } from '../shared/LoadFailed';
import { DECISION_SUPPORT } from '../shared/labels';
import { Tabs } from '../shared/Tabs';
import { llmLine } from './admin-labels';
import { GateCard } from './Gate';
import { Health } from './Health';
import { HEALTH } from './health-labels';
import { MeasurementCard } from './Measurement';
import { SettingsCard } from './Settings';
import { UsageMeter } from './UsageMeter';
import { RemoveDemoData, Wizard } from './Wizard';

type Tab = 'setup' | 'health';
const TABS: readonly Tab[] = ['setup', 'health'];
const TAB_LABELS: Record<Tab, string> = { setup: HEALTH.tabs.setup, health: HEALTH.tabs.health };

export function App() {
  const [tab, setTab] = useState<Tab>('setup');
  // The Health panel loads when it is first selected, and keeps its figures after.
  const [healthSeen, setHealthSeen] = useState(false);
  const [admin, setAdmin] = useState<AdminState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizard, setWizard] = useState<WizardState | null>(null);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setAdmin(await call<AdminState>('getAdmin'));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  const loadWizard = useCallback(async () => {
    try {
      setWizard(await call<WizardState>('wizardState'));
      setWizardError(null);
    } catch (e) {
      setWizardError(messageOf(e));
    }
  }, []);

  /** Both reads, in parallel: a wizard step changes the settings and gates the cards show. */
  const refresh = useCallback(async () => {
    await Promise.all([load(), loadWizard()]);
  }, [load, loadWizard]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!admin) {
    return error ? (
      <Box padding="space.300">
        <LoadFailed message={error} onRetry={refresh} />
      </Box>
    ) : (
      <Spinner label="Loading" />
    );
  }
  // The wizard's step 4 is the demo project's gate card, so the Plan 3 list leaves it out.
  const showsDemoGate = wizard?.demoProject.exists === true;
  const hasDemo =
    wizard !== null &&
    (wizard.demoProject.exists || wizard.demo.loaded > 0 || wizard.devices.registry !== null);
  // No h1 here: Jira's own header above the app already reads "Nightround setup" as the page h1.
  return (
    <Box padding="space.300">
      <div className="nr-page" data-view={tab}>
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
          <Tabs
            tabs={TABS}
            labels={TAB_LABELS}
            label={HEALTH.tabs.label}
            tab={tab}
            onSelect={(next) => {
              setTab(next);
              if (next === 'health') setHealthSeen(true);
            }}
            idPrefix="nr-admin-tab"
          />
          <div
            role="tabpanel"
            className="nr-panel"
            id="nr-admin-panel-setup"
            aria-labelledby="nr-admin-tab-setup"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the ARIA tabs pattern puts the panel in the tab order.
            tabIndex={0}
            hidden={tab !== 'setup'}
          >
            <Stack space="space.400">
              {wizard ? (
                <Wizard
                  state={wizard}
                  gateRecord={admin.gates[wizard.demoProject.key] ?? null}
                  onState={setWizard}
                  onLoading={setLoading}
                  refresh={refresh}
                />
              ) : (
                wizardError && <LoadFailed message={wizardError} onRetry={loadWizard} />
              )}
              {/* Step 1 reads the protected list, so a save here re-reads the wizard too. */}
              <SettingsCard
                admin={admin}
                onSaved={(next) => {
                  setAdmin(next);
                  void loadWizard();
                }}
              />
              {admin.settings.protectedProjects
                .filter((key) => !(showsDemoGate && key === wizard.demoProject.key))
                .map((key) => (
                  <GateCard key={key} projectKey={key} record={admin.gates[key] ?? null} />
                ))}
              {admin.development && <MeasurementCard />}
              {wizard && (
                <RemoveDemoData
                  available={hasDemo}
                  blocked={loading}
                  onRemoved={async (next) => {
                    setWizard(next);
                    await load();
                  }}
                />
              )}
            </Stack>
          </div>
          <div
            role="tabpanel"
            className="nr-panel"
            id="nr-admin-panel-health"
            aria-labelledby="nr-admin-tab-health"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the ARIA tabs pattern puts the panel in the tab order.
            tabIndex={0}
            hidden={tab !== 'health'}
          >
            {healthSeen && <Health />}
          </div>
        </Stack>
      </div>
    </Box>
  );
}
