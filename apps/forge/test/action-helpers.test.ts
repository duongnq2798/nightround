import { describe, expect, it } from 'vitest';
import { actionDeps } from './action-helpers';

describe('userOnly (Review Focus 2)', () => {
  it('throws on every app-identity read, every write and the LLM', async () => {
    const { deps } = actionDeps();
    const calls: [string, () => Promise<unknown>][] = [
      ['search.closedIds', () => deps.search.closedIds('x', 1)],
      ['search.readBatch', () => deps.search.readBatch(['1'])],
      ['search.closer', () => deps.search.closer('CORV-1')],
      ['issues.read', () => deps.issues.read('CORV-1', 'app')],
      ['issues.displayName', () => deps.issues.displayName('acc-reviewer')],
      ['issues.setTriage', () => deps.issues.setTriage('CORV-1', {} as never)],
      ['issues.transitions', () => deps.issues.transitions('CORV-1')],
      ['issues.transition', () => deps.issues.transition('CORV-1', '1')],
      ['issues.addInternalComment', () => deps.issues.addInternalComment('CORV-1', 'x')],
      ['issues.deleteComment', () => deps.issues.deleteComment('CORV-1', '1')],
      ['gates.project', () => deps.gates.project('CORV')],
      ['gates.workflows', () => deps.gates.workflows({} as never)],
      ['gates.usage', () => deps.gates.usage('w', {} as never)],
      ['gates.apply', () => deps.gates.apply({} as never)],
      ['gates.createTestIssue', () => deps.gates.createTestIssue({} as never, '1')],
      ['gates.statusOf', () => deps.gates.statusOf('CORV-1')],
      ['gates.transitionsOf', () => deps.gates.transitionsOf('CORV-1')],
      ['gates.move', () => deps.gates.move('CORV-1', '1')],
      ['gates.tryTransition', () => deps.gates.tryTransition('CORV-1', '1')],
      ['gates.setTestDetermination', () => deps.gates.setTestDetermination('CORV-1')],
      ['gates.deleteIssue', () => deps.gates.deleteIssue('CORV-1')],
      ['llm.create', () => deps.llm.create()],
    ];
    for (const [name, call] of calls) {
      await expect(call(), name).rejects.toThrow(`${name} read Jira as the app`);
    }
  });

  it('still allows the reads that run as the user', async () => {
    const { deps } = actionDeps();
    await expect(deps.issues.read('CORV-1', 'user')).resolves.not.toThrow();
    expect(await deps.issues.displayName('acc-reviewer', 'user')).toBe('Rae Reviewer');
    expect((await deps.search.visible(['CORV-1'])).has('CORV-1')).toBe(true);
    expect(await deps.search.closedAsUser('x', 5)).toBeDefined();
  });
});
