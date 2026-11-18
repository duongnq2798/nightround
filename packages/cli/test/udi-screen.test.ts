import { describe, expect, it } from 'vitest';
import { runCli, tempFile } from './helpers.js';

describe('nightround udi', () => {
  it('prints parsed identifiers', async () => {
    const { out } = await runCli(['udi', '(01)09520000123451(17)280531(10)2406A']);
    expect(out).toContain('GS1  di=09520000123451  lot=2406A  expiry=2028-05-31  valid');
    expect(out).toContain('Lots: 2406A');
  });
  it('prints JSON', async () => {
    const { out } = await runCli(['udi', '--json', 'Lot 2406A']);
    expect(JSON.parse(out)).toEqual({ udis: [], lots: ['2406A'] });
  });
  it('says so when nothing is found', async () => {
    expect((await runCli(['udi', 'nothing here'])).out).toContain('No device identifiers found');
  });
});

describe('nightround screen', () => {
  it('screens inline text', async () => {
    const { out } = await runCli([
      'screen',
      '--text',
      'How do I stop the occlusion alarm? My glucose was 340.',
    ]);
    expect(out).toContain('Verdict: likely');
    expect(out).toContain('Harm signal: yes');
    expect(out).toContain('Phrased as a how-to question: yes');
    expect(out).toContain('"My glucose was 340."');
  });
  it('screens a file', async () => {
    const { file } = await tempFile('ticket.txt', 'The pump arrived with a cracked housing.');
    expect((await runCli(['screen', file])).out).toContain('Categories: quality');
  });
  it('asks for input when none is given', async () => {
    const { exitCode, err } = await runCli(['screen']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Pass a file or --text');
  });
});
