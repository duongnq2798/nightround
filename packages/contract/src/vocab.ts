/** ISO 13485:2016 §3.4 complaint deficiency categories, in display order. */
export const CATEGORIES = [
  'identity',
  'quality',
  'durability',
  'reliability',
  'usability',
  'safety',
  'performance',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const VERDICTS = ['likely', 'possible', 'unlikely'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_RANK: Record<Verdict, number> = { unlikely: 0, possible: 1, likely: 2 };

export const TRI = ['YES', 'NO', 'UNKNOWN'] as const;
export type Tri = (typeof TRI)[number];

export const OUTCOMES = ['COMPLAINT', 'NOT_COMPLAINT'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export interface AeFacts {
  death: Tri;
  seriousInjury: Tri;
  malfunction: Tri;
}

export interface Evidence {
  /** Exact words from the ticket, at most 300 characters. */
  quote: string;
  /** `summary`, `description` or `comment:<id>`. */
  source: string;
  author?: string;
  at?: string;
}
