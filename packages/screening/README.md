# @nightround/screening

Screens support tickets for medical device complaints in two steps.

1. **Rules** (always, offline, free): a lexicon for the seven ISO 13485 §3.4 deficiency categories plus harm signals, with negation scope detection. Rules see the whole ticket.
2. **LLM confirmation** (optional): any model behind the `LlmClient` interface. Quotes the model returns are kept only if they appear in the ticket (ignoring case and whitespace differences); a quote attributed to the wrong segment is re-attributed to the segment where it appears.

Safety rules: the LLM may clear a false alarm, but a ticket with a harm signal, or one the rules rate `likely`, never drops below `possible`. Ticket text is passed as untrusted data.

Pass raw ticket text: the rules and evidence functions normalize it themselves (line endings, spacing, look-alike characters).

```ts
import { triage, type LlmClient } from '@nightround/screening';

declare const myClient: LlmClient;

const result = await triage(
  [{ source: 'description', text: 'How do I stop the occlusion alarm? My glucose was 340.' }],
  { llm: myClient }, // omit for rules only
);
// rules alone give 'likely' (harmSignal and howTo true); a model can confirm it or lower it to 'possible', never below
```

Pass `llmPolicy: 'always'` to ask the model about every ticket, including ones the rules rate `unlikely`. Use it for live triage of an open ticket. The default, `'when-flagged'`, asks the model only when the rules flag a ticket or see harm, which keeps bulk scans cheap.

`runEval(cases)` and `computeMetrics(rows)` measure recall and the false alarm rate on labeled cases; see `eval/README.md` in the repository.

Bump `RULES_VERSION` whenever the lexicon, scoring or prompt changes, so cached results are recomputed.
