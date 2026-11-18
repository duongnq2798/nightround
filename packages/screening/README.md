# @nightround/screening

Screens support tickets for medical device complaints in two steps.

1. **Rules** (always, offline, free): a lexicon for the seven ISO 13485 §3.4 deficiency categories plus harm signals, with negation scope detection. Rules see the whole ticket.
2. **LLM confirmation** (optional): any model behind the `LlmClient` interface. Quotes the model returns are kept only if they appear word for word in the ticket.

Safety rules: the LLM may clear a false alarm, but a ticket with a harm signal, or one the rules rate `likely`, never drops below `possible`. Ticket text is passed as untrusted data.

```ts
import { triage, type LlmClient } from '@nightround/screening';

const result = await triage(
  [{ source: 'description', text: 'How do I stop the occlusion alarm? My glucose was 340.' }],
  { llm: myClient }, // omit for rules only
);
// result.verdict === 'likely', result.harmSignal === true, result.howTo === true
```

`runEval(cases)` and `computeMetrics(rows)` measure recall and the false alarm rate on labeled cases; see `eval/README.md` in the repository.

Bump `RULES_VERSION` whenever the lexicon, scoring or prompt changes, so cached results are recomputed.
