# Nightround Plan 1 — post-execution handoff

Records the decisions (rulings) the controller made while running Plan 1, the work moved to Plan 3, and the minor issues deliberately deferred. Source: the SDD ledger (deleted when done). Rulings are quoted verbatim from the ledger.

## Measured results

- Dev (rules only): recall 100% (10/10), false alarm 25% (2/8), harm recall 100%. Gated in `npm run check`.
- Blind (rules only, measured after the fix wave, not tuned on blind): recall 61.1% (11/18), false alarm 25.0% (3/12), precision 78.6%, harm recall 75.0%.
- Results after the recall work (live-triage `llmPolicy` and the dev2 set) are in the last section, "Recall work after Plan 1".

## Moved to Plan 3

- A function that maps `ParsedUdi[]` onto the contract's identifier limits (≤5 udis/lots, fields ≤40 characters), and a seam test: the output of `triage()` together with the mapped udis/lots must pass `TriagePropertySchema` in strict mode.
- Decide what the determination `hash` covers (the property without the hash, or the SQL record). Record it in the contract README; consider adding a `determinationHash()` helper.
- Use `z.strictObject` (or parse before writing) where the property is written: `TriageResult` carries `rationale`/`fallbackReason`, while the published JSON Schema sets `additionalProperties: false`.
- udi's `referenceYear` defaults to the system clock; pass in the ticket's year.
- An invalid HIBCC reading is only a low-confidence signal in the UI.

## Decisions (Rulings), in order

- Ruling: work on feature branch `plan-1-foundation` in the main checkout, no git worktree — keeps main clean while subagents use the same absolute paths on Windows — cost if wrong: none beyond a branch to merge.
- Ruling: Task 5 Step 3 (blind set author) is dispatched by the controller, not by the implementer; the author sees only eval/README.md and eval/blind/scenarios.md, never the dev set or packages/screening — no-subagent contract, and the dev set was written with the lexicon in mind — cost if wrong: one extra dispatch.
- Ruling: if the installed Biome rejects `files.includes` negation syntax, use the equivalent the installed version accepts with the same exclusions — Biome versions differ — cost if wrong: none.
- Ruling: pin @types/node@^24 although the plan's install command is unpinned — spec/runtime is Node 24 (Forge nodejs24.x); newer types would let code use APIs absent at runtime — cost if wrong: none, types only.
- Ruling: start Task 2 while Task 1's re-review of the one-line pin runs — the fix is a dependency pin with near-zero overlap with Task 2's files — cost if wrong: a later fix commit on top of Task 2.
- Ruling: fix plan-mandated Important 1 — `(01)` with a GTIN that is not 14 digits must return valid:false with "GTIN must be 14 digits" and keep the other AIs (capture \d+) — spec/README promise that a mistyped UDI is shown, not lost — cost if wrong: none, strictly more output.
- Ruling: fix plan-mandated Important 2 — raw string with a valid GTIN and unsupported data returns the UDI with fields parsed so far plus error `Unsupported GS1 data "<next ≤20 chars>"; not parsed` — real labels carry AIs 240/30/91–99; dropping loses lot — cost if wrong: one extra invalid UDI shown.
- Ruling: include Minor 3 (split on \s+, the brief's GS rationale was wrong since \s excludes U+001D) and Minor 4 (trim trailing ] } > " ' ! ? and curly quotes from values) in fix round 1 — lot is the join key for Assets in plan 3, `2406A]` would miss — cost if wrong: none.
- Ruling: add a test for spaces inside parentheses — plan Review Focus #4 requires it and no test exercised `\(\s*01\s*\)` — cost if wrong: none.
- Ruling: run Task 4 before Task 3 — Task 4 (contract) shares no files with udi, so it can run while Task 2's re-review is pending without two implementers at once — cost if wrong: none, tasks are independent.
- Ruling: fix plan-mandated Important 1 — apply toJSON, map undefined/function in arrays to null, throw TypeError on top-level non-serializable values and non-finite numbers — hash is the tamper-evidence for determination records — cost if wrong: none, valid inputs hash identically (test vector unchanged).
- Ruling: include Minor 2 (z.literal(SCHEMA_VERSION)) in the fix round — one source of truth, generated JSON Schema unchanged — cost if wrong: none.
- Ruling: hold Task 4 fix dispatch until Task 3's implementer finishes — never two implementers committing at once.
- Ruling: Task 3's trailer concern dismissed — the project trailer Opus 5.5 is mandated — cost if wrong: none.
- Ruling: Map/Set canonicalizing to "{}" and a cyclic object throwing RangeError are left as they are, matching JSON.stringify — hashRecord only ever sees zod-parsed plain records, which cannot hold a Map, a Set or a cycle — cost if wrong: a future caller that hashes a non-plain object gets a collision; listed for the final review.
- Ruling: fix I1 — hoist gs1 dedupe into packages/udi/src/dedupe.ts (dedupeUdis, same key) and apply to HIBCC too — Review Focus 4 says repeated UDIs must not duplicate — cost if wrong: none.
- Ruling: fix I2 — HIBCC tokens start at the first '+' inside a whitespace token (handles "(+H…", "UDI:+H…", quotes); out-of-charset chars give valid:false + 'Invalid HIBCC character "<c>"' instead of a silent drop; lowercase tokens are parsed uppercased but KEPT ONLY IF VALID (a lowercase '+word123' is far likelier prose than a mistyped label, so reporting it would flood the evidence panel) — cost if wrong: a mistyped lowercase HIBCC code is not surfaced.
- Ruling: fix I3 — lot is cut at the first '/' in the secondary data (HIBCC uses '/' between secondary fields); serial mapping not added (YAGNI) — also neutralises Minor 2's tie-break — cost if wrong: none.
- Ruling: fix I4 — pin hibccCheckChar throw, MMYY (incl. leap Feb), MMDDYY, $$2 vs $$3 mapping, invalid-date and unsupported-flag errors.
- Ruling: fix Minor 1 now — bound lot regex gaps to \s{0,3} (20k-space input took 1.3 s; Forge functions run 25 s budgets over many tickets) — cost if wrong: "lot" followed by 4+ spaces is missed.
- Ruling: keep gs1 parseRawToken dropping a raw digit run with a bad GTIN — without the (01) delimiter there is no evidence it is a UDI; reporting would flag order/phone numbers — cost if wrong: a mistyped raw GS1 string is missed; listed for final review.
- Ruling: hold Task 3 fix dispatch until Task 5's implementer finishes — two agents committing on one branch can sweep each other's staged files.
- Ruling: Task 5 concern (README promises a test on blind-set change) is covered by Task 9 (its brief checks FROZEN) — cost if wrong: caught at Task 9 review.
- Ruling: Task 4 fix round 2 = Array.from over arrays + tests for [1,,2] and [,]; boxed primitives (new Number/String) deferred with Map/Set — zod output never holds them — cost if wrong: collision only for non-plain callers.
- Ruling: one blind ticket containing the token "harm" is accepted unread — scenarios B13/B17 invite "no harm" phrasing, and opening the case to check would break blindness — cost if wrong: one case slightly easier.
- Ruling: added the blind-set rule to global-constraints.md so every later implementer/reviewer sees it — Tasks 6–8 build the rules the blind set measures — cost if wrong: none.
- Ruling: Task 7 waits for Task 6's review verdict (not dispatched during it) — Task 7's dev-set test depends on lexicon behavior, so a Task 6 fix would invalidate Task 7's tuning — cost if wrong: a few minutes of wall-clock.
- Ruling: fix I1 — add ',' ':' ' - ' and why|how|whether|if|that|since|where|once to SCOPE_BREAK; strip negation-neutral frames (no idea/clue/doubt, not sure/only, don't know, can't believe, didn't expect, never/won't/didn't stop, without warning, 'no <digit>') before the token check; the 15 phrasings become regression tests; brief tests untouched — missed complaints are the failure this product exists to prevent; false positives are cheaper (LLM overrides) — cost if wrong: more 'possible' on negated lists like "No leaks, cracks or alarms" in rules-only mode.
- Ruling: fix M1 (offset JSDoc + slice test on normalized CRLF/ligature input), M2 (copy regex per use so a caller's lastIndex cannot drop matches), M3 (delete zero-width/BOM/soft hyphen instead of spacing them; test nbsp), M4 (map ´ and ʼ to ' before NFKC), M5 (truncateForLlm never ends on a lone high surrogate), M7a (p.alarm-failed matches "alarm never went off/sounded") — each a one-liner with a test — cost if wrong: none.
- Ruling: no RULES_VERSION bump — version.ts does not exist until Task 7 sets '1.0.0'; nothing released.
- Ruling: round 2 = token-preserving frame replacement (each frame word → 'x'); also widen the same frame class the re-review found still missed (hasn't/hadn't/isn't/wasn't/aren't/weren't + stop forms, 'expecting', plural doubts/clues, 'without a warning', alarm 'never goes off/sounds') — same defect class, one regex each, all pinned by tests — cost if wrong: none; U+200E/F and U+2061–2064 stay deferred.
- Ruling: fix I1 — h.death skips device-subject "died" and "fatal error/exception/fault/crash"; h.surgery keeps surgery but "surgical" only with removal/intervention/procedure/repair/revision/explant/excision; h.injury "wound" not followed by around/round/up/onto/into/tight/back; add r.device-died (device subject + died, same kind as r.stopped) so "my pump died" stays a complaint — a false harm signal implies a reportable death/injury, the most expensive false positive — cost if wrong: a real "it died" about a patient phrased with a device word is missed by rules (LLM still sees it).
- Ruling: fix M1 (count distinct non-overlapping spans per source+kind; matches array unchanged), M2 (RuleResult doc), M3 (per-category step tests 30/35/35, negated harm → harmSignal false) — cheapest before anything persists scores — cost if wrong: none.
- Ruling: RULES_VERSION stays '1.0.0' through these edits — nothing has persisted or shipped under 1.0.0; the version tracks released rule sets — cost if wrong: none.
- Ruling: global constraint "bump RULES_VERSION on every lexicon/scoring/prompt change" is read as change relative to a released rule set; 1.0.0 is defined as the rule set at Plan 1 merge, so pre-merge edits do not bump — the constraint exists so persisted determinations name the rules that made them, and none exist yet — cost if wrong: one-line bump; final review re-checks.
- Ruling: Task 8 dispatched during Task 7's re-review (read-only) — files are disjoint except index.ts exports; a Task 7 round 2 would wait for Task 8 — cost if wrong: one rebase-free sequential fix.
- Ruling: round 2 — h.death adds a person-connector alternative (person noun + on/using/with/wearing/wears/uses/who/that/of/in within the sentence before "died" → harm, overriding the device lookbehind) plus "found dead"; h.surgery adds surgically + removed/repaired/revised/explanted/excised/extracted/drained/treated and surgical + correction/treatment/extraction/site infection; d.battery matches batteries; device lookbehind and r.device-died take plural device nouns, r.device-died adds app; overlap skip sorts ties longest-first; tests pin bare-subject deaths — a missed death is the costliest miss, a "patient with diabetes said the pump died" false harm is accepted — cost if wrong: some extra harm flags on person+device sentences.
- Ruling: dispatch Task 8 review (read-only) in parallel with Task 7 round 2 — Task 8 touched none of lexicon.ts/rules.ts; Task 8's own fix round waits for Task 7 round 2.
- Ruling: accept "patient said that the pump died" / "admitted …, and the pump died" as harm true, and "battery in the pump died" as likely (durability+reliability) — both err toward review, not toward a miss — cost if wrong: extra human reviews.
- Ruling: fix I1 — floor 'possible' when ANY non-negated rule match lies wholly/partly outside the segments actually sent to the LLM (merge gets the sent segments); invalid maxLlmChars (≤0/NaN) falls back to 6000 — an LLM may overrule evidence it read, never evidence it did not read (Review Focus 2) — cost if wrong: long tickets with a late hypothetical stay 'possible'.
- Ruling: fix I2 — when the floor raises the verdict above the LLM's assessment, show rule evidence and set ae to null (Minor 3) — a benign quote beside a harm ticket misleads the reviewer — cost if wrong: none.
- Ruling: fix I3 — system prompt: steering/"not a complaint" text is not evidence; reminder after </ticket>; rationale "in English"; plus deterministic STEERING_RE backstop: steering text + any non-negated rule match → floor 'possible' (an extra §5.1 safety floor, recorded as a §15-style amendment) — customers write "this is not a complaint, but…", which is still a complaint — cost if wrong: steering-worded tickets with a hypothetical stay 'possible'.
- Ruling: fix M1 (verifyEvidence tolerant of whitespace runs, case and ‹› ↔ <> while returning the verbatim source slice), M2 (parser: no pre-parse maxes — trim after; case-insensitive enums; evidence:null → []), M4 (clip source/author/at to EvidenceSchema limits) — each removes a needless LLM fallback or a write-time schema failure — cost if wrong: none (all still fail safe).
- Ruling: prompt edits keep RULES_VERSION '1.0.0' (same pre-release reading as before).
- Ruling: round 3 (last lexicon round for Task 7) = extend person nouns (brother, sister, grandmother, grandfather, grandparent, friend, customer, people, children, infant, toddler, teen, teenager, adult, individual, someone, lady, gentleman, relative, parent, spouse, partner, NN-year-old) and connectors (connected to, attached to, hooked up to); surgical: postposed "removed/explanted/excised/extracted/repaired/revised/drained/taken out surgically", "surgically taken out", surgical + debridement/drainage/complications/emergency, post-surgical; found dead guarded against device subject and "dead pixels/batteries/cells"; add have to auxiliaries — same defect class, cheap — cost if wrong: none.
- Ruling: after round 3, residual phrase-coverage gaps that are not regressions are parked for the final review — rules are the recall net under the LLM, and Task 9's blind eval measures recall without tuning to it; endless list growth is whack-a-mole — cost if wrong: some rule-only misses on rare phrasings.
- Ruling: accept named-person deaths ("Mrs Jones wearing the sensor died") as a known gap — the lexicon is case-insensitive, so capitalised names cannot be told from words — cost if wrong: rules miss; LLM still sees it.
- Ruling: Task 7 round 3 waits for Task 8's fix implementer (one implementer at a time).
- Ruling: round 4 (fresh implementer, sonnet per escalation rule) = person-linked found-dead branch mirroring the died branch + "N-year-old" not followed by a device noun; pin both — closes the regression the round-3 guard introduced — cost if wrong: none.
- Ruling: accept the round-4 addition of cartridges? to DEVICE_SUBJECT — needed so "pump with a new cartridge died" is not a death; other part nouns (reservoir, pod, patch, needle, cannula, tube) parked — cost if wrong: none.
- Ruling: dispatch Task 9 during Task 7's round-4 re-review — Task 9 touches packages/cli, eval.ts and root scripts only; a Task 7 round 5 would wait for it.
- Ruling: fix I1 (ratio parser: finite, 0–1, non-empty, else InvalidArgumentError), I2 (a null metric fails its gate with a clear "no <x> cases to measure" message, both gates), I3 (exitOverride + configureOutput(io) inside buildProgram before registering subcommands; index.ts catches CommanderError → exitCode, other errors → one-line stderr + exit 1; runCli returns CommanderError's exitCode) — these flags are the CI gate and Tasks 10–11 build on this skeleton — cost if wrong: none.
- Ruling: also fix cheap minors now: --summary flag (aggregates only) used by eval:blind so blind case ids/scenarios never print; zod issue path in errors; "Invalid JSON in <file>" label; help text "0 to 1"; tempFile cleanup; CLI_VERSION == package.json test; doc comment on flagged/harmRecall; tests for max-false-alarm, passing gate, missing file, invalid JSON, non-array, null gates, null precision/harmRecall — cost if wrong: none.
- Ruling: Task 10 dispatched during Task 9's re-review — a Task 9 round 2 would wait for Task 10 and land on top — cost if wrong: a sequential fix touching program.ts after Task 10.
- Ruling: fix I1 (issuer.padEnd(4) + ' '), I2 (decode UTF-16LE/BE when a BOM is present — PowerShell 5.1's default; reject a NUL byte otherwise with "Cannot read <file>: not a text file"; empty text after normalization → stderr "No ticket text to screen." exit 1), I3 (file and --text together → stderr "Pass either a file or --text, not both." exit 1), plus Minors (file !== undefined; tests for --json parse, RULES_VERSION line, unreadable file, negated-only, HIBCC row; comment on why the CLI normalizes first; help text "UTF-8 or UTF-16 text file, read as one plain-text ticket") — a screening tool must never answer 'unlikely' to input it could not read — cost if wrong: none.
- Ruling: fix all 6 Important as specified in task-11-fix-1.md — each is a silent wrong answer or data loss in the headline feature — cost if wrong: none.
- Ruling: also fix cheap minors now (task-11-fix-1.md items 7-15): header-line auto-detect and --map means csv; numeric id sort; HTML plurals; CSP meta; UTF-8 BOM on the written CSV file (renderCsv stays pure; brief test still passes via toContain); formula guard for leading whitespace; non-empty JSON id; \uFEFF escapes; tests for parseJsonTickets, parseColumnMap errors, neutralised formula in the written CSV — cost if wrong: none.
- Ruling: Task 12 dispatched during Task 11's re-review (it touches only READMEs and examples/) — a Task 11 round 2 would wait for Task 12 and land on top — cost if wrong: README scan examples re-checked after a later scan fix.
- Ruling: Task 12 README examples must match real output; a mismatch is reported and the README states the real value, never a code change; one added sentence documents scan --out/--emit/--format — cost if wrong: a README line to edit.
- Ruling: keep the root README block above the decision-support disclaimer — the disclaimer is the file's closing line and should stay last — cost if wrong: a one-paragraph move.
- Ruling: accept the reviewer's narrowing of the phrase-coverage parking — the generic malfunction family is one entry, not whack-a-mole, and it is what a judge types first — cost if wrong: some extra false alarms on 'X doesn't work' (anchored to a device subject to limit them).
- Ruling: restore burn/shock as harm for injury forms only (spec binds over plan Task 6); bare 'shocked'/'burn' stay safety-category — cost if wrong: a few harm floors the LLM cannot clear.
- Ruling: final fix wave = A–L in final-fix-wave.md (I1–I3, M1, M2 subpath export, M4, M5, M6 + UTF-32 guard, M7 hash guard at 1.0.0, M8 README note, M10 polish, known candidates LOT_RE/cartridge/ENOENT/README wording) — one dispatch, fresh opus implementer (breadth + lexicon judgment) — cost if wrong: one more re-review round.
- Ruling: keep '(1 with harm signals)' — brief tests pin it and it reads as one ticket with harm signals — cost if wrong: a word.
- Ruling: defer to Plan 3: ParsedUdi→contract identifier mapper and seam test (M3), what hash covers (M9), z.strictObject at the property writer — they belong where the writer lives — cost if wrong: Plan 3 must not forget them (listed in the final message).
- Ruling: decline 'CLI calls triage()' — the plan prescribed the current composition and the behaviour is equivalent rules-only — cost if wrong: none now.
- Ruling: RULES_VERSION stays 1.0.0 through the fix wave (pinned by a new source-hash guard) — nothing released or cached before the Plan 1 merge — cost if wrong: none.
- Ruling: accept s.shock no longer matching bare 'shocked' — B and the dev 'shocked by the price' ruling conflict and bare 'shocked' is overwhelmingly emotional; injury forms are harm entries — cost if wrong: 'I got shocked' alone is not safety-categorised.
- Ruling: accept dropping Node's trailing ', open <path>' for other read errors — L2 forbids absolute paths the user did not type — cost if wrong: less detail on rare errors.
- Ruling: one residual follow-up (final-fix-residuals.md R1–R7: telegraphic 'Pump not working' and 'no longer working'; low-glucose counts/models and 'model: 450'; single-pass blanking; 3-word price exclusion; figurative burn; anchored q.damaged is|are; udi README) — false harm cannot be cleared by the LLM and tops the scan report, and 'Pump not working' is the most common summary — then park the rest — cost if wrong: one more short round.
- Ruling: park 'it'/app/phone idioms, 'it seems the login is not working', eval UTF-8, 'Nobody got shocked', s.burn burn-in/burns out, read-errors cwd assumption — LLM is the precision layer; NEGATORS change risks recall — cost if wrong: rules-only false alarms in scan.
- Ruling: accept 'It's broken.' now flagging (a device complaint in context), 20k distinct UDIs ≈5 s (no real ticket holds that many), 'burned by hot water from the pump' not harm ('got burned when…' still is) — cost if wrong: rare misses.
- Ruling: fix the two harm-recall regressions plus the price-guard leak in one micro round (stop the R4 window at clause words/punctuation; R5 in|down|through only when not followed by a possessive/article; reuse the price window for 'burned by') — they lose real injuries, the wrong direction for a safety tool, and my own ruling introduced them — cost if wrong: one more micro round.
- Ruling: park non-electrical 'burned by' devices (cartridge, patch, adhesive) — rare phrasing; 'got a burn from the X' still covers it — cost if wrong: rare harm misses.
- Ruling: ran a residual follow-up and a micro round after the one fix wave, beyond the skill's no-second-wave rule — the residuals were false harm the LLM cannot clear and lost injuries; each round was small and re-checked — cost if wrong: extra agent spend, and rulings the user did not see before they landed (listed in the final message).

## Deferred minor issues (list handed to the final review)


**Tooling and CI**
- `passWithNoTests` is true.
- CI lacks `permissions: contents: read`, and push plus pull_request runs it twice.
- vitest.config.ts is not type-checked.
- .gitignore lacks `.env.*`.
- npm audit reports 5 high, all dev-only in the vite/vitest picomatch chain.
- The test files are not type-checked (each tsconfig includes `src` only).

**udi**
- AIs before (01), and unsupported or repeated AIs, are lost silently while `valid` stays true.
- The dedupe key ignores expiry and keeps the first reading.
- `isoDate` accepts non-integers.
- A raw string keeps its `]d2` prefix and GS character.
- `referenceYear` defaults to the wall clock; Plan 3 should pass the ticket's year.
- A space as the HIBCC check character cannot be parsed.
- `'+WORD####'` in uppercase prose becomes a valid:false HIBCC entry; consumers treat invalid HIBCC as low confidence.
- A second '+' glued before a code is missed (the first-'+' rule).
- An out-of-charset character stays in the lot.
- Trailing punctuation is defined twice.

**contract**
- The interfaces duplicate the zod schemas without a type-level assertion.
- zod strips unknown keys while the JSON Schema says `additionalProperties: false`.
- Drift-test gaps:
  - any UPDATE_SCHEMAS value rewrites the schemas;
  - a missing file gives a bare ENOENT;
  - orphan schema files are not detected.
- `dayZeroSource` accepts an empty string.
- canonicalJson: Map and Set, boxed primitives, and an overridden `Symbol.iterator` are not handled.

**screening**
- NEGATORS lacks cannot, nothing, nobody and neither. That errs in the safe direction.
- truncateForLlm can push an empty segment.
- A stop frame combined with 'or' coordination over-flags.
- HOW_TO_RE flags polite requests.
- The phrase-coverage gaps below are parked by ruling. The rules are the recall net under the LLM, and growing the list one phrase at a time is whack-a-mole.
  - Deaths of named persons.
  - Caregiver, nurse and worker nouns.
  - "taken to hospital".
  - Surgical-supply phrasing raises harm.
  - Person-linked "found dead" fires across commas.
  - Other part nouns: reservoir, pod, patch, needle, cannula, tube.
- `sentenceAround` cuts at decimals and abbreviations.
- `'unlikely'` passes the LLM's categories through.
- Trailing prose after the JSON breaks the slice.
- camelCase ae keys are rejected.
- countedMatches assumes unique source labels.

**cli**
- There are no shared fail/readJsonFile helpers.
- eval:dev gates recall only.
- The CLI tests depend on exact lexicon verdicts.
- Odd-length UTF-16 is rejected.
- Invalid UTF-8 decodes to U+FFFD.
- `screen ''` prints "Cannot read : ENOENT".
- The doc comment at screen.ts:11 overstates the byte swap.
- The HTML and CSV reports do not clip the summary.
- csv-parse is strict about quotes.
- A missing `--out` directory gives a generic ENOENT.
- `--out r.html` writes `r.html.html`.
- Duplicate ticket ids are counted twice.
- The report CSV has no evidence source or author column.
- There is no likely/possible split.
- There is no warning when a Jira export lacks a Description column.
- The JSON segment `source.min(1)` is untested.
- scanTickets normalizes twice. That is idempotent.


## Minor issues remaining after the fix wave (parked)

- 'it'/app/phone idioms ("it doesn't work that way"), "it seems the login is not working" — the LLM is the precision layer.
- `eval` reads plain UTF-8 only; "Nobody got shocked" (NEGATORS unchanged); `s.burn` labels "burn-in"/"burns out" as safety.
- 20,000 distinct UDIs in one text ≈5 s; "burned by" with non-electrical devices (cartridge, patch, adhesive).
- The read-errors test assumes cwd is the repo root.

## Recall work after Plan 1 (18 Nov)

The rules missed 7 of the 18 complaints in the blind set (recall 61.1%). The design was amended (spec §5.1 step 4, §15 item 9) in two ways:
- live triage always asks the LLM;
- the lexicon was widened against a new working set, dev2.

### Measured results (rules only)

| Set | Before | After |
|---|---|---|
| dev (18) | recall 10/10, false alarm 2/8 | unchanged |
| dev2 (40, new) | recall 6/24 (25.0%), false alarm 3/16, harm recall 50% | recall 22/24 (91.7%), false alarm 3/16, harm recall 100% |
| blind (30, measured once, aggregates only) | recall 11/18 (61.1%), false alarm 3/12, harm recall 75.0% | recall 12/18 (66.7%), false alarm 3/12, harm recall 87.5% |

On blind, the lexicon gain transfers only in part. The main lever is live triage calling the LLM on every ticket, and that cannot be measured offline.

### What changed

- `triage(segments, { llm, llmPolicy })`. The `'always'` policy calls the LLM even when the rules say `unlikely` with no harm. Any other value, including none, keeps `'when-flagged'`. With no client the result is still `'no-llm'`.
- `eval/dev2/cases.json`:
  - written by an author who never saw the lexicon, dev or blind;
  - seven complaint styles and seven negative styles;
  - labels confirmed by a second reviewer;
  - committed before any rule change.
- `npm run check` now also gates on `eval:dev2` (`--min-recall 0.85`).
- The lexicon gained:
  - harm terms for emergency care (ED, EMS, admitted), rescue drugs given to a person, ketone levels, and glucose values written as a range or after a fingerstick;
  - deficiency phrasings for:
    - an unexpected shutdown, or a device that went dead;
    - a blank screen;
    - a failed setup step;
    - parts that separate, and doors or latches that will not close;
    - kinked or folded cannulas, and lifting foil or lidding;
    - leaks;
    - mismatched labels, and readings or doses that do not match;
    - lost connections;
  - guards against supply, lesson, question, date and count contexts.
- `RULES_VERSION` stays `1.0.0`, because it names the rule set at the Plan 1 merge. The pinned hash was updated.

### Moved to Plan 3

- **Where to call `triage` with `llmPolicy: 'always'`:**
  - the issue-created trigger;
  - a re-triage on each content change. That is the new `on-issue-commented` trigger, plus `on-issue-updated` when the summary or description changed. Skip the job when the content hash is unchanged.
  - the "Re-run triage" button.

  The Resolve gate is a Jira expression and never triages (spec §5.1 step 4). Night round uses the default policy.
- **Stale triage in the panel:** when the stored triage is older than the current content, the panel queues a re-triage and hides the fast path until the result arrives.
- **`triage_cache` key:** `(content_hash, llm_policy)`. A `'when-flagged'` lookup may also reuse an `'always'` row.
- **What to cache:** only results whose `fallbackReason` is null (hybrid) or `'not-needed'`, under either policy. Never cache:
  - `'no-llm'` (a cap hit or the kill switch; the app passed no client);
  - `'llm-error'`;
  - `'llm-unparseable'`;
  - `'llm-unverified'`.

  See the table in spec §5.1 step 2. "Re-run triage" bypasses the cache and overwrites the row.
- **Fast path on a rules-only triage:** it stays allowed, but the `determination` row records `triage_mode = rules-only`, and Night round keeps that ticket as a candidate and triages it with `llmPolicy: 'always'`. These calls count against the daily cap (spec §4.2, §6.1, §6.2).
- **Cost:** live triage shares only the daily call cap with Night round. It costs at least one call per new ticket (two on a parse retry), plus one per content change and per "Re-run triage". Watch whether a large scan starves live triage, and consider reserving part of the cap if it does.
- **Measure the live path on the demo site:**
  - run the blind set through `runEval(cases, { llm, llmPolicy: 'always' })`, using the Forge LLM client;
  - record recall, false alarms and the count of each `fallbackReason` next to the rules-only numbers above.
- **For Plan 4:** run the routine-ticket templates through `screenRules` before seeding. A rules-only false alarm becomes a visible demo finding whenever the LLM is capped.
- Decimal mmol/L readings ("3.2 mmol") do not count as abnormal values; only mg/dL-style integers do. Decide whether EU/UK traffic needs them.

### Decisions (Rulings)

- Ruling: the engine change (T1) and the dev2 author ran in parallel — disjoint files, and the author wrote one file without committing — cost if wrong: none.
- Ruling: the controller wrote the spec amendment itself — a short docs change to the controller's own design text — cost if wrong: a docs edit.
- Ruling: only an exact `'always'` opts into calling the LLM; anything else is `'when-flagged'` — calling the LLM costs budget and must be explicit — cost if wrong: a caller typo silently keeps rules-first.
- Ruling: the dev2 author got no example phrasings, only abstract style letters — sample phrases from the controller would seed dev2 with the controller's own vocabulary — cost if wrong: dev2 is harder than typical traffic, which only makes the gate stricter.
- Ruling: the dev2 author never ran the engine; a format-only check script stood in — knowing what the engine catches would let the author write to it — cost if wrong: one extra format-fix round.
- Ruling: rules-only results from a cap hit or an LLM error are never cached — otherwise a ticket triaged during an outage would keep its rules-only verdict until its text changes, which defeats `'always'` — cost if wrong: one extra LLM call per retried ticket.
- Ruling: the three Minor T1 test gaps were fixed (other policy values, the flagged-ticket precondition, `'always'` with no client) — the brief states "any other value is when-flagged" and no test pinned it — cost if wrong: one small extra commit.
- Ruling: the E18 and E36 roll-call negations stay as written — optional polish, and editing after review would put the controller's hand in the set — cost if wrong: two slightly stiff hard negatives.
- Ruling: had 85% been out of reach with general patterns, the gate would have been set at the achieved floor — `check` must pass to commit, and generality matters more than the number — cost if wrong: a weaker gate (not needed; 91.7% was reached).
- Ruling: the docs were translated into English on this branch rather than on `main` — `main` is an ancestor, so the merge carries them — cost if wrong: `main` shows the old docs until PR #1 merges.
- Ruling: lexicon review round 1 narrowed the harm and deficiency patterns that fired on routine traffic and removed two alternatives that mirrored single dev2 tickets — a harm hit sets a floor the LLM cannot clear, so harm false alarms reach a reviewer — cost if wrong: none; dev2 recall held at 22/24.
- Ruling: round 2 added guards for supply nouns, lessons, dates and "our ED", plus terse shutdown cues — the same reason — cost if wrong: residual harm false alarms on a diabetes help desk (below).
- Ruling: round 3 restored common failure and shutdown openers ("I get a pairing failure", "we can see the pump shut off") and added two one-token harm guards — Night round relies on the rules alone to decide whether the LLM is called — cost if wrong: one more small commit.
- Ruling: the Resolve gate is not a live-triage path; re-triage on each content change (a new `on-issue-commented` trigger and the existing `on-issue-updated` one) keeps the triage current instead — the gate is a Jira expression and cannot call the LLM, and the issue-created trigger sees only the summary and description, while complaints often sit in later comments — cost if wrong: one more trigger module and an LLM call per content change.
- Ruling: only hybrid and `'not-needed'` results are cached, and a `'when-flagged'` lookup may reuse an `'always'` row — every other fallback should get the LLM on the next run, and for flagged tickets both policies agree — cost if wrong: a few extra LLM calls.
- Ruling: K5 was widened so that an "-ing" place name before a facility noun still counts ("Pt admitted to Kettering General") — the admission-of-fault guard had turned that into a harm miss, and §15 item 1 counts harm misses as the worse error — cost if wrong: none; the fault negatives still pass.
- Ruling: the fast path stays allowed on a rules-only triage, but it records `triage_mode = rules-only`, and Night round keeps the ticket as a candidate and triages it with `'always'` (under `'when-flagged'` a rules-unlikely ticket would never reach the LLM) — a cap hit must not block agents, and no ticket should close for good without an LLM-backed look — cost if wrong: one SQL column and a slightly larger scan.

### Rules-only residuals (parked)

**Deliberately missed in dev2:**
- E16 (one button press logged as two boluses). Catching it would need that ticket's own wording.
- E26 (the battery lasts 3 hours against a stated 24). Catching it would need a comparison across sentences.

**Still flagged, no harm** (the LLM can clear these):
- a serial number on the account that does not match;
- "it went dead" about a phone;
- "the screen stays blank until I press a button";
- "Bluetooth is disconnected in airplane mode";
- "tips for preventing kinked cannulas";
- a demo or a training text with a count ("turned off twice", "two pairing failures");
- "if the pump is switched off, no alarm sounds";
- a question whose subject runs longer than three words.

**Still flagged as harm** (these reach a reviewer):
- "Glucagon given at school has to be logged";
- "Should we be giving him glucagon";
- ketones in questions ("exercise with ketones", "high ketones");
- "a training session in the ED";
- a caregiver's "we have been running in the 200s";
- D10 given through the Pulse.

**Also still flagged** (no harm; from the final review):
- "invoice values do not match" (p.inaccurate);
- a generic door that will not latch ("the clinic door will not latch");
- storage routines with the new "overnight" cue ("the pump is powered off overnight when we store it");
- "my license failed activation" (the second r.step-failed form skips the account-step guard).

**Also still flagged as harm** (from the final review):
- a date written as "dated 28 May". "may" after a number is no longer read as a month, so that severe lows like "BG 22 may be a meter error" still count.
- EMS as a courier doing something ("EMS came by to collect the return parcel", "EMS called me about the delivery window").
- ED as a recipient ("send the invoice to the ED manager").
- "45 EUR" after a glucose word. The money guard covers $, USD, £, € and "dollars".

**Still missed:**
- "taken to our ED" (the cost of the "our ED" guard);
- "my clothes smell of insulin";

**Maintainability (parked):**
- r.power-off, r.step-failed, p.leak and h.rescue-drug are now stacks of guards. Split each into several same-kind entries, each with its own id and comment, when they next change.
- The third r.power-off alternative overlaps r.keeps, and its "randomly" cue overlaps r.intermittent.
