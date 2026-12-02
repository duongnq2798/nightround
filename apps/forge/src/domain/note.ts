import { safetyNetComment } from './safety-net';

/** The note a bulk reopen leaves on a request, as the person who reopened it (spec §3.2). */
export function reopenNote(seq: number): string {
  return `Reopened by Night round #${seq}: possible unevaluated complaint.`;
}

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every text the safety net can write, whether it moved the request or not. */
const SAFETY_NET_TEXTS = [true, false].flatMap((reopened) =>
  (['ok', 'mismatch'] as const).map((state) => safetyNetComment({ reopened, state })),
);

/**
 * Whole-text match of every note Nightround writes: the reopen note and each safety-net comment.
 * Review Focus 4: a comment carrying the `nightround-note` property by a person's hand counts as a
 * note only when its whole text is one of these; any other text is read like any comment.
 */
export const NOTE_TEXT_RE = new RegExp(
  `^(?:${[literal(reopenNote(0)).replace('0', '\\d+'), ...SAFETY_NET_TEXTS.map(literal)].join('|')})$`,
);
