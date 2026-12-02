import { view } from '@forge/bridge';
import ForgeReconciler, { Stack, Text, Textfield, useProductContext } from '@forge/react';
import React, { useEffect } from 'react';

// R11: the config form of the "Check complaint determination" Automation step. Automation keeps
// what view.submit sends. The field is uncontrolled (defaultValue): a controlled one loses
// keystrokes on the round trip through the bridge (S11). The step's saved inputs arrive in
// context.extension.data.inputs (Forge's Automation action docs).
function Config() {
  const context = useProductContext();
  const saved = context?.extension?.data?.inputs?.issueKey ?? '{{issue.key}}';
  // onChange fires only on a keystroke, so the starting value is saved once when the context
  // arrives: keeping the default then needs no typing. Resending a saved value is harmless.
  useEffect(() => {
    if (context) view.submit({ issueKey: saved });
  }, [context, saved]);
  if (!context) return <Text>Loading</Text>;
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
