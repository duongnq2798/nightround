import Button from '@atlaskit/button/default/button';
import { Inline, Text } from '@atlaskit/primitives/compiled';
import { useState } from 'react';
import { LOAD_FAILED } from './labels';
import { Notice } from './Notice';

/**
 * The first call of a page failed. Found live in Task 11: right after a deploy the bridge gave up
 * with an ACK timeout. Say what happened and what to do, keep the raw message apart, and retry
 * in place.
 */
export function LoadFailed({
  message,
  onRetry,
  hint = LOAD_FAILED.hint,
}: {
  message: string;
  onRetry: () => Promise<void>;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      await onRetry();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Notice tone="error" title={LOAD_FAILED.title}>
      <Text>{hint}</Text>
      <Text size="small" color="color.text.subtle">
        {message}
      </Text>
      <Inline shouldWrap>
        <Button isLoading={busy} onClick={() => void retry()}>
          Try again
        </Button>
      </Inline>
    </Notice>
  );
}
