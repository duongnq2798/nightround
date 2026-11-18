import { type LexiconEntry, screenRules } from '@nightround/screening';
import { describe, expect, it } from 'vitest';

const run = (text: string) => screenRules([{ source: 'description', text }]);
/** Ids of the entries that matched and were not negated. */
const counted = (text: string) =>
  run(text)
    .matches.filter((m) => !m.negated)
    .map((m) => m.entryId);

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

describe('screenRules: patient deaths, surgical harm and device plurals', () => {
  it.each([
    'The patient on the pump has died.',
    'The patient wearing the pump died.',
    'the patient who uses the pump died overnight',
    'A user of the device died.',
    'The patient in the care unit died.',
    'The patient using the app died.',
    'The patient with the phone died.',
  ])('keeps harm when a patient dies with a device mentioned: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    "The patient's pump died.",
    'The battery in the pump died.',
    'The patient said the pump died.',
  ])('does not raise harm when the device, not a person, died: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'My son died.',
    'He died.',
    'She died last night.',
    'The patient unfortunately died.',
    'Mr Smith has died.',
    'The patient was found dead.',
  ])('keeps harm for a bare death: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'The cannula had to be surgically removed.',
    'The infusion set was surgically removed from her thigh.',
    'She needed a surgical correction.',
    'He required surgical treatment for the infection.',
    'Surgical site infection after the implant.',
    'Emergency surgical extraction of the broken tip.',
  ])('keeps harm for surgical treatment: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it('rates plural batteries that died as a durability complaint', () => {
    expect(run('The batteries died.')).toMatchObject({
      harmSignal: false,
      verdict: 'possible',
      categories: ['durability'],
    });
  });

  it.each(['All three pumps died.', 'Both sensors died within a week.'])(
    'does not raise harm for plural devices that died: %s',
    (text) => {
      expect(run(text)).toMatchObject({ harmSignal: false, categories: ['reliability'] });
    },
  );

  it('rates an app that died as a reliability complaint', () => {
    expect(run('The app died.')).toMatchObject({
      verdict: 'possible',
      categories: ['reliability'],
    });
  });

  it('counts two matches that share a start once and keeps both in matches', () => {
    const lexicon: LexiconEntry[] = [
      { id: 'x.short', kind: 'performance', pattern: /\bpump\b/gi },
      { id: 'x.long', kind: 'performance', pattern: /\bpump\s+failed\b/gi },
    ];
    const r = screenRules([{ source: 'description', text: 'The pump failed.' }], lexicon);
    expect(r.score).toBe(25);
    expect(r.matches.map((m) => m.entryId).sort()).toEqual(['x.long', 'x.short']);
  });

  it('keeps the longest of matches that share a start', () => {
    const lexicon: LexiconEntry[] = [
      { id: 'x.short', kind: 'performance', pattern: /\bpump\b/gi },
      { id: 'x.long', kind: 'performance', pattern: /\bpump\s+failed\b/gi },
      { id: 'x.next', kind: 'performance', pattern: /\bfailed\s+to\s+deliver\b/gi },
    ];
    const r = screenRules(
      [{ source: 'description', text: 'The pump failed to deliver.' }],
      lexicon,
    );
    expect(r.score).toBe(25);
  });
});

describe('screenRules: wider person, surgical and found-dead phrasings', () => {
  it.each([
    'My brother who uses the pump died.',
    'My sister on the pump died.',
    'My grandmother on the pump died.',
    'My grandfather who wears the pump died.',
    'The customer using the pump died.',
    'Three people using the pump died.',
    'The children on the pumps died.',
    'My 12-year-old on the pump died.',
    'The infant wearing the sensor died.',
    'The toddler on the pump died.',
    'A teenager on the pump died.',
    'The adult using the pump died.',
    'Our friend who uses the pump died.',
    'Someone using the device died.',
    'The patient connected to the pump died.',
    'The patient attached to the pump died.',
    'The patient hooked up to the pump died.',
  ])('keeps harm when a person dies with a device mentioned: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    "The patient's pump died.",
    'The battery in the pump died.',
    'The patient said the pump died.',
    'The customer said the pump died.',
    'My pump died overnight.',
  ])('does not raise harm when the device, not a person, died: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'The tip had to be removed surgically.',
    'The device was explanted surgically.',
    'He had to have it surgically taken out.',
    'She needed surgical debridement.',
    'Required surgical drainage of the abscess.',
    'Surgical complications after the implant.',
    'Post-surgical infection.',
    'She had a surgical emergency.',
  ])('keeps harm for surgical treatment: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'Please send the surgical tape catalog.',
    'We need surgical gloves.',
    'The surgical team called about billing.',
  ])('does not raise harm for a surgical supply or contact: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('keeps harm when a patient is found dead', () => {
    expect(run('The patient was found dead.').harmSignal).toBe(true);
  });

  it.each([
    'The pump was found dead on arrival.',
    'We found dead pixels on the screen.',
    'The battery was found dead after two days.',
  ])('does not raise harm for a device or part found dead: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('rates a battery found dead as a possible durability complaint', () => {
    expect(run('The battery was found dead after two days.')).toMatchObject({
      verdict: 'possible',
      categories: ['durability'],
    });
  });

  it.each([
    'The pumps have died.',
    'All three pumps have died.',
    'Both sensors have died within a week.',
  ])('does not raise harm for plural devices that have died: %s', (text) => {
    const r = run(text);
    expect(r.harmSignal).toBe(false);
    expect(r.categories).toContain('reliability');
  });
});

describe('screenRules: person found dead with a device mentioned, and aged devices', () => {
  it.each([
    'The patient on the pump was found dead.',
    'My son on the pump was found dead.',
    'The infant wearing the sensor was found dead.',
    'Three people using the pumps were found dead.',
    'The customer with the pump was found dead.',
    'The patient was found dead.',
  ])('keeps harm when a person is found dead with a device mentioned: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'The pump was found dead on arrival.',
    'We found dead pixels on the screen.',
    'The battery was found dead after two days.',
    'The customer with the pump found dead pixels on the screen.',
  ])('does not raise harm for a device or part found dead: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('still rates a battery found dead as a possible durability complaint', () => {
    expect(run('The battery was found dead after two days.')).toMatchObject({
      verdict: 'possible',
      categories: ['durability'],
    });
  });

  it.each([
    'My 2-year-old pump with a new battery died.',
    'My 3-year-old pump with a new cartridge died.',
  ])('does not read a device age as a child when the device died: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('keeps harm when a child on a device dies', () => {
    expect(run('My 12-year-old on the pump died.').harmSignal).toBe(true);
  });

  it('treats a cartridge as a device noun, but keeps a person linked to it', () => {
    expect(run('The cartridge died.').harmSignal).toBe(false);
    expect(run('The patient on the pump with the cartridge died.').harmSignal).toBe(true);
  });
});

describe('screenRules: generic malfunction phrasing', () => {
  it.each([
    'My pump is not working.',
    "The pump isn't working properly.",
    "The device doesn't work.",
    'The device does not work anymore.',
    'The pump no longer works.',
    'The pump is broken.',
    "It's not working.",
  ])('flags a device that does not work: %s', (text) => {
    expect(run(text).verdict).not.toBe('unlikely');
  });

  it.each([
    "The coupon code doesn't work on your website.",
    'My login is not working.',
    'The pump is working fine.',
    "Your website isn't working.",
  ])('leaves non-device or working phrasing unflagged: %s', (text) => {
    expect(run(text).verdict).toBe('unlikely');
  });
});

describe('screenRules: burn and shock injuries', () => {
  it.each([
    'The pump gave me an electric shock.',
    'I was shocked by the charger.',
    'I got a burn from the pump.',
    'He suffered burns.',
    'The charger shocked me.',
    'She has a second-degree burn where the pump sits.',
    'I got burned by the charger.',
    'I received an electric shock from the cable.',
    'I keep getting shocks from my pump.',
    'It gave me an electric shock when I plugged it in.',
  ])('raises harm for a burn or shock injury: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'I was shocked by the price of the cartridges.',
    'It shocked me how expensive the refills are.',
    'I was shocked to see the invoice.',
    'The battery burns out in a day.',
    'How do I burn the logs to a CD for support?',
    'The screen has burn-in.',
    'The pump has burn marks on the case.',
    'I was burned out after a long shift.',
    'Is there a risk of electric shock in the shower?',
  ])('does not raise harm for figurative or technical burn and shock: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'I was shocked by the price of the cartridges.',
    'It shocked me how expensive the refills are.',
    'I was shocked to see the invoice.',
    'I was shocked by the unit price.',
  ])('leaves surprise at a price or an invoice unflagged: %s', (text) => {
    expect(run(text).verdict).toBe('unlikely');
  });

  it('rates a device shock as a likely safety complaint with harm', () => {
    expect(run('The charger shocked me.')).toMatchObject({
      verdict: 'likely',
      harmSignal: true,
      categories: ['safety'],
    });
  });
});

describe('screenRules: high glucose, counts and model numbers', () => {
  it('leaves a test strip order with a count unflagged', () => {
    expect(run('Please send 2 boxes of glucose test strips, 300 count.').verdict).toBe('unlikely');
  });

  it('does not read a meter model number as a glucose value', () => {
    expect(run('My glucose meter model 450 will not pair with the app.').harmSignal).toBe(false);
  });

  it.each(['my glucose was 340', 'BG 450 mg/dL this morning'])(
    'keeps harm for a high glucose value: %s',
    (text) => {
      expect(run(text).harmSignal).toBe(true);
    },
  );
});

describe('screenRules: telegraphic and "no longer" not-working phrasing', () => {
  it.each([
    'Pump not working',
    'Pump not working properly since this morning',
    'The pump is no longer working.',
    'Sensor stopped working.',
  ])('flags a device that is not working: %s', (text) => {
    expect(run(text).verdict).not.toBe('unlikely');
  });

  it.each([
    'The pump is not broken.',
    'Is the pump working? Yes, the pump works fine.',
    'Your website not working is annoying.',
  ])('leaves a working device or a non-device unflagged: %s', (text) => {
    expect(run(text).verdict).toBe('unlikely');
  });
});

describe('screenRules: "is broken" needs a device subject', () => {
  it.each(['The pump is broken.', 'The pump is damaged.', "It's broken."])(
    'flags a broken or damaged device: %s',
    (text) => {
      expect(run(text)).toMatchObject({ categories: ['quality'] });
    },
  );

  it.each([
    'My order is broken into two shipments.',
    'Your website is broken.',
    'The invoice link is broken.',
  ])('leaves a non-device "is broken" unflagged: %s', (text) => {
    expect(run(text).verdict).toBe('unlikely');
  });
});

describe('screenRules: low glucose and marked model numbers', () => {
  it.each([
    'My glucose meter model: 450 will not pair with the app.',
    'My glucose meter model 45 will not pair with the app.',
    'My glucose meter ref: 45 will not pair with the app.',
    'Please send 2 boxes of glucose test strips, 50 count.',
  ])('does not read a count or a model number as a glucose value: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it('leaves a low-count test strip order unflagged', () => {
    expect(run('Please send 2 boxes of glucose test strips, 50 count.').verdict).toBe('unlikely');
  });

  it.each(['My blood sugar dropped to 45 overnight.', 'BG 38 this morning'])(
    'keeps harm for a low glucose value: %s',
    (text) => {
      expect(run(text).harmSignal).toBe(true);
    },
  );
});

describe('screenRules: shocked by a compound price noun', () => {
  it.each([
    'I was shocked by the battery replacement cost.',
    'I was shocked by the sensor subscription price.',
    'I was shocked by the charger cable price.',
  ])('does not raise harm for surprise at a price: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'I was shocked by the charger.',
    'I was shocked by the charger while it was plugged in.',
  ])('keeps harm for a shock from a device: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });
});

describe('screenRules: figurative burn', () => {
  it.each([
    'We have a burn rate problem with supplies.',
    'Do you have burn cream in the kit?',
    'I got burned by the price increase.',
    'I got burned by my previous vendor.',
  ])('does not raise harm for a figurative or product burn: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'I got burned by the pump.',
    'I got burned when the charger overheated.',
    'I got a burn from the pump.',
    'He suffered burns.',
    'She has a second-degree burn where the pump sits.',
  ])('keeps harm for a burn injury: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });
});

describe('screenRules: the price window stops at a clause boundary', () => {
  it.each([
    'I was shocked by the charger when I charge my phone.',
    'I got shocked by the pump when I charge it.',
    'I was shocked by the cable while I charge the device.',
    'I got shocked by the pump and the fee was high.',
    'I was shocked by the charger and the price.',
  ])('keeps harm when a price word sits in the next clause: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'I was shocked by the battery replacement cost.',
    'I was shocked by the sensor subscription price.',
    'I was shocked by the charger cable price.',
  ])('still reads a price noun in the same phrase as surprise: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });
});

describe('screenRules: a burn in, down or through a body part', () => {
  it.each([
    'I have a burn in my arm from the pump.',
    'I got a burn in my hand.',
    'I got a burn down my leg.',
    'I got a burn through the glove.',
  ])('keeps harm when a possessive or article follows: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'We have a burn rate problem with supplies.',
    'Do you have burn cream in the kit?',
    'The old monitor has burn in on the screen.',
  ])('still reads a figurative or product burn as no harm: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });
});

describe('screenRules: "got burned by" a device price', () => {
  it.each([
    'I got burned by the charger cable price.',
    'I got burned by the battery replacement cost.',
    "I got burned by the pump's price.",
  ])('does not raise harm for a price after the device: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });

  it.each([
    'I got burned by the pump.',
    'I got burned by the charger when I charge my phone.',
    "I got burned by the charger's plug.",
  ])('keeps harm for a burn from a device: %s', (text) => {
    expect(run(text).harmSignal).toBe(true);
  });
});

describe('screenRules: emergency care words', () => {
  it.each([
    ['She was taken to the ED by her husband that night.', 'h.er'],
    ['They kept him in the ED for six hours.', 'h.er'],
    ['Second ED visit this month for the same thing.', 'h.er'],
    ['EMS arrived and took him in.', 'h.er'],
    ['The doctor admitted her to the ward overnight.', 'h.hospital'],
    ['He was admitted for two nights of observation.', 'h.hospital'],
    ['We called EMS when she would not wake up.', 'h.er'],
    ["He was taken by EMS to St Mary's that night.", 'h.er'],
    ['pt unresponsive, EMS called, transported', 'h.er'],
    ['EMS called to the house at 3am.', 'h.er'],
    ['We drove him to the ED at midnight.', 'h.er'],
    ["They admitted her to the children's ward.", 'h.hospital'],
    ["They admitted him to King's College Hospital overnight.", 'h.hospital'],
    ['Pt admitted to Kettering General overnight.', 'h.hospital'],
    ['They admitted her to Reading Hospital last night.', 'h.hospital'],
  ])('raises harm for emergency or inpatient care: %s', (text, entryId) => {
    expect(counted(text)).toContain(entryId);
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'I admit I forgot to charge it.',
    'He admitted that he forgot to charge it.',
    'Please edit the address on the credit note.',
    'Please forward this to Ed in biomed.',
    'Please send the EMSA paperwork.',
    'The ED nurse said the pump looked fine.',
    'Our ED would like to order 12 more administration sets.',
    'Please ship the replacement sets to our ED by Friday.',
    'Please ship the replacement via EMS.',
    'Our EMS agency would like a quote for 20 pumps.',
    'EMS called to confirm the delivery window.',
    'Deliver the pumps to the ED loading dock.',
    'Leave the box at the ED reception desk.',
    'He admitted to dropping the pump in the bath.',
    'My son admitted to skipping his bolus.',
  ])(
    'does not raise harm for an admission of fault, a department or a lookalike word: %s',
    (text) => {
      expect(run(text).harmSignal).toBe(false);
    },
  );
});

describe('screenRules: rescue drugs', () => {
  it.each([
    'We had to give her glucagon at three in the morning.',
    'Narcan was administered at the scene.',
    'Pt unresponsive, naloxone x2, breathing improved.',
    'The crew gave him IV dextrose in the kitchen.',
    'She was given a shot of glucagon by her teacher.',
    'D50 given by the medics on arrival.',
    'Her daughter was given glucagon by a neighbour after she collapsed.',
    'We gave him a glucagon injection before help arrived.',
    'I needed to give him glucagon twice last night.',
    'Mum gave him glucagon from the spare kit in his bag.',
  ])('raises harm when a rescue drug is given: %s', (text) => {
    expect(counted(text)).toContain('h.rescue-drug');
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'We received the glucagon kits you sent, thank you.',
    'Our school nurse needs to learn how to give glucagon before Monday.',
    'We administered dextrose 5% through the Pulse overnight per the order.',
    'We gave her dextrose through the pump overnight as ordered.',
    'Dextrose was given through the line as ordered.',
    'The school was given glucagon training by our diabetes educator.',
    'The pharmacy gave her glucagon refills for summer camp.',
    'Our clinic was given a glucagon kit for the front desk.',
    'The rep gave me glucagon samples for the clinic fridge.',
    'The pharmacy gave us glucagon spares for the school bag.',
    'Can you show my grandmother how to give him glucagon if he ever goes low?',
    'The nurse will teach us to give her glucagon at the next visit.',
  ])('does not raise harm for a drug received, taught or run as an infusion: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });
});

describe('screenRules: ketones', () => {
  it.each([
    'By midnight the strip showed large ketones.',
    'He woke up with ketones and a headache.',
    'Ketones were high by the morning.',
    'BG HI, ketones +, vomiting.',
  ])('raises harm for ketones that were found: %s', (text) => {
    expect(counted(text)).toContain('h.ketones');
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'What should I do if I have ketones while wearing the pod?',
    'Should I check ketones when I am sick?',
    'Please send a box of ketone strips.',
    'There were no ketones at all.',
  ])('does not raise harm for a ketone question, a supply or a negative test: %s', (text) => {
    expect(run(text).harmSignal).toBe(false);
  });
});

describe('screenRules: glucose values after a fingerstick or as a range', () => {
  it.each([
    ['The fingerstick said 48, so I had some juice.', 'h.low-glucose'],
    ['Her finger prick came back at 52 before bed.', 'h.low-glucose'],
    ['A finger-stick check read 415.', 'h.high-glucose'],
    ['His blood sugar stayed in the 300s all night.', 'h.high-glucose'],
    ['She was running in the high 200s after lunch.', 'h.high-glucose'],
    ["I've been stuck in the 300s since the new pod.", 'h.high-glucose'],
    ['Her sugar falls to 45 each day before dinner.', 'h.low-glucose'],
    ['My blood sugar dropped to 38 on 3 May.', 'h.low-glucose'],
    ['BG 45 may be sensor lag, but he was shaky.', 'h.low-glucose'],
    ['BG 22 may be a meter error, but she was confused.', 'h.low-glucose'],
    ['Finger prick with lancets read 44.', 'h.low-glucose'],
    ['Glucose meter read 41 this morning.', 'h.low-glucose'],
    ['BG 41 and the $30 strips are useless.', 'h.low-glucose'],
    ["I'm running in the 300s since this morning.", 'h.high-glucose'],
    ["They're sitting in the 300s after every meal.", 'h.high-glucose'],
    ['His sugar was 45 at 10:30 last night.', 'h.low-glucose'],
  ])('raises harm for an abnormal glucose value: %s', (text, entryId) => {
    expect(counted(text)).toContain(entryId);
    expect(run(text).harmSignal).toBe(true);
  });

  it.each([
    'Please send fingerstick lancets, 50 count.',
    'My fingerstick meter model 45 will not pair.',
    'The fingerstick reading was 112, right where it should be.',
    'Shipping costs went up into the 200s this year, can you check our contract rate?',
    'I do fingersticks 10 times a day, can I get more strips on my plan?',
    "I've done finger pricks for 15 years, so the sensor is a big change.",
    'I test my blood sugar 12 times a week.',
    'I check my sugar 10 times every day.',
    'The fingerstick lancets I ordered on 12 April still have not arrived.',
    'Blood sugar log for March 15 is attached.',
    'The blood sugar printout dated 28 June is attached.',
    'My fingerstick meter bought 12/03/2025 needs a new battery.',
    'Blood sugar check at 10:30 like the nurse said.',
    'The glucose meter I got on 12.03.2025 works fine.',
    'Please send the glucose strips for 14 March delivery.',
    'My blood sugar log from 14 March is attached.',
    'Please send finger prick lancets, 33-gauge.',
    'Finger prick lancets 30 gauge, two boxes please.',
    'Sugar checks hurt less with 33-gauge lancets.',
    'My glucose meter cost $45 at the pharmacy.',
    'The blood sugar app costs 30 dollars a month.',
    "I'm running in the park every morning, does the pod stay on?",
  ])(
    'does not raise harm for a count, a model, a cost, a frequency, a date or a normal value: %s',
    (text) => {
      expect(run(text).harmSignal).toBe(false);
    },
  );

  it('still raises harm for a decimal glucose value next to the date and time guard', () => {
    expect(run('BG 22.3 mmol this morning.').harmSignal).toBe(true);
  });
});

describe('screenRules: widened deficiency phrasing', () => {
  it.each([
    ['Bluetooth connection lost again between the app and my pump.', 'r.connection'],
    ['The signal was dropped twice overnight.', 'r.connection'],
    ['The pump powered off in the middle of a dose.', 'r.power-off'],
    ['Our unit suddenly shut down with half the bag still to run.', 'r.power-off'],
    ['It switches off mid-bolus about once a day.', 'r.power-off'],
    ['The controller turned off on its own while I was asleep.', 'r.power-off'],
    ['The pump kept shutting down for no reason all weekend.', 'r.power-off'],
    ['Controller switched off, no warning, mid-afternoon.', 'r.power-off'],
    ['The pump turned off twice yesterday with the battery at 70%.', 'r.power-off'],
    ['Our unit shut down while delivering the evening dose.', 'r.power-off'],
    ['The pump shut off 3 times this week.', 'r.power-off'],
    ['Why did the pump shut off mid-dose last night?', 'r.power-off'],
    ['Woke up to find the pump powered off during the night.', 'r.power-off'],
    ['The pump shut off on me at the cinema.', 'r.power-off'],
    ['Our unit powered down overnight and missed two doses.', 'r.power-off'],
    ['The pump shut off while I was asleep.', 'r.power-off'],
    ['We can see the pump shut off mid-dose in the log.', 'r.power-off'],
    ['I could hear the pump shut down in the middle of the night.', 'r.power-off'],
    ['The display went blank halfway through the night.', 'r.blank-screen'],
    ['Controller screen black, cannot see anything.', 'r.blank-screen'],
    ['The battery cover will not stay closed any more.', 'd.latch'],
    ['The belt clip keeps popping open.', 'd.latch'],
    ["The cassette door doesn't latch unless I lean on it.", 'd.latch'],
    ['The receiver just went dead at about two in the morning.', 'r.device-died'],
    ['It went dead an hour after I charged it.', 'r.device-died'],
    ['Priming failed twice on the new cartridge.', 'r.step-failed'],
    ['Two sensors failed calibration this week.', 'r.step-failed'],
    ['Pairing keeps failing with the new pod.', 'r.step-failed'],
    ['Had another priming failure on the new cartridge.', 'r.step-failed'],
    ['Two calibration failures since Monday.', 'r.step-failed'],
    ['Insertion failure again with this box.', 'r.step-failed'],
    ['Pairing failure x2 this morning.', 'r.step-failed'],
    ['Got a pairing failure with my new phone.', 'r.step-failed'],
    ['I get a pairing failure with my phone every single night.', 'r.step-failed'],
    ["I'm calling about the activation failure on my pod this morning.", 'r.step-failed'],
    [
      'Because of the activation failure on my pod, I went without insulin for two hours.',
      'r.step-failed',
    ],
    ['My account shows the pump calibration failed.', 'r.step-failed'],
    ['I keep smelling insulin around the infusion site.', 'p.leak'],
    ['I can smell insulin on my shirt by lunchtime.', 'p.leak'],
    ['There is an insulin smell around my infusion site every evening.', 'p.leak'],
    ['Each new pod has an insulin smell by the second day.', 'p.leak'],
    ['The adhesive around my pod was damp and there was an insulin smell.', 'p.leak'],
    ['Lot numbers on the pouch and the sensor do not match.', 'id.mismatch'],
    ['Expiration printed on the vial does not match the leaflet.', 'id.mismatch'],
    ['Calculated doses do not match the ratio my nurse entered.', 'p.inaccurate'],
    ['Sensor readings never match my meter.', 'p.inaccurate'],
    ['Two pouches came with the foil already lifting at the corner.', 'q.packaging'],
    ['The foil seal is lifting at one corner.', 'q.packaging'],
    ['The needle came loose from the hub during priming.', 'q.separated'],
    ['The connector separated from the tubing when I pulled the set.', 'q.separated'],
    ['The cannula came out kinked when I removed the pod.', 'q.bent'],
    ['A folded cannula was stuck under the adhesive.', 'q.bent'],
  ])('flags "%s" as %s', (text, entryId) => {
    expect(counted(text)).toContain(entryId);
    expect(run(text).verdict).not.toBe('unlikely');
  });

  it.each([
    'The connection was never lost during the trip.',
    'No signal dropped all week, the app is great.',
    'The unit powered off when I held the power button, as expected.',
    'Keep the pump powered off during the night if you are not using it.',
    'Is it normal for the screen to shut off during the infusion to save battery?',
    "Is it okay to keep the pump powered off while we're away on holiday?",
    'Does the unit shut down during the night if it sits on the charger?',
    'Will the pump shut off during the infusion if I unplug it?',
    'Can the pump shut off while infusing if the battery runs low?',
    'Could the unit shut down during the night if the cable is loose?',
    'I turned off overnight alerts in the app.',
    'Will the pump shut off on me during the flight?',
    'Once the pump is turned off, no alarm will sound until you restart it.',
    'Power the pump off before you change the battery.',
    'The screen goes black after a minute to save power.',
    'Can I choose a black background for the display?',
    'Make sure the cassette door clicks shut before you start.',
    'I popped open the app to check my history.',
    'The phone line went dead while I was on hold.',
    'My phone has gone dead twice today, so please reply by email.',
    'Activation went smoothly and nothing failed.',
    'The parcel delivery failed because no one was home.',
    'If activation fails, the app tells you to remove the pod.',
    "I'm writing our clinic FAQ: what are the common causes of pairing failures?",
    'What usually causes an activation failure?',
    'What usually causes an activation failure on the pod?',
    'If you get a pairing failure with the app, restart your phone.',
    'How do I avoid pairing failures with the new phone?',
    'How should staff handle an activation failure on the pod?',
    'My account activation failed, can you resend the link?',
    'License activation failed on the clinic laptop.',
    'Portal sync failed again this morning.',
    'There was no insulin smell at the site.',
    'Why does insulin smell like band-aids? Just curious.',
    'My new pod arrived, but why does insulin smell so strong when I fill it?',
    'Does unopened insulin have a smell?',
    'I changed my pod today and wanted to ask what an insulin smell means.',
    'My infusion site is fine, but how would an insulin smell show up?',
    'The pod is new, and I am wondering whether insulin smell is normal.',
    'Please confirm the expiry dates match before you ship.',
    'The expiry dates match, I only need the certificate.',
    'Make sure the readings match your meter before calibrating.',
    "Our invoice totals don't match the order.",
    'Lift the lidding at the corner tab to open the tray.',
    'The seal was intact and the pouch was unopened.',
    'I detached from the tubing for my shower like the trainer showed me.',
    'She separated from the set to take a bath.',
    'Pull the spike free of its wrapper before use.',
    'The cannula was not bent.',
    'Check that the cannula is straight before you insert it.',
    'The small plastic tube between the bag and the pump was kinked behind the pole, my mistake.',
  ])('leaves "%s" unflagged', (text) => {
    expect(run(text).verdict).toBe('unlikely');
  });
});
