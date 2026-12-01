import { describe, expect, it } from 'vitest';
import {
  changedFields,
  contentChanged,
  pickReopenTransition,
  safetyNetComment,
  statusChanged,
} from '../../src/domain/safety-net';

describe('changedFields', () => {
  it('reads field ids from a Jira changelog, lower-cased', () => {
    // unknown, as the event delivers it; a literal with a `toString` key trips TS object-literal inference.
    const changelog: unknown = {
      items: [
        { field: 'status', fieldId: 'status', fromString: 'Open', toString: 'Resolved' },
        { field: 'resolution', fieldId: 'resolution' },
        { field: 'Summary' },
      ],
    };
    const fields = changedFields(changelog);
    expect(fields).toEqual(['status', 'resolution', 'summary']);
    expect(statusChanged(fields)).toBe(true);
    expect(contentChanged(fields)).toBe(true);
  });
  it('is empty for a missing or broken changelog', () => {
    expect(changedFields(undefined)).toEqual([]);
    expect(changedFields({ items: 'x' })).toEqual([]);
    expect(statusChanged(['assignee'])).toBe(false);
    expect(contentChanged(['assignee'])).toBe(false);
  });
});

describe('pickReopenTransition', () => {
  const t = (id: string, toCategory: string) => ({ id, name: id, toName: id, toCategory });
  it('prefers an in-progress status, then a new one, never done', () => {
    expect(pickReopenTransition([t('a', 'done'), t('b', 'new'), t('c', 'indeterminate')])?.id).toBe(
      'c',
    );
    expect(pickReopenTransition([t('a', 'done'), t('b', 'new')])?.id).toBe('b');
    expect(pickReopenTransition([t('a', 'done')])).toBeNull();
  });
});

describe('safetyNetComment', () => {
  it('explains the reopen and cites ISO 13485 §8.2.2', () => {
    const text = safetyNetComment({ reopened: true, state: 'none' });
    expect(text).toMatch(/^Nightround reopened this request/);
    expect(text).toContain('ISO 13485 §8.2.2');
  });
  it('says when it could not reopen, and adds a sentence for a mismatch', () => {
    const text = safetyNetComment({ reopened: false, state: 'mismatch' });
    expect(text).toContain('could not reopen it');
    expect(text).toContain('does not match a record Nightround made');
  });
});
