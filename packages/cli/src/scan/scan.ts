import {
  evidenceFromMatches,
  normalizeSegments,
  RULES_VERSION,
  screenRules,
} from '@nightround/screening';
import type { ScanFinding, ScanReport, TicketRecord } from './types.js';

export function scanTickets(tickets: TicketRecord[], source: string, now = new Date()): ScanReport {
  const findings: ScanFinding[] = [];
  for (const ticket of tickets) {
    const segments = normalizeSegments(ticket.segments);
    const result = screenRules(segments);
    if (result.verdict === 'unlikely') continue;
    const finding: ScanFinding = {
      id: ticket.id,
      verdict: result.verdict,
      score: result.score,
      harmSignal: result.harmSignal,
      howTo: result.howTo,
      categories: result.categories,
      evidence: evidenceFromMatches(result.matches, segments),
    };
    if (ticket.summary) finding.summary = ticket.summary;
    if (ticket.closedAt) finding.closedAt = ticket.closedAt;
    findings.push(finding);
  }
  findings.sort(
    (a, b) =>
      Number(b.harmSignal) - Number(a.harmSignal) || b.score - a.score || a.id.localeCompare(b.id),
  );
  return {
    generatedAt: now.toISOString(),
    source,
    rulesVersion: RULES_VERSION,
    total: tickets.length,
    flagged: findings.length,
    withHarm: findings.filter((f) => f.harmSignal).length,
    findings,
  };
}
