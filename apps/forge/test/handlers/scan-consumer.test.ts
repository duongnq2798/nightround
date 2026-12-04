import type { AsyncEvent } from '@forge/events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scanConsumer } from '../../src/handlers/consumers';
import { MAX_EVENT_RETRIES, RETRY_AFTER_SECONDS } from '../../src/handlers/retry';
import { RateLimitError } from '../../src/services/errors';
import { fakeDeps } from '../fakes';

const holder = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof fakeDeps> }));
vi.mock('../../src/infra/deps', () => ({ forgeDeps: () => holder.current.deps }));

const event = (body: unknown, retryCount = 0) =>
  ({
    body,
    queueName: 'scan-queue',
    jobId: 'j',
    eventId: 'e',
    retryContext: { retryCount },
  }) as unknown as AsyncEvent;

async function runningScan() {
  const f = holder.current;
  const stamp = f.time.now.toISOString();
  return f.scans.create({
    id: 'scan-1',
    projectKey: 'CORV',
    windowDays: 90,
    startedBy: 'acc-agent',
    startedAt: stamp,
    finishedAt: null,
    status: 'running',
    issueIds: null,
    cursor: 0,
    total: null,
    capped: false,
    reviewed: 0,
    evaluated: 0,
    candidates: 0,
    held: 0,
    skipped: 0,
    llmCalls: 0,
    error: null,
    updatedAt: stamp,
  });
}

beforeEach(() => {
  holder.current = fakeDeps();
  holder.current.settings.value.protectedProjects = ['CORV'];
});

describe('scanConsumer', () => {
  it('runs the scan part and finishes it', async () => {
    await runningScan();
    expect(await scanConsumer(event({ scanId: 'scan-1', part: 0 }))).toBeUndefined();
    expect(holder.current.scans.rows.get('scan-1')?.status).toBe('done');
  });

  it('drops a malformed job', async () => {
    expect(await scanConsumer(event({ scanId: '', part: -1 }))).toBeUndefined();
    expect(holder.current.log.lines.map((l) => l.message)).toEqual(['scan job is malformed']);
  });

  it('asks Forge to retry an error while retries are left, waiting for Retry-After on a 429', async () => {
    await runningScan();
    holder.current.search.closedIds = async () => {
      throw new RateLimitError(42);
    };
    expect(await scanConsumer(event({ scanId: 'scan-1', part: 0 }))).toMatchObject({
      retryOptions: { retryAfter: 42 },
    });
    holder.current.search.closedIds = async () => {
      throw new Error('Jira read failed');
    };
    expect(await scanConsumer(event({ scanId: 'scan-1', part: 0 }, 1))).toMatchObject({
      retryOptions: { retryAfter: RETRY_AFTER_SECONDS },
    });
    expect(holder.current.scans.rows.get('scan-1')?.status).toBe('running');
    // Health: the rate limit is not an error of the app; the plain failure is, by handler name.
    expect(holder.current.health.errors).toMatchObject([{ source: 'scanConsumer', kind: 'Error' }]);
  });

  // Review Focus 1: after the last retry the scan never stays `running`.
  it('marks the scan partial with the error after the last retry', async () => {
    await runningScan();
    holder.current.search.closedIds = async () => {
      throw new Error('Jira read failed');
    };
    expect(
      await scanConsumer(event({ scanId: 'scan-1', part: 0 }, MAX_EVENT_RETRIES)),
    ).toBeUndefined();
    expect(holder.current.scans.rows.get('scan-1')).toMatchObject({
      status: 'partial',
      error: 'Jira read failed',
    });
  });
});
