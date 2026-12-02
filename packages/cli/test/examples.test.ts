import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCli, tempFile } from './helpers.js';

const examples = new URL('../../../examples/', import.meta.url);

interface Report {
  total: number;
  flagged: number;
  withHarm: number;
  findings: { id: string }[];
}

async function scanned(sample: string, map?: string): Promise<Report> {
  const { dir } = await tempFile('unused.txt', '');
  const out = join(dir, 'report');
  const args = ['scan', fileURLToPath(new URL(sample, examples))];
  if (map) args.push('--format', 'csv', '--map', map);
  const result = await runCli([...args, '--out', out, '--emit', 'json']);
  expect(result).toMatchObject({ exitCode: 0, err: '' });
  return JSON.parse(await readFile(`${out}.json`, 'utf8')) as Report;
}

/** All three samples number their rows 1 to 6 in the last digit, so it names the same ticket. */
const rows = (report: Report) => report.findings.map((f) => f.id.slice(-1));

describe('the example exports (R12)', () => {
  it('scans the Jira sample to 6 tickets, 2 possible complaints, 1 with harm', async () => {
    expect(await scanned('jira-export-sample.csv')).toMatchObject({
      total: 6,
      flagged: 2,
      withHarm: 1,
    });
  });

  for (const vendor of ['zendesk', 'freshdesk']) {
    it(`scans the ${vendor} sample with its map to the Jira sample's result`, async () => {
      const map = (await readFile(new URL(`${vendor}/map.txt`, examples), 'utf8')).trim();
      expect(map.split('\n')).toHaveLength(1);
      const report = await scanned(`${vendor}/${vendor}-export-sample.csv`, map);
      const jira = await scanned('jira-export-sample.csv');
      expect(report).toMatchObject({ total: 6, flagged: 2, withHarm: 1 });
      expect(rows(report)).toEqual(rows(jira));
    });
  }
});
