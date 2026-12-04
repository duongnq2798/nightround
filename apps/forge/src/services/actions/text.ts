import {
  evidenceFromMatches,
  normalizeSegments,
  RULES_VERSION,
  screenRules,
} from '@nightround/screening';
import { extractDeviceIdentifiers } from '@nightround/udi';
import type { Deps } from '../../ports';
import { userParse } from '../errors';
import { ACTION_NOTE, MAX_ACTION_ITEMS, TextOnly } from './input';
import type { ScreenTextAnswer, UdiAnswer } from './types';

export const RULES_ONLY_NOTE =
  "Rules only, no LLM. Rules miss complaints told in plain words, so 'unlikely' is not a clearance: a person should read the text.";
export const UDI_NOTE =
  'A UDI with valid false failed a check: read its errors and confirm the label by hand.';

/** R7: the CLI's `screen --json`: the rules only, nothing stored, no LLM. */
export function screenText(payload: unknown): ScreenTextAnswer {
  const { text } = userParse(TextOnly, payload ?? {});
  // Normalized first, as the CLI does, so evidence offsets index the text the rules matched.
  const segments = normalizeSegments([{ source: 'description', text }]);
  const result = screenRules(segments);
  return {
    verdict: result.verdict,
    score: result.score,
    harmSignal: result.harmSignal,
    howTo: result.howTo,
    categories: result.categories,
    evidence: evidenceFromMatches(result.matches, segments),
    mode: 'rules-only',
    rulesVersion: RULES_VERSION,
    note: `${RULES_ONLY_NOTE} ${ACTION_NOTE}`,
  };
}

/** R7: every UDI with its check result, and the lots, as `nightround udi` reads them. */
export function parseUdiText(payload: unknown, deps: Pick<Deps, 'clock'>): UdiAnswer {
  const { text } = userParse(TextOnly, payload ?? {});
  const found = extractDeviceIdentifiers(text, { referenceYear: deps.clock().getUTCFullYear() });
  return {
    udis: found.udis.slice(0, MAX_ACTION_ITEMS).map((udi) => ({
      issuer: udi.issuer,
      raw: udi.raw,
      di: udi.di,
      lot: udi.lot ?? null,
      serial: udi.serial ?? null,
      expiry: udi.expiry ?? null,
      manufactured: udi.manufactured ?? null,
      valid: udi.valid,
      errors: udi.errors,
    })),
    udisMore: Math.max(0, found.udis.length - MAX_ACTION_ITEMS),
    lots: found.lots.slice(0, MAX_ACTION_ITEMS),
    lotsMore: Math.max(0, found.lots.length - MAX_ACTION_ITEMS),
    note: `${UDI_NOTE} ${ACTION_NOTE}`,
  };
}
