// Every figure on the page. Each constant is checked against its evidence file in
// test/figures.test.ts, so no number on the page is typed by hand.

export const BLIND = {
  llmRecall: '100%',
  llmFalseAlarm: '16.7%',
  rulesRecall: '66.7%',
  rulesFalseAlarm: '25.0%',
  tickets: '30',
} as const;
export const TARGET = { recall: '90%', falseAlarm: '20%' } as const;
export const DEV2 = { llmFalseAlarm: '31.3%' } as const;
export const LATENCY = { p95: '5.2 s' } as const;
export const NIGHT_ROUND = { reviewed: 412, missed: 7, harmHeld: 4 } as const;
export const STORE = { quoteMax: 300 } as const;
export const PRIVACY = { reportDays: 7 } as const;

const BLIND_RUN =
  'docs/superpowers/plans/2026-11-30-nightround-plan-3-evidence/t13-measure-blind.txt';
const DEV2_RUN =
  'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-measure-dev2.txt';
const DEV2_WHY =
  'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-dev2-analysis.txt';
const S7 = 'docs/superpowers/plans/2026-11-18-nightround-plan-2-results.md';
const NIGHT = 'docs/superpowers/plans/2026-12-01-nightround-plan-4-evidence/t10-night-round.txt';

export interface Source {
  label: string;
  path: string;
}

export interface Figure {
  id: string;
  label: string;
  value: string;
  /** The one part of `value` that matters, drawn with the mark. */
  marked: string;
  detail: string;
  sources: Source[];
}

export const FIGURES: readonly Figure[] = [
  {
    id: 'llm-blind',
    label: 'Rules plus Forge LLM, blind set',
    value: `Recall ${BLIND.llmRecall} · false alarm ${BLIND.llmFalseAlarm}`,
    marked: `Recall ${BLIND.llmRecall}`,
    detail: `Target met: recall at least ${TARGET.recall}, false alarm at most ${TARGET.falseAlarm}. One run of ${BLIND.tickets} synthetic tickets.`,
    sources: [{ label: 'Run record', path: BLIND_RUN }],
  },
  {
    id: 'rules-blind',
    label: 'Rules only, blind set',
    value: `Recall ${BLIND.rulesRecall} · false alarm ${BLIND.rulesFalseAlarm}`,
    marked: `Recall ${BLIND.rulesRecall}`,
    detail:
      'Target not met. That is why triage in Jira always calls Forge LLM; the rules alone serve bulk scans.',
    sources: [{ label: 'Run record', path: BLIND_RUN }],
  },
  {
    id: 'llm-dev2',
    label: 'Rules plus Forge LLM, second dev set',
    value: `False alarm ${DEV2.llmFalseAlarm}`,
    marked: `False alarm ${DEV2.llmFalseAlarm}`,
    detail:
      'Two of the five false alarms are the harm floor: a request that mentions harm stays with a person, by design. The other three are single cases, and no rule was tuned to them.',
    sources: [
      { label: 'Run record', path: DEV2_RUN },
      { label: 'Why', path: DEV2_WHY },
    ],
  },
  {
    id: 'latency',
    label: 'Forge LLM latency per request',
    value: `p95 ${LATENCY.p95}`,
    marked: `p95 ${LATENCY.p95}`,
    detail: 'Measured in the async consumer that triage uses; neither run made an API error.',
    sources: [{ label: 'Spike record', path: S7 }],
  },
];

export const NIGHT_ROUND_SOURCE: Source = { label: 'Run record', path: NIGHT };

export const CLAIMS: readonly { path: string; text: string }[] = [
  { path: BLIND_RUN, text: `recall ${BLIND.llmRecall}, harm recall` },
  { path: BLIND_RUN, text: `false alarm rate ${BLIND.llmFalseAlarm}` },
  { path: BLIND_RUN, text: `${BLIND.tickets} tickets (18 complaints)` },
  { path: BLIND_RUN, text: `recall ${BLIND.rulesRecall} (12/18)` },
  { path: BLIND_RUN, text: `false alarm rate ${BLIND.rulesFalseAlarm} (3/12)` },
  {
    path: BLIND_RUN,
    text: `recall >= ${TARGET.recall} and false alarm rate <= ${TARGET.falseAlarm}`,
  },
  { path: DEV2_RUN, text: `false alarm rate ${DEV2.llmFalseAlarm}` },
  { path: DEV2_WHY, text: 'The harm floor (2 of 5)' },
  { path: S7, text: `run2 p95 was ${LATENCY.p95}` },
  {
    path: NIGHT,
    text: `${NIGHT_ROUND.reviewed} closed requests reviewed -> ${NIGHT_ROUND.missed} possible missed complaints, ${NIGHT_ROUND.harmHeld} harm mentions held for a person`,
  },
  { path: 'packages/screening/src/evidence.ts', text: `const MAX_QUOTE = ${STORE.quoteMax};` },
  { path: 'docs/privacy.md', text: `Once every ${PRIVACY.reportDays} days` },
];

export const DEMO_NOTE = `Rules only, no LLM. On the blind set, rules alone found ${BLIND.rulesRecall} of complaints; with Forge LLM in Jira, ${BLIND.llmRecall}. Synthetic data.`;

export const SYNTHETIC_NOTE = 'Every set is synthetic; none is a real support ticket.';
