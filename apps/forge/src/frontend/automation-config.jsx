import { view } from '@forge/bridge';
import ForgeReconciler, {
  ErrorMessage,
  Form,
  Label,
  Stack,
  Text,
  Textfield,
  useForm,
  useProductContext,
} from '@forge/react';
import React, { useEffect } from 'react';

// R11: the config form of the "Check complaint determination" Automation step. Automation keeps
// what view.submit sends. F13-4: Automation's Next button submits the UI Kit Form, so the field
// sits in a Form whose onSubmit saves through view.submit (Forge's Automation action docs); with
// no Form, Next did nothing. The field stays uncontrolled (register gives it a defaultValue): a
// controlled one loses keystrokes on the round trip through the bridge (S11). The step's saved
// inputs arrive in context.extension.data.inputs.
function KeyForm({ saved }) {
  const { handleSubmit, register, getFieldId, formState } = useForm({
    defaultValues: { issueKey: saved },
  });
  const { onChange: onKeyChange, ...keyProps } = register('issueKey', {
    required: { value: true, message: 'Enter a request key, or keep {{issue.key}}.' },
  });
  // onChange fires only on a keystroke, so the starting value is saved once on mount: keeping the
  // default then needs no typing. Resending a saved value is harmless.
  useEffect(() => {
    view.submit({ issueKey: saved });
  }, [saved]);
  return (
    <Form onSubmit={handleSubmit((data) => view.submit(data))}>
      <Stack space="space.100">
        <Label labelFor={getFieldId('issueKey')}>Request key</Label>
        <Textfield
          {...keyProps}
          onChange={(event) => {
            onKeyChange(event);
            // M6: a cleared field keeps the last saved key; the Form's required rule shows the message.
            const value = event.target.value.trim();
            if (value) view.submit({ issueKey: value });
          }}
        />
        {formState.errors.issueKey?.message ? (
          <ErrorMessage>{formState.errors.issueKey.message}</ErrorMessage>
        ) : null}
        <Text>Leave {'{{issue.key}}'} to check the request the rule runs on.</Text>
        <Text>
          Later steps read {'{{fetchedNightroundComplaint.outcome}}'}: COMPLAINT, NOT_COMPLAINT or
          NONE.
        </Text>
      </Stack>
    </Form>
  );
}

function Config() {
  const context = useProductContext();
  const saved = context?.extension?.data?.inputs?.issueKey ?? '{{issue.key}}';
  if (!context) return <Text>Loading</Text>;
  return <KeyForm saved={saved} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <Config />
  </React.StrictMode>,
);
