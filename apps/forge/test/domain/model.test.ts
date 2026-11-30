import { describe, expect, it } from 'vitest';
import { chooseModel, FALLBACK_MODEL, haikuVersion } from '../../src/domain/model';

const active = (model: string) => ({ model, status: 'active' });

describe('haikuVersion', () => {
  it('reads major, minor and date', () => {
    expect(haikuVersion('claude-haiku-5-5')).toEqual([5, 5, 0]);
    expect(haikuVersion('claude-haiku-4-5-20251001')).toEqual([4, 5, 20251001]);
    expect(haikuVersion('claude-haiku-10')).toEqual([10, 0, 0]);
  });
  it('ignores names that are not Haiku', () => {
    expect(haikuVersion('claude-sonnet-5-5')).toBeNull();
  });
});

describe('chooseModel', () => {
  it('picks the newest active Haiku from the S7 list', () => {
    const models = ['claude-haiku-5-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-5-5'];
    expect(chooseModel(models.map(active))).toBe('claude-haiku-5-5');
  });
  it('compares versions as numbers, not text', () => {
    expect(chooseModel([active('claude-haiku-5-5'), active('claude-haiku-10')])).toBe(
      'claude-haiku-10',
    );
  });
  it('skips models that are not active, in any case', () => {
    const models = [
      { model: 'claude-haiku-9-0', status: 'deprecated' },
      { model: 'claude-haiku-5-5', status: 'ACTIVE' },
    ];
    expect(chooseModel(models)).toBe('claude-haiku-5-5');
  });
  it('falls back to claude-sonnet-4-6 when no Haiku is active', () => {
    expect(chooseModel([active('claude-opus-5-5')])).toBe(FALLBACK_MODEL);
    expect(FALLBACK_MODEL).toBe('claude-sonnet-4-6');
  });
});
