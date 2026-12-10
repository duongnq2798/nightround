import Heading from '@atlaskit/heading';
import { Box, Stack } from '@atlaskit/primitives/compiled';
import type { ReactNode, Ref } from 'react';
import { type NoticeTone, noticeBackground, noticeRole } from './notice-tone';

/**
 * The ADS section message look (radius.large, space.200, a background per tone, a small heading)
 * without @atlaskit/section-message: its dismiss button alone brought tooltip, popper, top-layer
 * and the theme provider into the panel, well past the bundle budget. Nightround's notices are
 * never dismissed, and each says its tone in words, so nothing rests on colour.
 */
export function Notice({
  tone,
  title,
  headingLevel = 'h2',
  headingRef,
  children,
}: {
  tone: NoticeTone;
  title?: string;
  /** h2 beside the panel's sections, h3 inside one, h4 inside a wizard step. */
  headingLevel?: 'h2' | 'h3' | 'h4';
  /** A heading that takes focus when the notice opens (fix round 2, N3). */
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <div className="nr-notice">
      <Box
        as="section"
        backgroundColor={noticeBackground(tone)}
        padding="space.200"
        role={noticeRole(tone)}
      >
        <Stack space="space.100">
          {title && (
            <Heading size="small" as={headingLevel} ref={headingRef}>
              {title}
            </Heading>
          )}
          {children}
        </Stack>
      </Box>
    </div>
  );
}
