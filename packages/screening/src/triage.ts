import {
  buildUserPrompt,
  type LlmAssessment,
  type LlmClient,
  parseLlmAssessment,
  SYSTEM_PROMPT,
} from './llm.js';
import { type FallbackReason, mergeVerdicts, type TriageResult } from './merge.js';
import { normalizeSegments, truncateForLlm } from './normalize.js';
import { screenRules } from './rules.js';
import type { TextSegment } from './types.js';

/**
 * When triage asks the LLM. 'when-flagged' (default): only when the rules flag the ticket or see harm,
 * for bulk scans. 'always': every ticket, for live triage of an open ticket, where a miss is costliest.
 */
export type LlmPolicy = 'when-flagged' | 'always';

export interface TriageOptions {
  llm?: LlmClient | null;
  maxLlmChars?: number;
  llmPolicy?: LlmPolicy;
}

const DEFAULT_MAX_LLM_CHARS = 6000;

/**
 * Output budget per LLM call. Haiku 5.5 counts reasoning tokens as output: a budget of 600 cut off
 * 42 of 93 replies before the JSON ended, 1,500 cut off none (Plan 2, S7).
 */
export const LLM_MAX_OUTPUT_TOKENS = 1500;

export async function triage(
  segments: TextSegment[],
  options: TriageOptions = {},
): Promise<TriageResult> {
  const normalized = normalizeSegments(segments);
  const rules = screenRules(normalized);
  const llm = options.llm ?? null;
  if (!llm) return mergeVerdicts(rules, null, normalized, null, 'no-llm');
  if (options.llmPolicy !== 'always' && rules.verdict === 'unlikely' && !rules.harmSignal) {
    return mergeVerdicts(rules, null, normalized, null, 'not-needed');
  }

  const requested = options.maxLlmChars;
  const maxChars =
    requested !== undefined && Number.isFinite(requested) && requested > 0
      ? requested
      : DEFAULT_MAX_LLM_CHARS;
  const sent = truncateForLlm(normalized, maxChars);
  const request = {
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(sent),
    maxOutputTokens: LLM_MAX_OUTPUT_TOKENS,
  };
  let parsed: LlmAssessment | null = null;
  let reason: FallbackReason = 'llm-unparseable';
  for (let attempt = 0; attempt < 2 && parsed === null; attempt++) {
    try {
      parsed = parseLlmAssessment(await llm.complete(request));
    } catch {
      reason = 'llm-error';
      break;
    }
  }
  return mergeVerdicts(rules, parsed, normalized, llm.model, reason, sent);
}
