import { chat, list } from '@forge/llm';
import type { LlmRequest } from '@nightround/screening';
import { chooseModel } from '../domain/model';
import type { CountingLlm, LlmPort } from '../ports';

/** list() is read at most once an hour per function instance. */
const MODEL_TTL_MS = 60 * 60 * 1000;
let cached: { model: string; at: number } | null = null;

async function currentModel(): Promise<string> {
  if (cached && Date.now() - cached.at < MODEL_TTL_MS) return cached.model;
  const { models } = await list();
  const model = chooseModel(models.map((m) => ({ model: m.model, status: m.status })));
  cached = { model, at: Date.now() };
  return model;
}

/** Spec §5.3: no temperature is sent. Counts calls, tokens and time for llm_usage and reports. */
export class ForgeLlmClient implements CountingLlm {
  calls = 0;
  inputTokens = 0;
  outputTokens = 0;
  readonly callMs: number[] = [];

  constructor(readonly model: string) {}

  async complete(request: LlmRequest): Promise<string> {
    const started = Date.now();
    this.calls += 1;
    try {
      const response = await chat({
        model: this.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        max_completion_tokens: request.maxOutputTokens,
      });
      this.inputTokens += response.usage?.input_tokens ?? 0;
      this.outputTokens += response.usage?.output_tokens ?? 0;
      const content = response.choices[0]?.message.content ?? '';
      return typeof content === 'string' ? content : content.map((part) => part.text).join('');
    } finally {
      this.callMs.push(Date.now() - started);
    }
  }
}

export const forgeLlm: LlmPort = {
  flag: () => process.env.NIGHTROUND_LLM_ENABLED,
  create: async () => new ForgeLlmClient(await currentModel()),
  model: () => currentModel().catch(() => null),
};
