import { Stack, Text } from '@atlaskit/primitives/compiled';
import type { ReactNode } from 'react';

/**
 * A captioned form field. `htmlFor` ties the caption to one control; `group` makes the caption the
 * legend of a fieldset, so a screen reader names the radio or checkbox group with its question
 * (WCAG 1.3.1, 3.3.2). One of the two is always set (test/ui/a11y-source.test.ts).
 */
export function Field({
  label,
  htmlFor,
  group = false,
  children,
}: {
  label: string;
  htmlFor?: string;
  group?: boolean;
  children: ReactNode;
}) {
  const text = (
    <Text size="small" weight="bold">
      {label}
    </Text>
  );
  if (group) {
    return (
      <fieldset className="nr-group">
        <legend>{text}</legend>
        <Stack space="space.050">{children}</Stack>
      </fieldset>
    );
  }
  return (
    <Stack space="space.050">
      {htmlFor ? <label htmlFor={htmlFor}>{text}</label> : text}
      {children}
    </Stack>
  );
}
