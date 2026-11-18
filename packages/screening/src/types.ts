import type { Category } from '@nightround/contract';

export interface TextSegment {
  /** `summary`, `description` or `comment:<id>`. */
  source: string;
  text: string;
  author?: string;
  at?: string;
}

export type MatchKind = Category | 'harm';

export interface LexiconEntry {
  id: string;
  kind: MatchKind;
  /** Must carry the `g` flag. */
  pattern: RegExp;
}

export interface Match {
  entryId: string;
  kind: MatchKind;
  source: string;
  start: number;
  end: number;
  text: string;
  negated: boolean;
}
