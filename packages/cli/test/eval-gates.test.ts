import { describe, expect, it } from 'vitest';
import { runCli, tempFile } from './helpers.js';

const complaint = (id: string, text: string) => ({
  id,
  label: 'complaint',
  harm: false,
  scenario: 'leak',
  segments: [{ source: 'description', text }],
});
const notComplaint = (id: string, text: string) => ({
  id,
  label: 'not_complaint',
  harm: false,
  scenario: 'invoice',
  segments: [{ source: 'description', text }],
});

// Recall 50% (1 of 2 complaints flagged), false alarm rate 0% (0 of 1).
const mixed = JSON.stringify([
  complaint('c1', 'It leaked.'),
  complaint('c2', 'Something feels off.'),
  notComplaint('n1', 'Invoice please.'),
]);
// Recall 100% (1 of 1), no not_complaint cases so the false alarm rate is null.
const complaintsOnly = JSON.stringify([complaint('c1', 'It leaked.')]);
// No complaint cases so recall is null; the one not_complaint is flagged, so the false alarm rate is 100%.
const flaggedNotComplaintOnly = JSON.stringify([notComplaint('n1', 'It leaked.')]);

describe('gate values', () => {
  for (const flag of ['--min-recall', '--max-false-alarm']) {
    it.each(['abc', '85%', '', '25', '-0.1'])(
      `rejects ${flag} %j with exit 1 and a clear message`,
      async (value) => {
        const { file } = await tempFile('cases.json', mixed);
        const { exitCode, err, out } = await runCli(['eval', file, flag, value]);
        expect(exitCode).toBe(1);
        expect(err).toContain('must be a number from 0 to 1');
        expect(out).toBe('');
      },
    );
  }

  it('accepts 0.85 for --min-recall', async () => {
    const { file } = await tempFile('cases.json', complaintsOnly);
    const { exitCode, err, out } = await runCli(['eval', file, '--min-recall', '0.85']);
    expect(exitCode).toBe(0);
    expect(err).toBe('');
    expect(out).toContain('Recall 100.0% (1/1)');
  });
});

describe('gate outcomes', () => {
  it('fails --max-false-alarm when the rate is above the threshold', async () => {
    const { file } = await tempFile('cases.json', flaggedNotComplaintOnly);
    const { exitCode, err } = await runCli(['eval', file, '--max-false-alarm', '0.25']);
    expect(exitCode).toBe(1);
    expect(err).toContain('False alarm rate 100.0% is above 25.0%');
  });

  it('passes --max-false-alarm when the rate is within the threshold', async () => {
    const { file } = await tempFile('cases.json', mixed);
    const { exitCode, err } = await runCli(['eval', file, '--max-false-alarm', '0.25']);
    expect(exitCode).toBe(0);
    expect(err).toBe('');
  });

  it('gives exit 0 with empty stderr when --min-recall passes', async () => {
    const { file } = await tempFile('cases.json', complaintsOnly);
    const { exitCode, err } = await runCli(['eval', file, '--min-recall', '0.5']);
    expect(exitCode).toBe(0);
    expect(err).toBe('');
  });

  it('fails --max-false-alarm when there are no not_complaint cases to measure', async () => {
    const { file } = await tempFile('cases.json', complaintsOnly);
    const { exitCode, err } = await runCli(['eval', file, '--max-false-alarm', '0.25']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Cannot check --max-false-alarm: no not_complaint cases to measure');
  });

  it('fails --min-recall when there are no complaint cases to measure', async () => {
    const { file } = await tempFile(
      'cases.json',
      JSON.stringify([notComplaint('n1', 'Invoice please.')]),
    );
    const { exitCode, err } = await runCli(['eval', file, '--min-recall', '0.5']);
    expect(exitCode).toBe(1);
    expect(err).toContain('Cannot check --min-recall: no complaint cases to measure');
  });

  it('does not gate on a null metric when no gate is set', async () => {
    const { file } = await tempFile('cases.json', complaintsOnly);
    const { exitCode, err } = await runCli(['eval', file]);
    expect(exitCode).toBe(0);
    expect(err).toBe('');
  });
});
