import { chat, list } from '@forge/llm';
import type { LlmClient, LlmRequest } from '@nightround/screening';

export interface LlmCall {
  ms: number;
  inputTokens: number | null;
  outputTokens: number | null;
  finishReason: string | null;
  /** The first and last 300 characters of the reply, to see what fills the output budget. */
  head?: string;
  tail?: string;
  error?: string;
}

/** Spec §5.3: the newest ACTIVE Haiku, else claude-sonnet-4-6. No temperature is sent. */
export async function pickModel() {
  const { models } = await list();
  const haiku = models
    .filter((m) => m.status.toLowerCase() === 'active' && m.model.includes('haiku'))
    .map((m) => m.model)
    .sort()
    .reverse();
  return { model: haiku[0] ?? 'claude-sonnet-4-6', models };
}

export class ForgeLlmClient implements LlmClient {
  readonly calls: LlmCall[] = [];

  /** `maxOutputTokens` overrides the request's budget (spike S7 run2). */
  constructor(
    readonly model: string,
    readonly maxOutputTokens: number | null = null,
  ) {}

  async complete(request: LlmRequest): Promise<string> {
    const started = Date.now();
    try {
      const response = await chat({
        model: this.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        max_completion_tokens: this.maxOutputTokens ?? request.maxOutputTokens,
      });
      const choice = response.choices[0];
      const content = choice?.message.content ?? '';
      const text =
        typeof content === 'string' ? content : content.map((part) => part.text).join('');
      this.calls.push({
        ms: Date.now() - started,
        inputTokens: response.usage?.input_tokens ?? null,
        outputTokens: response.usage?.output_tokens ?? null,
        finishReason: choice?.finish_reason ?? null,
        head: text.slice(0, 300),
        tail: text.slice(-300),
      });
      return text;
    } catch (error) {
      this.calls.push({
        ms: Date.now() - started,
        inputTokens: null,
        outputTokens: null,
        finishReason: null,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
