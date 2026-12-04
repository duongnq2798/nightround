import { RULES_VERSION } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { DECISION_SUPPORT } from '../../../src/domain/copy';
import { parseUdiText, RULES_ONLY_NOTE, screenText } from '../../../src/services/actions/text';
import { actionDeps } from '../../action-helpers';

const UDI_TEXT =
  'UDI (01)09520000123451(10)2406A, customer also wrote Lot 2406A and +H123CRVPULSE020/$$70917BK';

describe('screenText (R7)', () => {
  it('screens with the rules only and says a person should still read the text', () => {
    const answer = screenText({
      text: 'Per the clinic, the cartridge leaked and the patient was admitted with DKA.',
    });
    expect(answer).toMatchObject({
      harmSignal: true,
      mode: 'rules-only',
      rulesVersion: RULES_VERSION,
    });
    expect(answer.verdict).not.toBe('unlikely');
    expect(answer.evidence[0]?.quote).toContain('admitted with DKA');
    expect(answer.note).toBe(`${RULES_ONLY_NOTE} ${DECISION_SUPPORT}`);
    expect(RULES_ONLY_NOTE).toBe(
      "Rules only, no LLM. Rules miss complaints told in plain words, so 'unlikely' is not a clearance: a person should read the text.",
    );
  });

  it('calls a how-to question unlikely, with no evidence', () => {
    expect(screenText({ text: 'How do I refill the cartridge?' })).toMatchObject({
      verdict: 'unlikely',
      howTo: true,
      evidence: [],
    });
  });

  it('takes no ports: it can neither call the LLM nor store anything', () => {
    expect(screenText.length).toBe(1);
  });
});

describe('parseUdiText (R7)', () => {
  it('parses GS1 and HIBCC with the lots, reading two-digit years against this year', () => {
    const f = actionDeps();
    const answer = parseUdiText({ text: UDI_TEXT }, f.deps);
    expect(answer.udis.map((u) => u.issuer)).toEqual(['GS1', 'HIBCC']);
    expect(answer.udis[0]).toMatchObject({
      di: '09520000123451',
      lot: '2406A',
      valid: true,
      errors: [],
    });
    expect(answer.lots).toEqual(['2406A', '0917B']);
    expect(answer.note).toContain(DECISION_SUPPORT);
  });

  it('keeps a UDI that fails its check, with the error', () => {
    const f = actionDeps();
    const [udi] = parseUdiText({ text: '(01)09520000123452(10)2406A' }, f.deps).udis;
    expect(udi).toMatchObject({ valid: false });
    expect(udi?.errors).toContain('GTIN check digit mismatch');
  });

  it('M1: says how many UDIs and lots a cut list left out', () => {
    const f = actionDeps();
    const text = Array.from(
      { length: 60 },
      (_, i) => `(01)09520000123451(10)L${String(i).padStart(3, '0')}`,
    ).join('\n');
    const answer = parseUdiText({ text }, f.deps);
    expect(answer.udis).toHaveLength(50);
    expect(answer.udisMore).toBe(10);
    expect(answer.lots).toHaveLength(50);
    expect(answer.lotsMore).toBe(10);
  });

  it('M1: 0 more reads as 0, never absent', () => {
    const f = actionDeps();
    const answer = parseUdiText({ text: UDI_TEXT }, f.deps);
    expect(answer.udisMore).toBe(0);
    expect(answer.lotsMore).toBe(0);
  });
});
