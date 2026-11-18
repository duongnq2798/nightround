import { screenRules } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const run = (text: string) => screenRules([{ source: 'description', text }]);

describe('screenRules', () => {
  it('rates a device failure with harm as likely', () => {
    const r = run('The cartridge leaked and my patient was admitted with DKA.');
    expect(r).toMatchObject({ verdict: 'likely', harmSignal: true, categories: ['performance'] });
    expect(r.score).toBe(65);
  });

  it('keeps how-to phrasing from hiding a complaint', () => {
    const r = run('How do I silence the occlusion alarm? It keeps going off every hour.');
    expect(r.howTo).toBe(true);
    expect(r.verdict).toBe('likely');
    expect(r.categories).toEqual(['reliability', 'performance']);
  });

  it('rates a single deficiency as possible', () => {
    expect(run('My patch falls off after one day.').verdict).toBe('possible');
  });

  it('rates harm alone as possible', () => {
    const r = run('Patient was hospitalized for unrelated knee surgery; pause the subscription.');
    expect(r).toMatchObject({ verdict: 'possible', harmSignal: true, categories: [] });
  });

  it('ignores negated terms', () => {
    expect(run('No leaks or alarms so far, everything works.').verdict).toBe('unlikely');
  });

  it('rates routine requests as unlikely', () => {
    expect(run('Please send a copy of invoice INV-2291 for October.')).toMatchObject({
      verdict: 'unlikely',
      score: 0,
    });
  });

  it('caps the score at 100', () => {
    const r = run(
      'Cracked housing, cartridge leaked, burn on my hand, alarm did not sound, screen unreadable, battery died within a day, label mismatch lot, ER visit.',
    );
    expect(r.score).toBe(100);
  });

  it('handles empty input', () => {
    expect(screenRules([])).toMatchObject({ verdict: 'unlikely', score: 0, matches: [] });
  });

  it('finds a complaint at the end of a very long ticket', () => {
    const filler = 'Routine question about shipping and invoices. '.repeat(160);
    const r = screenRules([
      { source: 'description', text: filler },
      { source: 'comment:9', text: 'Update: the cartridge leaked again.' },
    ]);
    expect(r.verdict).toBe('possible');
    expect(r.matches.some((m) => m.source === 'comment:9')).toBe(true);
  });
});

describe('screenRules: device phrasing, overlaps and negated harm', () => {
  it.each([
    'The battery died after two days.',
    'My pump died overnight.',
    'Fatal error E-12 shown on the pump display.',
    'the sensor wire wound around the cable',
    'Please send the surgical tape catalog.',
  ])('does not raise harm for device or catalogue phrasing: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('rates a pump that died overnight as a reliability complaint', () => {
    expect(run('My pump died overnight.')).toMatchObject({
      verdict: 'possible',
      categories: ['reliability'],
    });
  });

  it('rates a battery that died as a durability complaint', () => {
    expect(run('The battery died after two days.')).toMatchObject({
      verdict: 'possible',
      categories: ['durability'],
    });
  });

  it.each([
    'The patient died two days later.',
    'Her father passed away.',
    'He needed surgery to remove it.',
    'She had an infected wound.',
    'It required surgical removal of the cannula.',
    "The patient's death was reported.",
  ])('keeps harm for patient outcomes: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it('counts overlapping matches once but keeps every match', () => {
    const r = run('The pump keeps crashing.');
    expect(r).toMatchObject({ score: 25, categories: ['reliability'] });
    expect(r.matches.map((m) => m.entryId).sort()).toEqual(['r.crash', 'r.keeps']);
  });

  it.each([
    ['The cartridge leaked.', 25],
    ['The cartridge leaked and the sensor failed.', 30],
    ['The cartridge leaked, the sensor failed, and the pump clogged.', 35],
    ['The cartridge leaked, the sensor failed, the pump clogged, and the alarm did not sound.', 35],
  ])('steps the performance score by distinct matches: %s', (text, score) => {
    expect(run(text).score).toBe(score);
  });

  it('does not count a negated harm term', () => {
    expect(run('The patient was not hospitalized.')).toMatchObject({
      harmSignal: false,
      verdict: 'unlikely',
    });
  });
});
