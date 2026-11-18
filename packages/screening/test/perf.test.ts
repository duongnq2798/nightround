import { screenRules } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

describe('performance', () => {
  it('screens 5,000 tickets of about 600 characters in under 10 seconds', () => {
    const text =
      'Hello team, we ordered cartridges last week and the invoice shows the wrong address. ' +
      'Could you also confirm the training date for our new nurses? Thanks, the clinic. '.repeat(4);
    const started = performance.now();
    for (let i = 0; i < 5000; i++) screenRules([{ source: 'description', text: `${i} ${text}` }]);
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  // Each input repeats the words a pattern's repeated group or bounded window can take, with no match.
  it.each([
    ['r.blank-screen', 'the screen is was went '.repeat(2500)],
    ['h.rescue-drug', 'we gave him a the IV dextrose through '.repeat(1400)],
    ['q.bent', 'the cannula needle catheter was is '.repeat(1500)],
    ['d.latch', 'door clip lid cover latch '.repeat(2000)],
    ['h.low-glucose', 'fingerstick # 12 finger prick model 345 sugar 20 times '.repeat(900)],
    ['h.high-glucose', 'he has been was went into the hundreds '.repeat(1300)],
    ['id.mismatch', 'lot number expiry carton '.repeat(2000)],
    ['r.power-off', 'keep the pump the unit powered off later '.repeat(1300)],
    ['p.leak', 'pod site patch insulin does insulin smell like '.repeat(1100)],
    ['p.leak place window', 'pod site why patch cannula adhesive what '.repeat(1200)],
    ['h.hospital', 'admitted to droppinging nursing king '.repeat(1350)],
    ['h.er', 'called the rang by taken by EMSA ED loading '.repeat(1100)],
    ['r.step-failed account', 'account portal license activation sync '.repeat(1250)],
    ['r.power-off question words', 'does the pump will it shut off, no '.repeat(1400)],
    ['r.step-failed', 'two pairing got an activation keep getting '.repeat(1100)],
  ])('screens about 50,000 adversarial characters for %s in under a second', (_id, text) => {
    const started = performance.now();
    screenRules([{ source: 'description', text }]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
