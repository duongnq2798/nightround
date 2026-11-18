import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hibccCheckChar } from '@nightround/udi';
import { describe, expect, it } from 'vitest';
import { runCli, tempFile, utf32le } from './helpers.js';

const HIBCC_DATA = '+H123CRVTIDAL010/$$72406A';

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
  it('prints a valid HIBCC row with one space after the issuer', async () => {
    const code = HIBCC_DATA + hibccCheckChar(HIBCC_DATA);
    const { out } = await runCli(['udi', code]);
    expect(out).toContain('HIBCC di=H123CRVTIDAL010  lot=2406A  valid');
    expect(out).toContain('Lots: 2406A');
  });
  it('prints an INVALID HIBCC row when the check character is wrong', async () => {
    const correct = hibccCheckChar(HIBCC_DATA);
    const wrong = correct === '0' ? '1' : '0';
    const { out } = await runCli(['udi', HIBCC_DATA + wrong]);
    expect(out).toContain(
      'HIBCC di=H123CRVTIDAL010  lot=2406A  INVALID (HIBCC check character mismatch)',
    );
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

  it('reads a UTF-16LE file with a BOM', async () => {
    const text = 'The pump arrived with a cracked housing and the patient was hospitalized.';
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
    const { out, exitCode } = await runCli(['screen', file]);
    expect(exitCode).toBe(0);
    expect(out).not.toContain('Verdict: unlikely');
    expect(out).toContain('Categories: quality');
  });
  it('reads a UTF-16BE file with a BOM', async () => {
    const text = 'The pump arrived with a cracked housing.';
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(
      file,
      Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, 'utf16le').swap16()]),
    );
    const { out, exitCode } = await runCli(['screen', file]);
    expect(exitCode).toBe(0);
    expect(out).toContain('Categories: quality');
  });
  it('strips a UTF-8 BOM', async () => {
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(
      file,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('The pump arrived with a cracked housing.'),
      ]),
    );
    const { out, exitCode } = await runCli(['screen', file]);
    expect(exitCode).toBe(0);
    expect(out).toContain('"The pump arrived with a cracked housing."');
  });
  it('rejects binary data with NUL bytes and no BOM', async () => {
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(file, Buffer.from([0x50, 0x00, 0x44, 0x46, 0x00, 0x01]));
    const { exitCode, err, out } = await runCli(['screen', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain(`Cannot read ${file}: not a text file`);
    expect(out).toBe('');
  });
  it('rejects a UTF-32LE file with a BOM, which starts like UTF-16LE', async () => {
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(file, utf32le('\u{FEFF}The pump arrived with a cracked housing.'));
    expect(await runCli(['screen', file])).toEqual({
      exitCode: 1,
      out: '',
      err: `Cannot read ${file}: not a text file\n`,
    });
  });
  it('rejects UTF-16 data with an odd byte count', async () => {
    const { file } = await tempFile('ticket.txt', '');
    await writeFile(
      file,
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('ab', 'utf16le'), Buffer.from([0x41])]),
    );
    const { exitCode, err, out } = await runCli(['screen', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain(`Cannot read ${file}: not a text file`);
    expect(out).toBe('');
  });
  it('rejects a blank file', async () => {
    const { file } = await tempFile('ticket.txt', ' \n\t \n');
    const { exitCode, err, out } = await runCli(['screen', file]);
    expect(exitCode).toBe(1);
    expect(err).toContain('No ticket text to screen.');
    expect(out).toBe('');
  });
  it('rejects empty --text', async () => {
    const { exitCode, err, out } = await runCli(['screen', '--text', '']);
    expect(exitCode).toBe(1);
    expect(err).toContain('No ticket text to screen.');
    expect(out).toBe('');
  });
  it('rejects whitespace-only --text', async () => {
    const { exitCode, err, out } = await runCli(['screen', '--text', '   ']);
    expect(exitCode).toBe(1);
    expect(err).toContain('No ticket text to screen.');
    expect(out).toBe('');
  });
  it('rejects a file and --text together without reading the file', async () => {
    const { exitCode, err, out } = await runCli([
      'screen',
      join(process.cwd(), 'does-not-exist', 'ticket.txt'),
      '--text',
      'The pump arrived with a cracked housing.',
    ]);
    expect(exitCode).toBe(1);
    expect(err).toContain('Pass either a file or --text, not both.');
    expect(err).not.toContain('Cannot read');
    expect(out).toBe('');
  });
  it('rejects a file and --text together when the file exists', async () => {
    const { file } = await tempFile('ticket.txt', 'The pump arrived with a cracked housing.');
    const { exitCode, err } = await runCli(['screen', file, '--text', 'Other text.']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Pass either a file or --text, not both.');
  });
  it('treats an empty file argument as a path, not as missing input', async () => {
    const { exitCode, err, out } = await runCli(['screen', '']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Cannot read');
    expect(out).toBe('');
  });
  it('reports an unreadable path with exit 1 and empty stdout', async () => {
    const { dir } = await tempFile('ticket.txt', 'unused');
    const missing = join(dir, 'missing.txt');
    const { exitCode, err, out } = await runCli(['screen', missing]);
    expect(exitCode).toBe(1);
    expect(err).toContain(`Cannot read ${missing}`);
    expect(out).toBe('');
  });
  it('prints the rules line in text mode', async () => {
    const { out } = await runCli(['screen', '--text', 'The pump arrived with a cracked housing.']);
    expect(out).toContain('Rules 1.0.0. Decision support only.');
  });
  it('prints JSON with rulesVersion 1.0.0', async () => {
    const { out, exitCode } = await runCli([
      'screen',
      '--json',
      '--text',
      'The pump arrived with a cracked housing.',
    ]);
    expect(exitCode).toBe(0);
    expect(JSON.parse(out).rulesVersion).toBe('1.0.0');
  });
  it('prints no evidence quote for a negated-only ticket', async () => {
    const { out, exitCode } = await runCli(['screen', '--text', 'The housing did not crack.']);
    expect(exitCode).toBe(0);
    expect(out).not.toMatch(/^ {2}"/m);
  });
});
