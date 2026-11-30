import { describe, expect, it } from 'vitest';
import { adminContext, panelContext, projectKeyIn, workflowIdIn } from '../../src/handlers/context';
import { UserError } from '../../src/services/errors';

describe('panelContext', () => {
  it('takes the issue key from the context Forge provides', () => {
    const context = {
      accountId: 'acc-agent',
      extension: { type: 'jira:issuePanel', issue: { key: 'NRT-4', id: '10042' } },
    };
    expect(panelContext(context)).toEqual({ issueKey: 'NRT-4', accountId: 'acc-agent' });
  });
  it('refuses a context without an issue or with a malformed key', () => {
    expect(() => panelContext({ accountId: 'a', extension: {} })).toThrow(UserError);
    expect(() =>
      panelContext({ accountId: 'a', extension: { issue: { key: 'nrt-4; DROP' } } }),
    ).toThrow(UserError);
    expect(() => panelContext({ extension: { issue: { key: 'NRT-4' } } })).toThrow(UserError);
  });
});

describe('adminContext', () => {
  it('needs the caller’s account', () => {
    expect(adminContext({ accountId: 'acc-admin', extension: {} })).toEqual({
      accountId: 'acc-admin',
    });
    expect(() => adminContext({})).toThrow(UserError);
  });
});

describe('payload readers', () => {
  it('read a project key and a workflow id, or refuse with a user message', () => {
    expect(projectKeyIn({ projectKey: ' nrt ' })).toBe('NRT');
    expect(() => projectKeyIn({ projectKey: 'N R T' })).toThrow(UserError);
    expect(workflowIdIn({ workflowId: 'f1a2' })).toBe('f1a2');
    expect(() => workflowIdIn({})).toThrow(UserError);
  });
});
