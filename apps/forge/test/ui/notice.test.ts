import { describe, expect, it } from 'vitest';
import { noticeBackground, noticeRole } from '../../static/app/src/shared/notice-tone';

describe('Notice tones (the ADS section message look, without its dismiss button)', () => {
  it('uses the ADS background token for each tone', () => {
    expect(noticeBackground('information')).toBe('color.background.information');
    expect(noticeBackground('warning')).toBe('color.background.warning');
    expect(noticeBackground('error')).toBe('color.background.danger');
    expect(noticeBackground('success')).toBe('color.background.success');
  });
  it('announces errors at once and successes politely, and leaves standing notices quiet', () => {
    expect(noticeRole('error')).toBe('alert');
    expect(noticeRole('success')).toBe('status');
    expect(noticeRole('warning')).toBeUndefined();
    expect(noticeRole('information')).toBeUndefined();
  });
});
