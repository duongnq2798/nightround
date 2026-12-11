// Picks the demo's four samples from the public Corvane fixture, by the spec's rule, and writes
// src/demo/samples.json. Usage: npm run samples -w @nightround/site (after `npm run build`, so
// @nightround/screening resolves). test/samples.test.ts pins the result.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { screenRules } from '@nightround/screening';
import fixture from '../../forge/fixtures/corvane/hand-written.json' with { type: 'json' };

export interface FixtureTicket {
  seedId: string;
  role: string;
  summary: string;
  description: string;
}

export interface Sample {
  seedId: string;
  label: string;
  caption: string;
  summary: string;
  description: string;
}

export const HOWTO_SUMMARY = 'How do I make the Tidal alarm quieter at night?';
export const ROUTINE_SUMMARY = 'Charged for a box I cancelled';

const rulesVerdict = (t: FixtureTicket) =>
  screenRules([
    { source: 'summary', text: t.summary },
    { source: 'description', text: t.description },
  ]).verdict;

const toSample = (t: FixtureTicket, label: string, caption: string): Sample => ({
  seedId: t.seedId,
  label,
  caption,
  summary: t.summary,
  description: t.description,
});

export function pickSamples(tickets: readonly FixtureTicket[]): Sample[] {
  const find = (what: string, test: (t: FixtureTicket) => boolean): FixtureTicket => {
    const ticket = tickets.find(test);
    if (!ticket) throw new Error(`the fixture has no ${what}`);
    return ticket;
  };
  const main = find('main-demo ticket', (t) => t.role === 'main-demo');
  const howTo = find(
    `hidden complaint "${HOWTO_SUMMARY}"`,
    (t) => t.role === 'hidden-complaint' && t.summary === HOWTO_SUMMARY,
  );
  const routine = find(
    `routine request "${ROUTINE_SUMMARY}"`,
    (t) => t.role === 'routine' && t.summary === ROUTINE_SUMMARY,
  );
  const unsure = tickets.find((t) => t.role === 'hidden-complaint' && rulesVerdict(t) !== 'likely');
  const fourth = unsure
    ? toSample(unsure, 'Rules unsure', 'A hidden complaint the rules alone rate below likely.')
    : toSample(
        find('trap ticket', (t) => t.role === 'trap'),
        'Trap',
        'A trap: device words, but no complaint.',
      );
  return [
    toSample(main, 'Demo complaint', 'The demo complaint, with its device label.'),
    toSample(howTo, 'How-to question', 'A complaint phrased as a how-to question.'),
    toSample(routine, 'Routine request', 'A routine billing request.'),
    fourth,
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL('../src/demo/samples.json', import.meta.url));
  writeFileSync(out, `${JSON.stringify(pickSamples(fixture), null, 2)}\n`);
  console.log(`pick-samples: wrote ${out}`);
}
