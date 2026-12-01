import { describe, expect, it } from 'vitest';
import { csvCell } from '../src/index.js';

describe('csvCell', () => {
  it('leaves plain text, numbers and booleans alone, and writes undefined as empty', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell(12)).toBe('12');
    expect(csvCell(false)).toBe('false');
    expect(csvCell(undefined)).toBe('');
  });
  it.each(['=1+1', '+1', '-2+3', '@SUM(A1)'])('neutralises the formula prefix in %s', (value) => {
    expect(csvCell(value)).toBe(`'${value}`);
  });
  it('neutralises a formula that follows leading spaces', () => {
    expect(csvCell(' =HYPERLINK("x")')).toBe('"\' =HYPERLINK(""x"")"');
  });
  it('neutralises a leading tab or carriage return', () => {
    expect(csvCell('\tcmd')).toBe("'\tcmd");
    expect(csvCell('\rcmd')).toBe('"\'\rcmd"');
  });
  it('quotes commas, quotes and newlines, doubling inner quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('one\ntwo')).toBe('"one\ntwo"');
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
  });
});
