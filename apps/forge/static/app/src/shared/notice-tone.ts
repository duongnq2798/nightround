// Tones for the panel's and admin page's notices and the ADS tokens they use. No DOM, so Vitest
// checks this file.

export type NoticeTone = 'information' | 'success' | 'warning' | 'error';

const BACKGROUND = {
  information: 'color.background.information',
  success: 'color.background.success',
  warning: 'color.background.warning',
  error: 'color.background.danger',
} as const satisfies Record<NoticeTone, string>;

export const noticeBackground = (tone: NoticeTone) => BACKGROUND[tone];

/**
 * An error appears after something fails, so screen readers hear it at once; a success follows an
 * action, so they hear it politely; standing notices stay quiet.
 */
export const noticeRole = (tone: NoticeTone): 'alert' | 'status' | undefined =>
  tone === 'error' ? 'alert' : tone === 'success' ? 'status' : undefined;
