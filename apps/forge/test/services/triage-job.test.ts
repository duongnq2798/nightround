import { TriagePropertySchema } from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { describe, expect, it } from 'vitest';
import { contentHash, issueSegments } from '../../src/domain/content';
import type { TriageJob } from '../../src/domain/jobs';
import { parseSetup } from '../../src/domain/settings';
import { MAX_LLM_RETRIES, runTriageJob } from '../../src/services/triage-job';
import { snapshot, triageResult } from '../factories';
import { fakeDeps, reply } from '../fakes';

const job = (reason: TriageJob['reason'] = 'created'): TriageJob => ({
  issueKey: 'NRT-1',
  reason,
  requestedAt: Date.parse('2026-11-30T02:59:00.000Z'),
  requestedBy: null,
});

function setup() {
  const f = fakeDeps();
  f.issues.add(snapshot());
  return f;
}

describe('runTriageJob', () => {
  it('calls the LLM once, writes a current hybrid triage and counts the call', async () => {
    const f = setup();
    await f.pending.set('NRT-1', job().requestedAt);
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome).toMatchObject({ status: 'written', mode: 'hybrid', llmCalls: 1, retry: false });
    const written = f.issues.triageWrites[0]?.value;
    expect(TriagePropertySchema.parse(written)).toBeTruthy();
    expect(written?.contentHash).toBe(contentHash(issueSegments(snapshot())));
    expect(f.llm.created[0]?.requests[0]?.maxOutputTokens).toBe(1500);
    expect(await f.usage.callsOn('2026-11-30')).toBe(1);
    expect(f.triageCache.rows.size).toBe(1);
    expect(await f.pending.get('NRT-1')).toBeNull();
    expect(f.issues.reads[0]?.as).toBe('app');
    expect(await f.health.countsSince('2026-11-30')).toEqual([
      { day: '2026-11-30', metric: 'triage.live', n: 1 },
      { day: '2026-11-30', metric: 'triage.live.mode.hybrid', n: 1 },
    ]);
  });

  it('triages another protected project during a demo load, and skips the demo project', async () => {
    const f = setup();
    f.settings.value.protectedProjects = ['NRT', 'CORV'];
    f.settings.setupValue = parseSetup({
      seedingInProgress: true,
      seedingUntil: new Date(f.time.now.getTime() + 60_000).toISOString(),
      demo: { projectKey: 'CORV', loaded: 20, total: 400, finishedAt: null },
    });
    expect((await runTriageJob(job(), f.deps)).status).toBe('written');
    f.issues.add(snapshot({ key: 'CORV-1', projectKey: 'CORV' }));
    expect(await runTriageJob({ ...job(), issueKey: 'CORV-1' }, f.deps)).toEqual({
      status: 'skipped',
      reason: 'seeding',
    });
  });

  it('skips projects that are not protected, historical seeds and seeding runs', async () => {
    const f = setup();
    f.settings.value.protectedProjects = [];
    expect(await runTriageJob(job(), f.deps)).toEqual({
      status: 'skipped',
      reason: 'not-protected',
    });
    f.settings.value.protectedProjects = ['NRT'];
    f.issues.add(
      snapshot({
        properties: {
          triage: null,
          determination: null,
          seed: { schemaVersion: 1, id: 's', historical: true },
        },
      }),
    );
    await f.marks.markSeed('NRT-1');
    expect(await runTriageJob(job(), f.deps)).toEqual({
      status: 'skipped',
      reason: 'historical-seed',
    });
    f.issues.add(snapshot());
    f.settings.setupValue = parseSetup({ seedingInProgress: true });
    expect(await runTriageJob(job(), f.deps)).toEqual({ status: 'skipped', reason: 'seeding' });
    expect((await runTriageJob(job('rerun'), f.deps)).status).toBe('written');
    expect(await runTriageJob({ ...job(), issueKey: 'NRT-404' }, f.deps)).toEqual({
      status: 'skipped',
      reason: 'not-found',
    });
  });

  // Final review C1: a seed property anyone can write must not switch triage off.
  it('counts nothing for a skipped request', async () => {
    const f = setup();
    f.settings.value.protectedProjects = [];
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome.status).toBe('skipped');
    expect(await f.health.countsSince('2026-11-30')).toEqual([]);
  });

  it('triages a request whose seed property Nightround never marked', async () => {
    const f = fakeDeps();
    f.issues.add(
      snapshot({
        properties: {
          triage: null,
          determination: null,
          seed: { schemaVersion: 1, id: 's', historical: true },
        },
      }),
    );
    expect(await runTriageJob(job(), f.deps)).toMatchObject({ status: 'written' });
  });

  // Final review I2: the panel and the job trust a triage property only by this mark.
  it('stores the hash of the triage property it writes', async () => {
    const f = setup();
    await runTriageJob(job(), f.deps);
    const written = f.issues.triageWrites[0]?.value;
    expect(await f.marks.triageHash('NRT-1')).toBe(hashRecord(written));
  });

  it('re-triages a current-looking triage property that Nightround did not write', async () => {
    const f = setup();
    await runTriageJob(job(), f.deps);
    const issue = f.issues.issues.get('NRT-1');
    if (!issue) throw new Error('missing issue');
    const written = issue.properties.triage as object;
    issue.properties.triage = { ...written, verdict: 'unlikely', rationale: 'Forged.' };
    const outcome = await runTriageJob(job('updated'), f.deps);
    expect(outcome).toMatchObject({ status: 'written', cached: true });
    const restored = f.issues.issues.get('NRT-1')?.properties.triage;
    expect(restored).toEqual(f.issues.triageWrites[0]?.value);
    expect(await f.marks.triageHash('NRT-1')).toBe(hashRecord(restored));
  });

  // Final review I3: a failure to create the client (the model list) must still leave a triage.
  it('writes a rules-only triage and asks for a retry when the LLM client cannot be created', async () => {
    const f = setup();
    f.llm.failCreate = true;
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome).toMatchObject({
      status: 'written',
      mode: 'rules-only',
      fallbackReason: 'llm-error',
      llmCalls: 0,
      retry: true,
    });
    expect(f.issues.triageWrites).toHaveLength(1);
    expect(await f.usage.callsOn('2026-11-30')).toBe(0);
    expect(f.log.lines.some((l) => l.level === 'warn' && l.message === 'llm client failed')).toBe(
      true,
    );
  });

  it('does nothing when the stored triage is current (updated event, same text)', async () => {
    const f = setup();
    await runTriageJob(job(), f.deps);
    const outcome = await runTriageJob(job('updated'), f.deps);
    expect(outcome).toEqual({ status: 'current' });
    expect(f.llm.calls).toBe(1);
    expect(
      (await f.health.countsSince('2026-11-30')).find((r) => r.metric === 'triage.live')?.n,
    ).toBe(1);
  });

  it('reuses a cached row without calling the LLM', async () => {
    const f = setup();
    const hash = contentHash(issueSegments(snapshot()));
    await f.triageCache.put(hash, 'always', triageResult({ verdict: 'unlikely' }));
    const outcome = await runTriageJob(job(), f.deps);
    expect(outcome).toMatchObject({ status: 'written', cached: true, llmCalls: 0 });
    expect(f.llm.calls).toBe(0);
    expect((await f.health.countsSince('2026-11-30')).map((r) => r.metric)).toContain(
      'triage.live.cached',
    );
  });

  it("F13-1: a cached row shared with another request keeps this request's quote times", async () => {
    const f = setup();
    const hash = contentHash(issueSegments(snapshot()));
    const foreign = '2026-01-05T00:00:00.000+0000';
    await f.triageCache.put(
      hash,
      'always',
      triageResult({
        evidence: [{ quote: 'alarm went off three times', source: 'description', at: foreign }],
      }),
    );
    expect(await runTriageJob(job(), f.deps)).toMatchObject({ cached: true });
    const written = f.issues.triageWrites[0]?.value;
    expect(written?.evidence[0]?.at).toBe(snapshot().created);
  });

  it('Re-run triage ignores the cache and overwrites the row', async () => {
    const f = setup();
    const hash = contentHash(issueSegments(snapshot()));
    await f.triageCache.put(hash, 'always', triageResult({ rationale: 'old row' }));
    const outcome = await runTriageJob(job('rerun'), f.deps);
    expect(outcome).toMatchObject({ cached: false, llmCalls: 1 });
    expect(f.triageCache.rows.get(`${hash}:always`)?.rationale).toBe('A how-to question.');
  });

  it('falls back to rules only at the daily cap or with the kill switch, and caches neither', async () => {
    const f = setup();
    f.settings.value.dailyLlmCap = 2;
    await f.usage.add('2026-11-30', { calls: 2, inputTokens: 0, outputTokens: 0 });
    const capped = await runTriageJob(job(), f.deps);
    expect(capped).toMatchObject({ mode: 'rules-only', fallbackReason: 'no-llm', llmCalls: 0 });
    expect(f.triageCache.rows.size).toBe(0);
    // Health names the budget that withheld the LLM (spec §14.2).
    expect((await f.health.countsSince('2026-11-30')).map((r) => r.metric)).toContain(
      'triage.live.fallback.cap',
    );
    const g = setup();
    g.llm.flagValue = 'false';
    expect(await runTriageJob(job(), g.deps)).toMatchObject({ fallbackReason: 'no-llm' });
    expect(g.llm.created).toHaveLength(0);
    expect((await g.health.countsSince('2026-11-30')).map((r) => r.metric)).toContain(
      'triage.live.fallback.kill-switch',
    );
  });

  it('writes a rules-only triage on an LLM error and asks for a retry, three times at most', async () => {
    const f = setup();
    f.llm.replies = () => [new Error('timeout')];
    await f.pending.set('NRT-1', job().requestedAt);
    const first = await runTriageJob(job(), f.deps, 0);
    expect(first).toMatchObject({ mode: 'rules-only', fallbackReason: 'llm-error', retry: true });
    expect(f.issues.triageWrites).toHaveLength(1);
    expect(await f.pending.get('NRT-1')).not.toBeNull();
    const retried = await runTriageJob(job(), f.deps, 1);
    expect(retried).toMatchObject({ status: 'written', retry: true });
    const last = await runTriageJob(job(), f.deps, MAX_LLM_RETRIES);
    expect(last).toMatchObject({ retry: false });
    expect(await f.pending.get('NRT-1')).toBeNull();
    f.llm.replies = () => [reply()];
    expect(await runTriageJob(job(), f.deps, 1)).toMatchObject({ mode: 'hybrid' });
  });

  it('keeps a pending marker that a newer request set while the job ran', async () => {
    const f = setup();
    await f.pending.set('NRT-1', f.time.now.getTime() + 5000);
    await runTriageJob(job(), f.deps);
    expect(await f.pending.get('NRT-1')).not.toBeNull();
  });

  it('writes a valid property for a ticket with 150 comments and many UDIs', async () => {
    const f = fakeDeps();
    const udis = [0, 2, 3, 4, 5, 6].map((d) => `(01)0952000012345${d}`).join(' ');
    f.issues.add(
      snapshot({
        description: `Codes ${udis} (01)09520000123451(10)2406A`,
        comments: Array.from({ length: 150 }, (_, i) => ({
          id: String(30000 + i),
          text: `Update ${i}: the sensor failed again.`,
          created: '2026-11-30T10:00:00.000+0700',
          nightround: false,
        })),
      }),
    );
    f.llm.replies = () => [
      reply({
        assessment: 'likely',
        categories: ['reliability'],
        evidence: [{ quote: 'the sensor failed again', source: 'comment:30000' }],
      }),
    ];
    await runTriageJob(job(), f.deps);
    const written = f.issues.triageWrites[0]?.value;
    expect(TriagePropertySchema.safeParse(written).success).toBe(true);
    expect(written?.udis).toHaveLength(5);
    expect(written?.udis[0]?.valid).toBe(true);
  });
});
