export {
  computeMetrics,
  countFallbacks,
  type EvalCase,
  EvalCaseSchema,
  type EvalMetrics,
  type EvalRow,
  runEval,
} from './eval.js';
export { evidenceFromMatches, sentenceBounds, verifyEvidence } from './evidence.js';
export { LEXICON } from './lexicon.js';
export {
  buildUserPrompt,
  type LlmAssessment,
  type LlmClient,
  type LlmRequest,
  parseLlmAssessment,
  repairJsonTail,
  SYSTEM_PROMPT,
} from './llm.js';
export { findMatches, isNegated } from './match.js';
export { type FallbackReason, mergeVerdicts, type TriageResult } from './merge.js';
export { normalizeSegments, normalizeText, truncateForLlm } from './normalize.js';
export { HOW_TO_RE, type RuleResult, screenRules } from './rules.js';
export { LLM_MAX_OUTPUT_TOKENS, type LlmPolicy, type TriageOptions, triage } from './triage.js';
export type { LexiconEntry, Match, MatchKind, TextSegment } from './types.js';
export { RULES_VERSION } from './version.js';
