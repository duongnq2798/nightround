import { hashRecord } from '@nightround/contract/hash';
import type { TextSegment, TriageResult } from '@nightround/screening';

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

/**
 * F13-1: the triage cache is keyed by text alone, so a cached result can carry another request's
 * times. Each quote takes the time of this request's segment with the same source, and loses its
 * time when this request has no such segment.
 */
export function withSegmentTimes(result: TriageResult, segments: TextSegment[]): TriageResult {
  const times = new Map(segments.map((s) => [s.source.slice(0, 64), s.at]));
  return {
    ...result,
    evidence: result.evidence.map(({ at: _old, ...item }) => {
      const at = times.get(item.source);
      return at ? { ...item, at: at.slice(0, 40) } : item;
    }),
  };
}

export function fullText(segments: TextSegment[]): string {
  return segments.map((s) => s.text).join('\n');
}

/** The ticket's year, the reference for two-digit UDI years (Plan 1 handoff). */
export function yearOf(created: string, fallback: number): number {
  const year = Number(created.slice(0, 4));
  return Number.isInteger(year) && year >= 1970 && year <= 2999 ? year : fallback;
}
