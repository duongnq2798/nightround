import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Result, WizardState } from '../../src/api-types';
import { adminResolver } from '../../src/handlers/admin-resolver';
import { fakeDeps } from '../fakes';

const holder = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof fakeDeps> }));
vi.mock('../../src/infra/deps', () => ({ forgeDeps: () => holder.current.deps }));

function call<T>(functionKey: string, payload: unknown = {}, accountId = 'acc-admin') {
  return adminResolver(
    { call: { functionKey, payload }, context: { extension: {} } } as never,
    { principal: { accountId } } as never,
  ) as Promise<Result<T>>;
}

beforeEach(() => {
  holder.current = fakeDeps();
});

describe('adminResolver health wiring', () => {
  it('records an unexpected error with the call name, not its message', async () => {
    holder.current.demo.createProject = async () => {
      throw new Error('ticket text');
    };
    const result = await call('createDemoProject');
    expect(result.ok).toBe(false);
    expect(holder.current.health.errors).toMatchObject([
      { source: 'createDemoProject', kind: 'Error' },
    ]);
    expect(JSON.stringify(holder.current.health.errors)).not.toContain('ticket');
  });
});

describe('adminResolver wizard calls', () => {
  it('runs the wizard steps as the calling admin', async () => {
    expect(await call<WizardState>('wizardState')).toMatchObject({
      ok: true,
      data: { demoProject: { key: 'CORV', exists: false } },
    });
    expect(await call<WizardState>('createDemoProject')).toMatchObject({
      ok: true,
      data: { demoProject: { exists: true, protected: true } },
    });
    expect(holder.current.demo.createdProjects[0]?.leadAccountId).toBe('acc-admin');
    expect(await call('loadDemoBatch', { batch: 1 })).toMatchObject({
      ok: true,
      data: { batch: 1, batches: 21, created: 20 },
    });
    expect(await call('finishDemoLoad')).toEqual({
      ok: false,
      error: 'Only 20 of 418 requests are loaded. Load every batch first.',
    });
    expect(await call<WizardState>('setupDevices')).toMatchObject({
      ok: true,
      data: { devices: { registry: 'assets' } },
    });
    // The gate check reads the project through the gates port, which the fake demo does not share.
    holder.current.gates.projects.set('CORV', { id: '10100', key: 'CORV', issueTypes: [] });
    expect(await call<WizardState>('removeDemoData')).toMatchObject({
      ok: true,
      data: { demoProject: { exists: false } },
    });
    expect(holder.current.demo.deletedProjects).toEqual(['CORV']);
  });

  it('turns a refusal into the plain message on every wizard call', async () => {
    holder.current.gates.admin = false;
    for (const name of [
      'wizardState',
      'createDemoProject',
      'loadDemoBatch',
      'finishDemoLoad',
      'setupDevices',
      'removeDemoData',
    ]) {
      expect(await call(name, { batch: 1 })).toEqual({
        ok: false,
        error: 'Only Jira admins can change the Nightround setup.',
      });
    }
  });
});

describe('adminResolver getHealth', () => {
  it('answers an admin with the seven days, and refuses anyone else', async () => {
    const ok = await call<{ days: unknown[] }>('getHealth');
    expect(ok).toMatchObject({ ok: true });
    expect(ok.ok && ok.data.days).toHaveLength(7);
    holder.current.gates.admin = false;
    expect(await call('getHealth')).toMatchObject({ ok: false });
  });
});
