import { Queue } from '@forge/events';
import { kvs, WhereConditions } from '@forge/kvs';
import { type LlmCall, pickModel } from '../forge-llm';
import { field, list } from '../http';
import { type Op, str } from '../op';

const queue = new Queue({ key: 'probe-llm' });

interface Row {
  caseId: string;
  label: string;
  harm: boolean;
  chars: number;
  ms: number;
  calls: LlmCall[];
  verdict: string;
  mode: string;
  fallbackReason: string | null;
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? null;
}

const spread = (values: number[]) => ({
  p50: percentile(values, 50),
  p95: percentile(values, 95),
  max: values.length ? Math.max(...values) : null,
});

export const s7Ops: Record<string, Op> = {
  's7-models': async () => pickModel(),

  's7-start': async (_jira, args) => {
    const runId = str(args, 'runId');
    const maxLlmChars = typeof args.maxLlmChars === 'number' ? args.maxLlmChars : null;
    const maxOutputTokens = typeof args.maxOutputTokens === 'number' ? args.maxOutputTokens : null;
    const { model } = await pickModel();
    const events = list(args.cases).map((c) => ({
      body: {
        runId,
        model,
        maxLlmChars,
        maxOutputTokens,
        caseId: String(field(c, 'id')),
        label: String(field(c, 'label')),
        harm: field(c, 'harm') === true,
        segments: list(field(c, 'segments')),
      },
    }));
    for (let i = 0; i < events.length; i += 50) await queue.push(events.slice(i, i + 50));
    await kvs.set(`s7run:${runId}`, {
      model,
      maxLlmChars,
      maxOutputTokens,
      count: events.length,
      at: new Date().toISOString(),
    });
    return { runId, model, maxLlmChars, maxOutputTokens, pushed: events.length };
  },

  's7-report': async (_jira, args) => {
    const runId = str(args, 'runId');
    const rows: Row[] = [];
    let cursor: string | undefined;
    do {
      let query = kvs
        .query()
        .where('key', WhereConditions.beginsWith(`s7:${runId}:`))
        .limit(100);
      if (cursor) query = query.cursor(cursor);
      const page = await query.getMany<Row>();
      rows.push(...page.results.map((r) => r.value));
      cursor = page.nextCursor;
    } while (cursor);

    const calls = rows.flatMap((r) => r.calls);
    const good = calls.filter((c) => !c.error);
    const flagged = (r: Row) => r.verdict !== 'unlikely';
    const complaints = rows.filter((r) => r.label === 'complaint');
    const negatives = rows.filter((r) => r.label === 'not_complaint');
    const fallbacks: Record<string, number> = {};
    for (const r of rows) {
      const reason = r.fallbackReason ?? 'none (hybrid)';
      fallbacks[reason] = (fallbacks[reason] ?? 0) + 1;
    }
    const inputTokens = good.reduce((n, c) => n + (c.inputTokens ?? 0), 0);
    const outputTokens = good.reduce((n, c) => n + (c.outputTokens ?? 0), 0);
    const finishReasons: Record<string, number> = {};
    for (const c of good) {
      const reason = c.finishReason ?? 'null';
      finishReasons[reason] = (finishReasons[reason] ?? 0) + 1;
    }
    const long = rows.find((r) => r.caseId === 'L01');
    return {
      runId,
      meta: await kvs.get(`s7run:${runId}`),
      received: rows.length,
      ticketMs: spread(rows.map((r) => r.ms)),
      callMs: spread(good.map((c) => c.ms)),
      calls: {
        total: calls.length,
        errors: calls.length - good.length,
        errorSamples: calls
          .filter((c) => c.error)
          .slice(0, 3)
          .map((c) => c.error),
        ticketsWithRetry: rows.filter((r) => r.calls.length > 1).length,
      },
      tokens: {
        input: inputTokens,
        output: outputTokens,
        perTicketInput: rows.length ? Math.round(inputTokens / rows.length) : null,
        perTicketOutput: rows.length ? Math.round(outputTokens / rows.length) : null,
        perCallOutput: spread(good.map((c) => c.outputTokens ?? 0)),
      },
      finishReasons,
      // What fills the budget: two cut-off replies and one complete reply.
      samples: [
        ...good.filter((c) => c.finishReason === 'max_tokens').slice(0, 2),
        ...good.filter((c) => c.finishReason !== 'max_tokens').slice(0, 1),
      ].map((c) => ({ finishReason: c.finishReason, outputTokens: c.outputTokens, head: c.head })),
      unparseable: rows
        .filter((r) => r.fallbackReason === 'llm-unparseable')
        .map((r) => ({
          caseId: r.caseId,
          calls: r.calls.map((c) => ({
            finishReason: c.finishReason,
            outputTokens: c.outputTokens,
            head: c.head,
            tail: c.tail,
          })),
        })),
      l01: long
        ? {
            verdict: long.verdict,
            fallbackReason: long.fallbackReason,
            ms: long.ms,
            chars: long.chars,
          }
        : null,
      fallbacks,
      withLlm: {
        recall: `${complaints.filter(flagged).length}/${complaints.length}`,
        falseAlarm: `${negatives.filter(flagged).length}/${negatives.length}`,
      },
      slowest: [...rows]
        .sort((x, y) => y.ms - x.ms)
        .slice(0, 3)
        .map((r) => ({ caseId: r.caseId, chars: r.chars, ms: r.ms, calls: r.calls.length })),
    };
  },
};
