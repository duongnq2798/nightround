import type { AsyncEvent } from '@forge/events';
import { kvs } from '@forge/kvs';
import { type TextSegment, triage } from '@nightround/screening';
import { ForgeLlmClient } from './forge-llm';

interface Job {
  runId: string;
  model: string;
  caseId: string;
  label: string;
  harm: boolean;
  maxLlmChars: number | null;
  maxOutputTokens: number | null;
  segments: TextSegment[];
}

export async function llmConsumer(event: AsyncEvent): Promise<void> {
  const job = event.body as unknown as Job;
  const llm = new ForgeLlmClient(job.model, job.maxOutputTokens ?? null);
  const started = Date.now();
  const result = await triage(job.segments, {
    llm,
    llmPolicy: 'always',
    ...(job.maxLlmChars ? { maxLlmChars: job.maxLlmChars } : {}),
  });
  await kvs.set(`s7:${job.runId}:${job.caseId}`, {
    caseId: job.caseId,
    label: job.label,
    harm: job.harm,
    chars: job.segments.reduce((n, s) => n + s.text.length, 0),
    ms: Date.now() - started,
    calls: llm.calls,
    verdict: result.verdict,
    mode: result.mode,
    fallbackReason: result.fallbackReason,
  });
}
