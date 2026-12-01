import {
  type DeterminationRecord,
  SCHEMA_VERSION,
  type TriageProperty,
} from '@nightround/contract';
import { RULES_VERSION, type TriageResult } from '@nightround/screening';
import type { IssueSnapshot } from '../src/domain/content';

export function snapshot(overrides: Partial<IssueSnapshot> = {}): IssueSnapshot {
  return {
    key: 'NRT-1',
    projectKey: 'NRT',
    issueTypeId: '10001',
    created: '2026-11-30T09:15:00.000+0700',
    status: { name: 'Waiting for support', category: 'new' },
    summary: 'Pump alarm keeps going off',
    description: 'The pump alarm went off three times last night.',
    comments: [],
    properties: { triage: null, determination: null, seed: null },
    ...overrides,
  };
}

export function triageResult(overrides: Partial<TriageResult> = {}): TriageResult {
  return {
    verdict: 'possible',
    score: 40,
    harmSignal: false,
    howTo: false,
    categories: ['performance'],
    evidence: [{ quote: 'alarm went off three times', source: 'description' }],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
    rationale: 'Repeated alarms suggest a malfunction.',
    mode: 'hybrid',
    model: 'claude-haiku-5-5',
    rulesVersion: RULES_VERSION,
    fallbackReason: null,
    llmVerdict: 'possible',
    ...overrides,
  };
}

export function triageProperty(overrides: Partial<TriageProperty> = {}): TriageProperty {
  return {
    schemaVersion: SCHEMA_VERSION,
    verdict: 'unlikely',
    score: 0,
    harmSignal: false,
    howTo: true,
    categories: [],
    evidence: [],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'NO' },
    udis: [],
    lots: [],
    rulesVersion: RULES_VERSION,
    model: 'claude-haiku-5-5',
    mode: 'hybrid',
    at: '2026-11-30T03:00:00.000Z',
    rationale: 'A how-to question.',
    contentHash: 'a'.repeat(64),
    ...overrides,
  };
}

export function record(overrides: Partial<DeterminationRecord> = {}): DeterminationRecord {
  return {
    id: 'rec-1',
    issueKey: 'NRT-1',
    outcome: 'COMPLAINT',
    allegationQuote: 'the alarm went off three times',
    categories: ['performance'],
    ae: { death: 'NO', seriousInjury: 'NO', malfunction: 'YES' },
    dayZero: '2026-11-30',
    dayZeroSource: 'Ticket created',
    rationale: null,
    reportabilityFlag: true,
    path: 'reviewer',
    triageMode: 'hybrid',
    decidedBy: 'acc-reviewer',
    decidedAt: '2026-11-30T04:00:00.000Z',
    supersedesId: null,
    ...overrides,
  };
}
