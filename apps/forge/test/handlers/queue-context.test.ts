import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NightRoundState, Result } from '../../src/api-types';
import { queueContext } from '../../src/handlers/context';
import { queueResolver } from '../../src/handlers/queue-resolver';
import { UserError } from '../../src/services/errors';
import { fakeDeps } from '../fakes';

const holder = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof fakeDeps> }));
vi.mock('../../src/infra/deps', () => ({ forgeDeps: () => holder.current.deps }));

const NO_PROJECT = "Open Night round from a service project's queues.";
const queuePage = (projectKey: string) => ({
  extension: { type: 'jiraServiceManagement:queuePage', project: { id: '10100', key: projectKey } },
});

/** Calls one resolver function the way Forge does: the account arrives beside the context. */
function call<T>(functionKey: string, payload: unknown, context: unknown, accountId = 'acc-agent') {
  return queueResolver(
    { call: { functionKey, payload }, context } as never,
    { principal: { accountId } } as never,
  ) as Promise<Result<T>>;
}

beforeEach(() => {
  holder.current = fakeDeps();
  holder.current.settings.value.protectedProjects = ['CORV', 'NRT'];
});

describe('queueContext', () => {
  it('takes the project key from the context Forge provides', () => {
    expect(queueContext({ accountId: 'acc-agent', ...queuePage('CORV') })).toEqual({
      projectKey: 'CORV',
      accountId: 'acc-agent',
    });
  });

  it('refuses a context without a project, or with a malformed key or no account', () => {
    for (const context of [
      { accountId: 'acc-agent', extension: {} },
      { accountId: 'acc-agent', extension: { project: { key: 'corv; DROP' } } },
      queuePage('CORV'),
    ]) {
      expect(() => queueContext(context)).toThrow(new UserError(NO_PROJECT));
    }
  });
});

describe('queueResolver', () => {
  it('reads the project from the context and ignores a projectKey in the payload', async () => {
    const result = await call<NightRoundState>(
      'getNightRound',
      { projectKey: 'NRT' },
      queuePage('CORV'),
    );
    expect(result).toMatchObject({ ok: true, data: { projectKey: 'CORV' } });

    const started = await call(
      'startScan',
      { projectKey: 'NRT', windowDays: 90 },
      queuePage('CORV'),
    );
    expect(started.ok).toBe(true);
    const scans = [...holder.current.scans.rows.values()];
    expect(scans.map((s) => [s.projectKey, s.startedBy])).toEqual([['CORV', 'acc-agent']]);
  });

  it('sends a light first call only when the payload asks for it', async () => {
    await holder.current.scans.create({
      id: 'scan-1',
      projectKey: 'CORV',
      windowDays: 90,
      startedBy: 'acc-agent',
      startedAt: '2026-11-30T01:00:00.000Z',
      finishedAt: '2026-11-30T01:05:00.000Z',
      status: 'done',
      issueIds: null,
      cursor: 0,
      total: 0,
      capped: false,
      reviewed: 0,
      skipped: 0,
      evaluated: 0,
      candidates: 0,
      held: 0,
      llmCalls: 0,
      error: null,
      updatedAt: '2026-11-30T01:05:00.000Z',
    });
    const light = await call<NightRoundState>('getNightRound', { light: true }, queuePage('CORV'));
    expect(light).toMatchObject({ ok: true, data: { findingsLoaded: false } });
    const full = await call<NightRoundState>('getNightRound', { light: 'yes' }, queuePage('CORV'));
    expect(full).toMatchObject({ ok: true, data: { findingsLoaded: true } });
  });

  it('answers every function with the plain message when the page has no project', async () => {
    const functions = [
      'getNightRound',
      'getFindings',
      'startScan',
      'reopen',
      'dismiss',
      'exportCsv',
      'getLots',
    ];
    for (const functionKey of functions) {
      expect(await call(functionKey, { projectKey: 'CORV' }, { extension: {} })).toEqual({
        ok: false,
        error: NO_PROJECT,
      });
    }
    expect(holder.current.scans.rows.size).toBe(0);
  });

  it('turns a service error into a message through respond()', async () => {
    const result = await call(
      'dismiss',
      { scanId: 's-1', issueKey: 'CORV-1', reason: 'x' },
      queuePage('CORV'),
    );
    expect(result).toEqual({ ok: false, error: 'Only complaint reviewers can dismiss a finding.' });
  });
});
