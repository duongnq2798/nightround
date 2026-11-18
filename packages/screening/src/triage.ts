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

export interface TriageOptions {
  llm?: LlmClient | null;
  maxLlmChars?: number;
}

export async function triage(
  segments: TextSegment[],
  options: TriageOptions = {},
): Promise<TriageResult> {
  const normalized = normalizeSegments(segments);
  const rules = screenRules(normalized);
  const llm = options.llm ?? null;
  if (!llm) return mergeVerdicts(rules, null, normalized, null, 'no-llm');
  if (rules.verdict === 'unlikely' && !rules.harmSignal) {
    return mergeVerdicts(rules, null, normalized, null, 'not-needed');
  }

  const request = {
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(truncateForLlm(normalized, options.maxLlmChars ?? 6000)),
    maxOutputTokens: 600,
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
  return mergeVerdicts(rules, parsed, normalized, llm.model, reason);
}
