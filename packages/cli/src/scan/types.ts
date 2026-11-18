import type { Category, Evidence, Verdict } from '@nightround/contract';
import type { TextSegment } from '@nightround/screening';

export interface TicketRecord {
  id: string;
  summary?: string;
  closedAt?: string;
  segments: TextSegment[];
}

export interface ColumnMap {
  id: string;
  summary?: string;
  text: string[];
  closed?: string;
}

export interface ScanFinding {
  id: string;
  summary?: string;
  closedAt?: string;
  verdict: Verdict;
  score: number;
  harmSignal: boolean;
  howTo: boolean;
  categories: Category[];
  evidence: Evidence[];
}

export interface ScanReport {
  generatedAt: string;
  source: string;
  rulesVersion: string;
  total: number;
  flagged: number;
  withHarm: number;
  findings: ScanFinding[];
}
