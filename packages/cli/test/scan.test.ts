import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { csvCell, parseJiraCsv, renderHtml, scanTickets } from '../src/scan/index.js';
import { runCli, tempFile } from './helpers.js';

const jiraCsv = [
  '﻿Issue key,Summary,Description,Resolved,Comment,Comment',
  'CORV-1,Invoice,"Please send the\nOctober invoice.",18/Nov/26 9:00 AM,,',
  'CORV-2,Refill question,How do I refill?,18/Nov/26 9:05 AM,"18/Nov/26 9:01 AM;557058:abc;Per the clinic, the cartridge leaked and the patient was admitted with DKA.",',
  'CORV-3,"=HYPERLINK(""http://x"")",<script>alert(1)</script> it leaked,18/Nov/26 9:10 AM,,',
].join('\n');

describe('parseJiraCsv', () => {
  it('reads BOM, multiline cells and repeated Comment columns', () => {
    const tickets = parseJiraCsv(jiraCsv);
    expect(tickets.map((t) => t.id)).toEqual(['CORV-1', 'CORV-2', 'CORV-3']);
    expect(tickets[0]?.segments[1]?.text).toBe('Please send the\nOctober invoice.');
    expect(tickets[1]?.segments[2]).toMatchObject({
      source: 'comment:1',
      author: '557058:abc',
      at: '18/Nov/26 9:01 AM',
    });
  });
  it('rejects files that are not Jira exports', () => {
    expect(() => parseJiraCsv('Id,Subject\n1,x')).toThrow('missing "Issue key"');
  });
});

describe('scanTickets', () => {
  it('flags hidden complaints and sorts harm first', () => {
    const report = scanTickets(parseJiraCsv(jiraCsv), 'test.csv', new Date('2026-11-18T00:00:00Z'));
    expect(report).toMatchObject({ total: 3, flagged: 2, withHarm: 1 });
    expect(report.findings.map((f) => f.id)).toEqual(['CORV-2', 'CORV-3']);
    expect(report.findings[0]?.howTo).toBe(true);
  });
});

describe('reports', () => {
  it('escapes ticket text in HTML', () => {
    const html = renderHtml(scanTickets(parseJiraCsv(jiraCsv), 'test.csv'));
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
  it('neutralises spreadsheet formulas in CSV cells', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('plain')).toBe('plain');
  });
});

describe('nightround scan', () => {
  it('writes html, json and csv reports', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'report');
    const result = await runCli(['scan', file, '--out', out]);
    expect(result.out).toContain(
      'Reviewed 3 tickets · 2 possible missed complaints (1 with harm signals)',
    );
    expect(JSON.parse(await readFile(`${out}.json`, 'utf8')).flagged).toBe(2);
    expect(await readFile(`${out}.html`, 'utf8')).toContain('CORV-2');
    expect((await readFile(`${out}.csv`, 'utf8')).split('\n')[0]).toContain('id,summary');
  });

  it('reads a mapped CSV such as a Zendesk export', async () => {
    const csv =
      'Id,Subject,Description,Solved at\n881,Help,The patch keeps falling off; patch fell off twice,2026-11-01\n';
    const { file, dir } = await tempFile('zendesk.csv', csv);
    const result = await runCli([
      'scan',
      file,
      '--format',
      'csv',
      '--map',
      'id=Id,summary=Subject,text=Description,closed=Solved at',
      '--out',
      join(dir, 'r'),
      '--emit',
      'json',
    ]);
    expect(result.out).toContain('1 possible missed complaint');
  });

  it('explains a missing --map for generic CSV', async () => {
    const { file } = await tempFile('x.csv', 'Id,Subject\n1,x\n');
    const result = await runCli(['scan', file, '--format', 'csv']);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('--map');
  });
});
