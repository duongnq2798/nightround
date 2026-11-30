import { invoke } from '@forge/bridge';
import ForgeReconciler, { Button, CodeBlock, Stack, Text, TextArea, Textfield } from '@forge/react';
import React, { useState } from 'react';

function App() {
  const [op, setOp] = useState('ping');
  const [args, setArgs] = useState('{}');
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setOutput('Running...');
    try {
      const record = await invoke('run', { op, args });
      setOutput(JSON.stringify(record, null, 2));
    } catch (error) {
      setOutput(`Invoke failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Stack space="space.200">
      <Text>Runs one probe op as you. The result is also stored for the controller to read.</Text>
      <Textfield name="op" value={op} onChange={(event) => setOp(event.target.value)} />
      <TextArea name="args" value={args} onChange={(event) => setArgs(event.target.value)} />
      <Button appearance="primary" isDisabled={running} onClick={run}>
        Run
      </Button>
      <CodeBlock language="json" text={output} />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
