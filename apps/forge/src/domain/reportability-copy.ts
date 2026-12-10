// What a refused reportability decision says (spec 2026-12-11). No run-time imports: the panel
// checks its form with the same words before it calls.

export const MAX_REFERENCE = 100;
export const MAX_DECISION_RATIONALE = 1000;

/** What a refused reportability decision says (spec 2026-12-11, the reportability record). */
export const DECISION_ERRORS = {
  regime: 'Choose FDA or EU MDR.',
  outcome: 'Choose Reported, Not reportable or Not applicable.',
  reportedOn: 'Give the date the report was sent, as YYYY-MM-DD.',
  reference: `A reference is at most ${MAX_REFERENCE} characters.`,
  rationale: 'Give the rationale for not reporting.',
  rationaleLength: 'A rationale is at most 1,000 characters.',
  determination: 'Reload the panel and try again.',
  notFlagged:
    'Reportability is recorded only for a complaint with an adverse-event fact of YES or UNKNOWN.',
  stale:
    'The determination changed since this panel loaded. Reload it and check the clocks before you record reportability.',
  regimeOff: (label: string) =>
    `Nightround does not track ${label} reporting on this site. An admin can add it under Reporting regimes.`,
  beforeDayZero: (dayZero: string) => `The report date cannot be before day 0 (${dayZero}).`,
  future: 'The report date cannot be in the future.',
} as const;
