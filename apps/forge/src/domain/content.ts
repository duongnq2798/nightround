import { hashRecord } from '@nightround/contract/hash';
import type { TextSegment } from '@nightround/screening';

export interface IssueComment {
  id: string;
  text: string;
  created: string;
  /** Written by Nightround (it carries the `nightround-note` comment property). */
  nightround: boolean;
}

export interface IssueSnapshot {
  key: string;
  projectKey: string;
  issueTypeId: string;
  /** Jira's created timestamp, with its offset, e.g. 2026-11-30T09:15:00.000+0700. */
  created: string;
  status: { name: string; category: string };
  summary: string;
  description: string;
  comments: IssueComment[];
  properties: { triage: unknown; determination: unknown; seed: unknown };
}

/**
 * Spec §5.1 step 1: summary, description, then comments in order. No author (spec §4.5).
 * Nightround's own comments are left out, so they never feed the classifier.
 */
export function issueSegments(issue: IssueSnapshot): TextSegment[] {
  const segments: TextSegment[] = [{ source: 'summary', text: issue.summary, at: issue.created }];
  if (issue.description.trim()) {
    segments.push({ source: 'description', text: issue.description, at: issue.created });
  }
  for (const comment of issue.comments) {
    if (comment.nightround || !comment.text.trim()) continue;
    segments.push({ source: `comment:${comment.id}`, text: comment.text, at: comment.created });
  }
  return segments;
}

/** sha256 of what triage reads: each segment's source and text, in order (times left out). */
export function contentHash(segments: TextSegment[]): string {
  return hashRecord(segments.map((s) => [s.source, s.text]));
}

export function fullText(segments: TextSegment[]): string {
  return segments.map((s) => s.text).join('\n');
}

/** The ticket's year, the reference for two-digit UDI years (Plan 1 handoff). */
export function yearOf(created: string, fallback: number): number {
  const year = Number(created.slice(0, 4));
  return Number.isInteger(year) && year >= 1970 && year <= 2999 ? year : fallback;
}
