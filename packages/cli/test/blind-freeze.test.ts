import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EvalCaseSchema } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../eval/blind/', import.meta.url);
const content = readFileSync(new URL('cases.json', root), 'utf8').replace(/\r\n/g, '\n');
const frozen = readFileSync(new URL('FROZEN.sha256', root), 'utf8').split(/\s+/)[0];

describe('blind set', () => {
  it('has not changed since it was frozen', () => {
    expect(createHash('sha256').update(content).digest('hex')).toBe(frozen);
  });
  it('has 18 complaints and 12 non-complaints in a valid shape', () => {
    const cases = EvalCaseSchema.array().parse(JSON.parse(content));
    expect(cases.filter((c) => c.label === 'complaint')).toHaveLength(18);
    expect(cases.filter((c) => c.label === 'not_complaint')).toHaveLength(12);
  });
});
