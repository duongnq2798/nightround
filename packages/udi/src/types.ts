export type UdiIssuer = 'GS1' | 'HIBCC';

export interface ParsedUdi {
  issuer: UdiIssuer;
  /** The exact text that was parsed. */
  raw: string;
  /** GTIN-14 for GS1; labeler code + product code + unit of measure for HIBCC. */
  di: string;
  lot?: string;
  serial?: string;
  /** ISO date (YYYY-MM-DD). */
  expiry?: string;
  /** ISO date (YYYY-MM-DD). */
  manufactured?: string;
  valid: boolean;
  errors: string[];
}
