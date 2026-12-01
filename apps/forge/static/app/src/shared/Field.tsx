import { Stack, Text } from '@atlaskit/primitives/compiled';
import { type ReactNode, useId } from 'react';

/** The id of a field's error text; the control names it in aria-describedby. */
export const errorIdFor = (htmlFor: string) => `${htmlFor}-error`;

/**
 * A captioned form field. `htmlFor` ties the caption to one control; `group` makes the caption the
 * legend of a fieldset, so a screen reader names the radio or checkbox group with its question
 * (WCAG 1.3.1, 3.3.2). One of the two is always set (test/ui/a11y-source.test.ts). An `error`
 * shows under the field: a group names it in its own aria-describedby, a single control names
 * `errorIdFor(htmlFor)` in its aria-describedby (WCAG 3.3.1).
 */
export function Field({
  label,
  htmlFor,
  group = false,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  group?: boolean;
  error?: string | undefined;
  children: ReactNode;
}) {
  const groupErrorId = useId();
  const errorId = htmlFor ? errorIdFor(htmlFor) : groupErrorId;
  const text = (
    <Text size="small" weight="bold">
      {label}
    </Text>
  );
  const message = error && (
    <Text size="small" color="color.text.danger" id={errorId}>
      {error}
    </Text>
  );
  if (group) {
    return (
      <fieldset className="nr-group" aria-describedby={error ? errorId : undefined}>
        <legend>{text}</legend>
        <Stack space="space.050">
          {children}
          {message}
        </Stack>
      </fieldset>
    );
  }
  return (
    <Stack space="space.050">
      {htmlFor ? <label htmlFor={htmlFor}>{text}</label> : text}
      {children}
      {message}
    </Stack>
  );
}
