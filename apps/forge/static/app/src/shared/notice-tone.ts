// Tones for the panel's notices and the ADS tokens they use. No DOM, so Vitest checks this file.

export type NoticeTone = 'information' | 'warning' | 'error';

const BACKGROUND = {
  information: 'color.background.information',
  warning: 'color.background.warning',
  error: 'color.background.danger',
} as const satisfies Record<NoticeTone, string>;

export const noticeBackground = (tone: NoticeTone) => BACKGROUND[tone];

/** An error appears after something fails, so screen readers hear it; standing notices stay quiet. */
export const noticeRole = (tone: NoticeTone): 'alert' | undefined =>
  tone === 'error' ? 'alert' : undefined;
