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
