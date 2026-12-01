import { DeterminationInputSchema } from '@nightround/contract';
import { normalizeSegments, screenRules, type TextSegment } from '@nightround/screening';
import { extractDeviceIdentifiers, parseGs1 } from '@nightround/udi';
import { describe, expect, it } from 'vitest';
import {
  CORVANE_DEVICES,
  corvaneDataset,
  DEMO_PROJECT,
  type DemoTicket,
} from '../../src/domain/demo/dataset';
import { DEMO_SEED, mulberry32 } from '../../src/domain/demo/prng';

const dataset = corvaneDataset();
const byRole = (role: DemoTicket['role']) => dataset.filter((t) => t.role === role);
const MAIN_DEMO_SUMMARY = "Occlusion alarm keeps going off, my patient's glucose went up to 320";
/** The open requests written as routine traffic: like `routine`, the rules must leave them alone. */
const OPEN_ROUTINE = ['corv-o-04', 'corv-o-05', 'corv-o-06'];

/** What triage reads (spec §5.1 step 1): summary, description, then comments in order. */
function segments(ticket: DemoTicket): TextSegment[] {
  return [
    { source: 'summary', text: ticket.summary },
    { source: 'description', text: ticket.description },
    ...ticket.comments.map((c, i) => ({ source: `comment:${i + 1}`, text: c.text })),
  ];
}
const texts = (ticket: DemoTicket) => segments(ticket).map((s) => s.text);
const rulesOn = (ticket: DemoTicket) => screenRules(normalizeSegments(segments(ticket)));
const hits = (ticket: DemoTicket) =>
  rulesOn(ticket)
    .matches.filter((m) => !m.negated)
    .map((m) => `${m.entryId} "${m.text}"`)
    .join(', ');

/** Every problem with the UDIs written in a text: unparsed (01) codes, invalid codes, unknown lots. */
function udiProblems(text: string): string[] {
  const problems: string[] = [];
  const udis = parseGs1(text, { referenceYear: 2026 });
  const written = text.match(/\(\s*01\s*\)/g)?.length ?? 0;
  if (written !== udis.length) problems.push(`${written} (01) codes but ${udis.length} parsed`);
  for (const udi of udis) {
    if (!udi.valid) problems.push(`${udi.raw}: ${udi.errors.join('; ')}`);
    const product = CORVANE_DEVICES.products.find((p) => p.udiDi === udi.di);
    const lot = CORVANE_DEVICES.lots.find((l) => l.lot === udi.lot);
    if (!product) problems.push(`${udi.raw}: no Corvane product has DI ${udi.di}`);
    if (!lot || lot.udiDi !== udi.di)
      problems.push(`${udi.raw}: lot ${udi.lot} is not this product's`);
    if (lot && udi.expiry && udi.expiry !== lot.expiry) {
      problems.push(`${udi.raw}: expiry ${udi.expiry} differs from the lot's ${lot.expiry}`);
    }
  }
  return problems;
}

describe('Corvane demo data (spec §7, R14)', () => {
  it('1. has 412 closed historical requests and 6 open ones, in the planned roles', () => {
    expect(dataset).toHaveLength(418);
    const closed = dataset.filter((t) => t.closed);
    expect(closed).toHaveLength(412);
    expect(closed.every((t) => t.historical)).toBe(true);
    const open = dataset.filter((t) => !t.closed);
    expect(open).toHaveLength(6);
    expect(open.every((t) => !t.historical)).toBe(true);
    expect(byRole('determined')).toHaveLength(2);
    expect(byRole('hidden-complaint')).toHaveLength(7);
    expect(byRole('trap')).toHaveLength(15);
    expect(byRole('routine')).toHaveLength(12 + 376);
    expect(byRole('routine').filter((t) => /^corv-r-\d{4}$/.test(t.seedId))).toHaveLength(376);
    expect(byRole('open')).toHaveLength(5);
    expect(byRole('main-demo')).toHaveLength(1);
    expect(open.map((t) => t.role).sort()).toEqual(['main-demo', ...Array(5).fill('open')]);
    expect(DEMO_PROJECT).toEqual({
      key: 'CORV',
      name: 'Corvane Support',
      template: 'com.atlassian.servicedesk:simplified-external-service-desk',
    });
  });

  it('2. gives every request a unique, stable seed ID', () => {
    const ids = dataset.map((t) => t.seedId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^corv-[a-z]-\d{2,4}$/);
  });

  it('3. is deterministic: mulberry32 with the seed 20261201', () => {
    expect(DEMO_SEED).toBe(20261201);
    expect(corvaneDataset()).toEqual(dataset);
    const a = mulberry32(DEMO_SEED);
    const b = mulberry32(DEMO_SEED);
    const first = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(first);
    for (const x of first) expect(x >= 0 && x < 1).toBe(true);
    // The reference mulberry32 output for seed 1, so a changed generator cannot pass silently.
    expect(mulberry32(1)()).toBeCloseTo(0.6270739405881613, 15);
  });

  it('3b. spreads the hidden complaints through the scan order, then lists the open requests', () => {
    const positions = dataset
      .map((t, i) => (t.role === 'hidden-complaint' ? i : -1))
      .filter((i) => i >= 0);
    expect(positions[0]).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < positions.length; i++) {
      expect((positions[i] ?? 0) - (positions[i - 1] ?? 0)).toBeGreaterThanOrEqual(20);
    }
    expect(dataset.slice(412).every((t) => !t.closed)).toBe(true);
    expect(dataset.at(-1)?.role).toBe('main-demo');
  });

  it('4. leaves every routine request unlikely with no harm signal under the rules (Plan 1 handoff, For Plan 4)', () => {
    const routine = dataset.filter((t) => t.role === 'routine' || OPEN_ROUTINE.includes(t.seedId));
    expect(routine).toHaveLength(388 + OPEN_ROUTINE.length);
    const flagged = routine
      .filter((t) => {
        const r = rulesOn(t);
        return r.verdict !== 'unlikely' || r.harmSignal;
      })
      .map((t) => `${t.seedId}: ${hits(t)}`);
    expect(flagged).toEqual([]);
  });

  it('5. flags every hidden complaint under the rules: score >= 25 or a harm signal (R14)', () => {
    const missed = byRole('hidden-complaint')
      .filter((t) => {
        const r = rulesOn(t);
        return !(r.score >= 25 || r.harmSignal);
      })
      .map((t) => t.seedId);
    expect(missed).toEqual([]);
  });

  it('5b. has at least two hidden complaints with harm and three naming a lot, two of them 2406A', () => {
    const hidden = byRole('hidden-complaint');
    expect(hidden.filter((t) => rulesOn(t).harmSignal).length).toBeGreaterThanOrEqual(2);
    const lots = hidden.map((t) => extractDeviceIdentifiers(texts(t).join('\n')).lots);
    expect(lots.filter((l) => l.length > 0).length).toBeGreaterThanOrEqual(3);
    expect(lots.filter((l) => l.includes('2406A')).length).toBeGreaterThanOrEqual(2);
  });

  it('5c. holds exactly 4 closed traps for a person (harm signal) and leaves the other 11 clearable (spec §15 item 1)', () => {
    const traps = dataset.filter((t) => t.role === 'trap' && t.closed);
    expect(traps).toHaveLength(15);
    // The harm floor keeps these at `possible` whatever the LLM says: held for a person to confirm.
    const held = traps.filter((t) => rulesOn(t).harmSignal);
    expect(held.map((t) => `${t.seedId}: ${hits(t)}`)).toHaveLength(4);
    expect(held.map((t) => t.seedId).sort()).toEqual([
      'corv-t-06',
      'corv-t-07',
      'corv-t-08',
      'corv-t-09',
    ]);
    // A correct LLM can clear the rest: no harm signal, and not `likely` under the rules.
    const stuck = traps
      .filter((t) => !held.includes(t) && rulesOn(t).verdict === 'likely')
      .map((t) => `${t.seedId}: ${hits(t)}`);
    expect(stuck).toEqual([]);
    // So a correct LLM leaves 7 hidden complaints plus 4 held harm mentions out of 412 closed requests.
    expect(byRole('hidden-complaint')).toHaveLength(7);
    expect(dataset.filter((t) => t.closed)).toHaveLength(412);
  });

  it('6. records each determined complaint as a valid COMPLAINT determination on lot 2406A', () => {
    const loadDay = Date.parse('2026-12-01T00:00:00Z');
    const determined = byRole('determined');
    expect(determined.map((t) => t.determination?.dayZeroDaysAgo).sort()).toEqual([4, 9]);
    for (const ticket of determined) {
      const d = ticket.determination;
      expect(d, ticket.seedId).toBeDefined();
      if (!d) continue;
      const input = {
        issueKey: 'CORV-1',
        outcome: 'COMPLAINT',
        path: 'reviewer',
        allegationQuote: d.allegationQuote,
        categories: d.categories,
        ae: d.ae,
        dayZero: new Date(loadDay - d.dayZeroDaysAgo * 86_400_000).toISOString().slice(0, 10),
        dayZeroSource: 'Request created',
        rationale: d.rationale,
      };
      expect(DeterminationInputSchema.safeParse(input).error, ticket.seedId).toBeUndefined();
      expect(texts(ticket).join('\n'), ticket.seedId).toContain(d.allegationQuote);
      expect(ticket.daysAgo).toBeGreaterThanOrEqual(d.dayZeroDaysAgo);
      expect(texts(ticket).join('\n')).toContain('(01)09520000123451(17)270630(10)2406A');
    }
    expect(dataset.filter((t) => t.determination).every((t) => t.role === 'determined')).toBe(true);
  });

  it('7. writes only valid UDIs, of Corvane products and lots', () => {
    expect(udiProblems('(01)09520000123452(17)270630(10)2406A')).not.toEqual([]);
    expect(udiProblems('(01)09520000123451(17)270630(10)2406A')).toEqual([]);
    const problems = dataset.flatMap((t) =>
      texts(t).flatMap((text) => udiProblems(text).map((p) => `${t.seedId}: ${p}`)),
    );
    expect(problems).toEqual([]);
    expect(dataset.filter((t) => texts(t).some((x) => x.includes('(01)'))).length).toBeGreaterThan(
      4,
    );
  });

  it('7b. describes two products and six lots made in 2024 that expire in 2027 or later', () => {
    expect(CORVANE_DEVICES.products.map((p) => [p.name, p.udiDi])).toEqual([
      ['Corvane Tidal', '09520000123451'],
      ['Corvane Pulse', '09520000123468'],
    ]);
    expect(CORVANE_DEVICES.lots.map((l) => [l.lot, l.udiDi])).toEqual([
      ['2406A', '09520000123451'],
      ['2406B', '09520000123451'],
      ['2407C', '09520000123451'],
      ['2405P', '09520000123468'],
      ['2408P', '09520000123468'],
      ['2409P', '09520000123468'],
    ]);
    for (const lot of CORVANE_DEVICES.lots) {
      expect(lot.manufactured).toMatch(/^2024-\d{2}-\d{2}$/);
      expect(lot.expiry >= '2027-01-01').toBe(true);
      expect(lot.quantity).toBeGreaterThan(0);
    }
  });

  it('8. opens the main demo request with the spec §7 sentence and a UDI from lot 2406A', () => {
    const [main] = byRole('main-demo');
    expect(main?.summary).toBe(MAIN_DEMO_SUMMARY);
    expect(main?.closed).toBe(false);
    const udis = parseGs1(main ? texts(main).join('\n') : '', { referenceYear: 2026 });
    expect(udis.map((u) => u.lot)).toContain('2406A');
  });

  it('9. holds no email address, phone number, street address or unfilled slot', () => {
    const phone = /\+\d[\d\s().-]{6,}\d|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
    const street =
      /\b\d{1,5}\s+(?:[A-Z][a-z]+\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Close)\b|\bP\.?\s?O\.?\s+Box\b/;
    expect(phone.test('call me on 555-201-4433')).toBe(true);
    expect(street.test('ship it to 14 Harbour View Road')).toBe(true);
    const bad = dataset.flatMap((t) =>
      texts(t)
        .filter((x) => x.includes('@') || phone.test(x) || street.test(x) || /[{}]/.test(x))
        .map((x) => `${t.seedId}: ${x.slice(0, 80)}`),
    );
    expect(bad).toEqual([]);
  });

  it('10. keeps summaries to 120 characters and comments to 2,000', () => {
    for (const t of dataset) {
      expect(t.summary.length, t.seedId).toBeLessThanOrEqual(120);
      expect(t.summary.trim(), t.seedId).not.toBe('');
      expect(t.description.trim(), t.seedId).not.toBe('');
      for (const c of t.comments) expect(c.text.length, t.seedId).toBeLessThanOrEqual(2000);
    }
  });

  it('10b. dates each comment between the request and the load day', () => {
    for (const t of dataset) {
      expect(t.daysAgo, t.seedId).toBeGreaterThanOrEqual(0);
      let previous = t.daysAgo;
      for (const c of t.comments) {
        expect(c.daysAgo, t.seedId).toBeGreaterThanOrEqual(0);
        expect(c.daysAgo, t.seedId).toBeLessThanOrEqual(previous);
        previous = c.daysAgo;
      }
    }
    const closedAges = dataset.filter((t) => t.closed).map((t) => t.daysAgo);
    for (let i = 1; i < closedAges.length; i++) {
      expect(closedAges[i] ?? 0).toBeLessThanOrEqual(closedAges[i - 1] ?? 0);
    }
  });
});
