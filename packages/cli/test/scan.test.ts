import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  csvCell,
  parseColumnMap,
  parseJiraComment,
  parseJiraCsv,
  parseJsonTickets,
  renderHtml,
  scanTickets,
} from '../src/scan/index.js';
import { runCli, tempFile, utf32le } from './helpers.js';

const jiraCsv = [
  '\u{FEFF}Issue key,Summary,Description,Resolved,Comment,Comment',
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

describe('nightround scan input encodings', () => {
  const findings = async (out: string) =>
    JSON.parse(await readFile(`${out}.json`, 'utf8')).findings.map((f: { id: string }) => f.id);

  it('reads a UTF-16LE Jira CSV and flags it like the UTF-8 one', async () => {
    const { dir, file: utf8 } = await tempFile('utf8.csv', jiraCsv);
    const utf16 = join(dir, 'utf16.csv');
    // jiraCsv starts with U+FEFF, which UTF-16LE writes as the BOM FF FE.
    await writeFile(utf16, Buffer.from(jiraCsv, 'utf16le'));
    const fromUtf8 = await runCli(['scan', utf8, '--out', join(dir, 'a'), '--emit', 'json']);
    const fromUtf16 = await runCli(['scan', utf16, '--out', join(dir, 'b'), '--emit', 'json']);
    expect(fromUtf16).toMatchObject({ exitCode: 0, err: '' });
    expect(fromUtf16.out).toContain(
      'Reviewed 3 tickets · 2 possible missed complaints (1 with harm signals)',
    );
    expect(await findings(join(dir, 'b'))).toEqual(await findings(join(dir, 'a')));
    expect(fromUtf8.exitCode).toBe(0);
  });

  it('rejects a UTF-32LE file with a BOM and writes nothing', async () => {
    const { dir, file } = await tempFile('export.csv', '');
    await writeFile(file, utf32le(jiraCsv));
    const out = join(dir, 'r');
    expect(await runCli(['scan', file, '--out', out])).toEqual({
      exitCode: 1,
      out: '',
      err: `Cannot read ${file}: not a text file\n`,
    });
    expect(existsSync(`${out}.html`)).toBe(false);
  });
});

describe('Jira comment dates (item 1)', () => {
  it('keeps the full text of a comment without a date prefix', () => {
    expect(parseJiraComment('Pump leaked; patient admitted; DKA')).toEqual({
      text: 'Pump leaked; patient admitted; DKA',
    });
  });

  it.each(['18/Nov/26 9:01 AM', '2026-11-18 10:15', '18.11.2026', '11/18/2026'])(
    'splits a comment that starts with the date "%s"',
    (at) => {
      expect(parseJiraComment(`${at};alice;Pump leaked; DKA`)).toEqual({
        at,
        author: 'alice',
        text: 'Pump leaked; DKA',
      });
    },
  );

  it('keeps the undated comment text in the scan result', () => {
    const csv =
      '\u{FEFF}Issue key,Summary,Description,Resolved,Comment\n' +
      'CORV-9,Refill,How do I refill?,18/Nov/26 9:05 AM,"Pump leaked; patient admitted; DKA"\n';
    const [finding] = scanTickets(parseJiraCsv(csv), 'undated.csv').findings;
    expect(finding?.categories).toContain('performance');
    expect(finding?.harmSignal).toBe(true);
  });
});

describe('JSON adapter (items 2 and 13 and 15)', () => {
  it('reads summary, text and segments in order with their sources', () => {
    const [ticket] = parseJsonTickets(
      JSON.stringify([
        {
          id: 7,
          summary: 'Pump',
          text: 'Leaked badly',
          closedAt: '2026-11-18',
          segments: [
            { source: 'comment:1', text: 'Admitted', author: 'alice', at: '2026-11-18T09:00' },
          ],
        },
      ]),
    );
    expect(ticket).toEqual({
      id: '7',
      summary: 'Pump',
      closedAt: '2026-11-18',
      segments: [
        { source: 'summary', text: 'Pump' },
        { source: 'comment:1', text: 'Admitted', author: 'alice', at: '2026-11-18T09:00' },
        { source: 'description', text: 'Leaked badly' },
      ],
    });
  });

  it('rejects two user segments with the same source', () => {
    const content = JSON.stringify([
      {
        id: 'J-1',
        segments: [
          { source: 'description', text: 'Hello.' },
          { source: 'description', text: 'The pump leaked.' },
        ],
      },
    ]);
    expect(() => parseJsonTickets(content)).toThrow(
      'Ticket "J-1": segment source "description" is used twice; sources must be unique.',
    );
  });

  it('rejects a user segment named summary next to a summary field', () => {
    const content = JSON.stringify([
      { id: 'J-2', summary: 'Pump', segments: [{ source: 'summary', text: 'Pump' }] },
    ]);
    expect(() => parseJsonTickets(content)).toThrow(
      'Ticket "J-2": segment source "summary" is used twice; sources must be unique.',
    );
  });

  it('rejects a blank string id', () => {
    expect(() => parseJsonTickets('[{"id":"   ","text":"The pump leaked."}]')).toThrow(
      /^Invalid ticket data at \[0\]\.id: /,
    );
  });

  it('keeps numeric ids as strings', () => {
    expect(parseJsonTickets('[{"id":42,"text":"x"}]')[0]?.id).toBe('42');
  });

  it('rejects a root value that is not an array', () => {
    expect(() => parseJsonTickets('{"id":1,"text":"x"}')).toThrow(
      'Expected a JSON array of tickets.',
    );
  });

  it('reports the first schema problem on one line with a count of the rest (item 5)', () => {
    expect(() => parseJsonTickets('[{"text":"a"},{"text":"b"},{"text":"c"}]')).toThrow(
      /^Invalid ticket data at \[0\]\.id: [^\n]+ \(and 2 more problems\)$/,
    );
  });
});

describe('parseColumnMap (item 15)', () => {
  it('reads id and text columns', () => {
    expect(parseColumnMap('id=Id,text=Description')).toEqual({ id: 'Id', text: ['Description'] });
  });
  it('rejects an entry without =', () => {
    expect(() => parseColumnMap('id,text=Description')).toThrow(
      'Bad --map entry "id". Use key=Column.',
    );
  });
  it('rejects an unknown key', () => {
    expect(() => parseColumnMap('id=Id,text=Description,owner=Me')).toThrow(
      'Unknown --map key "owner". Use id, summary, text or closed.',
    );
  });
  it('requires an id column', () => {
    expect(() => parseColumnMap('text=Description')).toThrow(
      '--map needs at least id=<column> and text=<column>.',
    );
  });
  it('requires a text column', () => {
    expect(() => parseColumnMap('id=Id')).toThrow(
      '--map needs at least id=<column> and text=<column>.',
    );
  });
});

describe('input without screenable text (item 3)', () => {
  it('exits 1 with no output and no files when no ticket has text', async () => {
    const { dir, file } = await tempFile(
      'pump.json',
      '[{"id":1,"subject":"Pump","description":"The pump leaked."}]',
    );
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--out', out]);
    expect(result.exitCode).toBe(1);
    expect(result.out).toBe('');
    expect(result.err).toBe(`No ticket text to screen in ${file}.\n`);
    expect(existsSync(`${out}.html`)).toBe(false);
    expect(existsSync(`${out}.json`)).toBe(false);
    expect(existsSync(`${out}.csv`)).toBe(false);
  });

  it('warns on stderr and still writes reports when some tickets have no body', async () => {
    const csv = [
      'Issue key,Summary,Description,Resolved,Comment',
      'CORV-A,Refill,How do I refill?,18/Nov/26 9:05 AM,',
      'CORV-B,Pump leaked,,18/Nov/26 9:10 AM,',
    ].join('\n');
    const { dir, file } = await tempFile('bodies.csv', csv);
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--out', out]);
    expect(result.exitCode).toBe(0);
    expect(result.err).toBe(
      'Warning: 1 of 2 tickets has no description or comment text to screen.\n',
    );
    expect(result.out).toContain('Reviewed 2 tickets');
    expect(existsSync(`${out}.html`)).toBe(true);
    expect(existsSync(`${out}.json`)).toBe(true);
    expect(existsSync(`${out}.csv`)).toBe(true);
  });

  it('treats a file with only headers as a normal empty run', async () => {
    const { dir, file } = await tempFile(
      'empty.csv',
      'Issue key,Summary,Description,Resolved,Comment\n',
    );
    const result = await runCli(['scan', file, '--out', join(dir, 'r')]);
    expect(result.exitCode).toBe(0);
    expect(result.err).toBe('');
    expect(result.out).toContain(
      'Reviewed 0 tickets · 0 possible missed complaints (0 with harm signals)',
    );
  });
});

describe('output overwrite guard (item 4)', () => {
  it('leaves the input byte-identical and exits 1 when --out points at it', async () => {
    const { dir, file } = await tempFile('tickets.csv', jiraCsv);
    const result = await runCli(['scan', file, '--out', join(dir, 'tickets')]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toBe(
      `Refusing to overwrite the input file ${file}. Choose another --out.\n`,
    );
    expect(await readFile(file, 'utf8')).toBe(jiraCsv);
    expect(existsSync(join(dir, 'tickets.html'))).toBe(false);
    expect(existsSync(join(dir, 'tickets.json'))).toBe(false);
  });

  it.runIf(process.platform === 'win32' || process.platform === 'darwin')(
    'matches the input name case-insensitively on this platform',
    async () => {
      const { dir, file } = await tempFile('tickets.csv', jiraCsv);
      const result = await runCli(['scan', file, '--out', join(dir, 'TICKETS')]);
      expect(result.exitCode).toBe(1);
      expect(await readFile(file, 'utf8')).toBe(jiraCsv);
    },
  );
});

describe('scan options (item 6)', () => {
  it('rejects an unknown --format value and writes nothing', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--format', 'jiracsv', '--out', out]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('Allowed choices are auto, jira-csv, csv, json');
    expect(existsSync(`${out}.html`)).toBe(false);
  });

  it('rejects an unknown --emit value and writes nothing', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--emit', 'pdf', '--out', out]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('must be a comma-separated list of html, json, csv');
    expect(existsSync(`${out}.html`)).toBe(false);
  });

  it('rejects an empty --emit list and writes nothing', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--emit', '', '--out', out]);
    expect(result.exitCode).toBe(1);
    expect(existsSync(`${out}.json`)).toBe(false);
  });

  it('accepts spaces around --emit names', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'r');
    const result = await runCli(['scan', file, '--emit', ' html , json ', '--out', out]);
    expect(result.exitCode).toBe(0);
    expect(existsSync(`${out}.html`)).toBe(true);
    expect(existsSync(`${out}.json`)).toBe(true);
    expect(existsSync(`${out}.csv`)).toBe(false);
  });
});

describe('input format detection (item 7)', () => {
  it('uses csv when --map is given, even if the body mentions Issue key', async () => {
    const csv =
      'Id,Subject,Description\n881,Help,"Pasted an Issue key from the portal; the patch fell off"\n';
    const { dir, file } = await tempFile('mapped.csv', csv);
    const result = await runCli([
      'scan',
      file,
      '--map',
      'id=Id,summary=Subject,text=Description',
      '--out',
      join(dir, 'r'),
      '--emit',
      'json',
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.out).toContain('Reviewed 1 ticket');
  });

  it('does not treat a body mention of Issue key as a Jira header', async () => {
    const { file } = await tempFile('notes.csv', 'Id,Subject,Description\n1,x,Issue key here\n');
    const result = await runCli(['scan', file]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('--map');
  });
});

describe('report ordering and text (items 8, 9, 10, 11, 12)', () => {
  it('orders equal scores by natural id order', () => {
    const text = [
      { source: 'description', text: 'The patch keeps falling off; patch fell off twice' },
    ];
    const report = scanTickets(
      [
        { id: 'X-10', segments: text },
        { id: 'X-2', segments: text },
      ],
      'x.csv',
    );
    expect(report.findings.map((f) => f.id)).toEqual(['X-2', 'X-10']);
  });

  it('uses singular nouns for one ticket and one complaint in HTML', () => {
    const html = renderHtml(
      scanTickets(
        [
          {
            id: 'A-1',
            segments: [
              { source: 'description', text: 'The patch keeps falling off; patch fell off twice' },
            ],
          },
        ],
        'one.csv',
      ),
    );
    expect(html).toContain(
      'Reviewed 1 ticket from one.csv · 1 possible missed complaint · 0 with harm signals',
    );
  });

  it('uses plural nouns for several tickets and zero complaints in HTML', () => {
    const html = renderHtml(
      scanTickets(
        [
          { id: 'B-1', segments: [{ source: 'description', text: 'Please send the invoice.' }] },
          { id: 'B-2', segments: [{ source: 'description', text: 'Please send the invoice.' }] },
        ],
        'two.csv',
      ),
    );
    expect(html).toContain(
      'Reviewed 2 tickets from two.csv · 0 possible missed complaints · 0 with harm signals',
    );
  });

  it('sets a Content-Security-Policy right after the charset', () => {
    const html = renderHtml(scanTickets(parseJiraCsv(jiraCsv), 'test.csv'));
    const csp =
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">";
    expect(html).toContain(csp);
    expect(html.indexOf(csp)).toBeGreaterThan(html.indexOf('<meta charset="utf-8">'));
  });

  it('writes the csv report with a UTF-8 byte order mark', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'report');
    await runCli(['scan', file, '--out', out]);
    const bytes = await readFile(`${out}.csv`);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('neutralises a formula that follows leading spaces', () => {
    expect(csvCell(' =HYPERLINK("x")')).toBe('"\' =HYPERLINK(""x"")"');
  });

  it('writes a summary that starts with = as neutralised text in the csv file', async () => {
    const { dir, file } = await tempFile('export.csv', jiraCsv);
    const out = join(dir, 'report');
    await runCli(['scan', file, '--out', out]);
    const csv = await readFile(`${out}.csv`, 'utf8');
    expect(csv).toContain('CORV-3,"\'=HYPERLINK(""http://x"")"');
  });
});
