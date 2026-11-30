import { view } from '@forge/bridge';
import ForgeReconciler, { Stack, Text, Textfield, useProductContext } from '@forge/react';
import React from 'react';

// Spike S11: the config form of the Automation step. Automation stores what view.submit sends.
// The field is uncontrolled: a controlled one loses keystrokes on the round trip through the bridge.
function Config() {
  const context = useProductContext();
  if (!context) return <Text>Loading...</Text>;

  const saved = context.extension?.data?.inputs?.issueKey ?? '';
  return (
    <Stack space="space.100">
      <Text>Issue key, usually {'{{issue.key}}'}</Text>
      <Textfield
        name="issueKey"
        defaultValue={saved}
        onChange={(event) => view.submit({ issueKey: event.target.value })}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Config />
  </React.StrictMode>,
);
