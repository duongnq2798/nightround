import { view } from '@forge/bridge';
import ForgeReconciler, { Stack, Text, Textfield, useProductContext } from '@forge/react';
import React from 'react';

// R11: the config form of the "Check complaint determination" Automation step. Automation keeps
// what view.submit sends. The field is uncontrolled (defaultValue): a controlled one loses
// keystrokes on the round trip through the bridge (S11).
function Config() {
  const context = useProductContext();
  if (!context) return <Text>Loading</Text>;
  const saved = context.extension?.data?.inputs?.issueKey ?? '{{issue.key}}';
  return (
    <Stack space="space.100">
      <Text>Request key. Leave {'{{issue.key}}'} to check the request the rule runs on.</Text>
      <Textfield
        name="issueKey"
        defaultValue={saved}
        onChange={(event) => view.submit({ issueKey: event.target.value })}
      />
      <Text>
        Later steps read {'{{fetchedNightroundComplaint.outcome}}'}: COMPLAINT, NOT_COMPLAINT or
        NONE.
      </Text>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Config />
  </React.StrictMode>,
);
