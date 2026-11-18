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
});
