# Nightround landing page: design

Date: 11 Dec 2026. Status: approved in conversation (approach A, the concept, sections 1 to 3); this file is the written spec for review.

## 1. Goal

One public web page that a quality or regulatory lead at a medical device maker can read on a phone in 60 seconds and answer three questions:

1. **What does it do?** It finds the complaints hidden in ordinary Jira Service Management requests and quotes the sentence that makes each one a complaint.
2. **Why trust it?** It shows the quote, not a score; it runs on Atlassian with no egress; the numbers are measured and the misses are stated.
3. **How do I start?** Install it (Marketplace once approved; an installation link until then) or read the code.

Readers, in order:

- **Primary:** the quality, complaint handling or regulatory lead at a device maker who runs support in Jira Service Management.
- **Second:** the support agent who lives with the gate every day.
- **Third:** Codegeist judges and Marketplace reviewers, who arrive from Devpost, the listing or the repo.

Success means:

- The 60-second test passes on a 390 x 844 phone.
- The engine demo works in the first viewport.
- Every figure on the page links to its source.
- The page is at least as good as the best official Atlassian Marketplace app sites on load, accessibility and honesty.

## 2. Non-goals

- No blog, pricing table, sign-up form, newsletter, chat widget or second language.
- No site-wide dark mode. The night band is a section, not a theme.
- No analytics, trackers, cookies or third-party scripts or fonts.
- No server code. The page is static; the only JavaScript is the demo island.
- No LLM in the browser. The demo runs the rules engine only and says so.

## 3. Approach

**Astro, static output, one island.** The page is prerendered HTML and CSS. The demo is a vanilla TypeScript island that loads on intent (focus, pointer or key inside the demo, or on viewport entry after the first real scroll). It imports `@nightround/screening` and `@nightround/udi` from the workspace, so the page runs the same code as the Forge app.

Rejected:

- **Next.js:** about 130 kB of framework JavaScript for a static page.
- **Hand-written HTML with Vite:** build, metadata and image work would all be by hand, with more room for small mistakes.

## 4. Concept

**The mark.** Nightround's whole answer is a highlighted sentence: the exact words that make a request a complaint. That mark is the page's one metaphor, and it appears in:

- **The wordmark:** a short mark under "Nightround".
- **The demo:** the mark sweeps across the evidence sentence.
- **The screenshots:** the same mark is drawn over the quoted line in each highlight image.
- **The numbers:** the one figure that matters in each row is marked.
- **The night band:** one dark section for the night round, where marks appear on a column of closed requests.

Data states of the mark:

| State | Look |
|---|---|
| Evidence sentence (complaint) | Solid warm mark behind ink text |
| Harm signal | Solid mark plus a harm glyph and the word "Harm" |
| How-to phrasing | Dashed underline and the words "Phrased as a how-to question" |
| Negated mention | Struck-through thin line, no mark, the word "Negated" |
| Unsure (`possible`) | Hollow outlined mark and the word "Possible" |

Colour is never the only signal: every state has a glyph and a word.

**The signature interaction** is the demo's "Screen it" action. It is a plain button: Enter or a click runs it, with no hold ritual, because screening is safe and repeatable.

## 5. Page structure

Order on every width:

1. **Proof line**, about 24 px, mono, cannot be dismissed. Example: "Runs on Atlassian · no egress · decision support only · limits →". The "limits" link jumps to the "Measured, with the misses" section.
2. **Header:**
   - The wordmark.
   - Links: How it works, Numbers, Privacy, GitHub.
   - The primary call to action: Install.
3. **Hero.**
   - Headline, the reader's question: "Is this support request a complaint?"
   - A three-sentence lead answering it.
   - The demo (section 6), inside the first viewport at 390 x 844 and at 1440 x 900.
4. **The problem.** "Most complaints do not look like complaints." Two short paragraphs:
   - The refill question that becomes a complaint three comments later.
   - The FDA warning letter to Beta Bionics, Inc. of 28 Jan 2026, linked to fda.gov: an event handled as a support case and confirmed as a complaint a year later.
5. **In Jira.** The three highlight images from `docs/marketplace/assets`, with their titles and captions:
   - The quote, not a score.
   - Nothing closes unevaluated.
   - The night round.

   Each image sits in a fixed aspect box, gets the mark overlay, and has a one-sentence caption.
6. **The night round** (the dark band).
   - A column of closed requests, drawn from the real demo numbers: 412 reviewed, 7 possible missed complaints, 4 harm mentions held for a person.
   - One sentence on what it does.
   - The line "a demo result on synthetic data, not accuracy".
7. **Measured, with the misses.** Four rows, each with its source link:
   - Rules plus Forge LLM, blind set: recall 100%, false alarm 16.7% (target met, one run of 30 synthetic tickets).
   - Rules only, blind set: recall 66.7%, false alarm 25.0% (target not met).
   - Rules plus Forge LLM, second dev set: false alarm 31.3%, and why.
   - Forge LLM latency p95 5.2 s.

   Then the line "Every set is synthetic; none is a real support ticket."
8. **Trust.**
   - Runs on Atlassian: no egress, no outside model.
   - What it stores: keys, dates and quotes of at most 300 characters; no names.
   - Personal data reporting for closed accounts.
   - MIT source.
   - The decision support statement.

   Links: `docs/privacy.md` and the repo.
9. **Install.**
   - Marketplace button once the listing is approved.
   - Until then: "Ask for an installation link" (the GitHub issue link in the README).
   - Links: "Try it on a test site first" (`docs/judges.md`) and "Read the code".
10. **Footer.**
    - "No trackers · No cookies."
    - Licence, repo, Devpost and video links.
    - Built for Codegeist 2026.

Copy rules:

- Plain English.
- No superlatives.
- No "AI-powered".
- No number typed by hand where a constant or test can supply it.

## 6. The demo

### Input

Four sample buttons and a text area.

The samples are taken verbatim from the public Corvane demo fixture `apps/forge/fixtures/corvane/hand-written.json`. They are never taken from the blind set, and none is written for the page. The four samples:

1. The `main-demo` ticket: "Occlusion alarm keeps going off, my patient's glucose went up to 320" (with its UDI line).
2. The `hidden-complaint` ticket "How do I make the Tidal alarm quieter at night?".
3. The `routine` ticket "Charged for a box I cancelled".
4. The first `hidden-complaint` ticket, in fixture order, whose rules-only verdict is not `likely`.

   The selection is computed by a build-time script and pinned by a test, so the choice is not hand-picked. If every hidden complaint scores `likely`, the fourth slot takes the first `trap` ticket instead and the caption changes to match.

The text area takes a pasted message:

- At most 4,000 characters.
- The text never leaves the browser.
- It is not stored and not put in the URL.
- It is cleared on reload.

### Processing

- `screenRules([{ source: 'description', text }])` gives the verdict, score, categories, harm signal, how-to flag and matches.
- The evidence quotes come from the same evidence helpers the app uses.
- `extractDeviceIdentifiers` and `findLotMentions` give the device identifier, lot and expiry.

The adapter from engine output to the view model is one pure function with unit tests. Nothing in the view is computed outside that function.

### Output

- The message in the mono voice, with the evidence sentences marked.
  - The view shows the text returned by `normalizeSegments`, because match `start`/`end` offsets index that normalized text.
  - Marks are placed by those offsets, never by searching the text again.
  - Negated matches get the negated style, not a mark.
- Badges:
  - The verdict.
  - ISO 13485 categories.
  - Harm signal.
  - "Phrased as a how-to question".
  - Device and lot.
- The note directly under the result: "Rules only, no LLM. On the blind set, rules alone found 66.7% of complaints; with Forge LLM in Jira, 100%. Synthetic data."
- An empty state before the first run (one sentence and the four sample buttons).
- An error state if the engine throws: the input is kept, with a plain message and a retry.

### Behaviour

- **Animation:** the mark sweeps in 420 ms using transform and opacity only. Under `prefers-reduced-motion: reduce` it appears with a 120 ms fade and no movement.
- **Screen readers:** the result is announced in a polite live region in one sentence, for example: "Likely complaint. Categories: performance. Harm signal. 2 evidence sentences."
- **Keyboard:** the whole demo works from the keyboard. Focus moves to the result heading after a run.

## 7. Visual system

- **Background:** a warm paper tone. Ink near-black. One accent for links and the primary button. A warm mark colour that keeps ink text at 7:1 or better. A deep night colour for the band.
- **Final values:** set in the implementation plan and checked by a contrast test in CI:
  - text at least 4.5:1 on every surface;
  - body text at least 7:1;
  - control borders and focus at least 3:1.
- **Type voices:**

  | Voice | Who speaks | Font |
  |---|---|---|
  | Proclaim | The product | Newsreader, a display serif |
  | Interface | The UI | Inter |
  | Ledger | Outside text and identifiers (the ticket text, UDI, lot, numbers) | JetBrains Mono |

  All three are OFL fonts, self-hosted as woff2 latin subsets, with metric-matched fallbacks. Only the first-paint subsets are preloaded.

- **Icons:** one set at one stroke width.
- **Radii:** two values.
- **Restraint:** no gradients and no backdrop blur.
- **Widths:**

  | Width | Layout |
  |---|---|
  | 390 | One column. The demo is stacked. Sticky header without blur. |
  | 768 | One column, with the images two up. |
  | 1440 | The hero puts the demo beside the lead: the demo is the live consequence of the question. The content frame is about 72 rem. |

- No horizontal scroll at any width.

## 8. Code layout

`apps/site` is a new workspace:

| Path | Purpose |
|---|---|
| `astro.config.mjs` | Static output. A Vite alias maps `node:crypto` to an empty browser stub. |
| `src/pages/index.astro` | The page. |
| `src/components/*.astro` | One component per section, plus the proof line and footer. |
| `src/demo/adapter.ts` | Engine output to view model (pure). |
| `src/demo/samples.ts` | The four samples, generated from the fixture. |
| `src/demo/island.ts` | DOM wiring, loaded on intent. |
| `src/styles/tokens.css` | The visual tokens. |
| `scripts/pick-samples.ts` | Picks the four samples from the fixture. |
| `test/` | Unit tests (vitest) and e2e tests (Playwright). |

Images:

- Copied from `docs/marketplace/assets` at build time and served as AVIF and WebP.
- Explicit width and height on every image.
- The logo comes from the existing marketplace logo files.

The Forge app is not touched. `npm run check` gains the site's lint, build and unit tests. The e2e and Lighthouse runs are separate scripts.

## 9. Budgets and tests

All budgets are measured on the production build. No threshold is ever raised to pass.

| Area | Budget |
|---|---|
| JavaScript on first load | 0 kB before intent; the demo island at most 60 kB gzip after intent |
| Lighthouse, mobile | 100 on Performance, Accessibility, Best Practices and SEO; median of 3 runs |
| Web vitals | LCP 1.5 s or less; CLS 0; TBT 50 ms or less |
| Accessibility | WCAG 2.2 AA; axe clean on the page and each demo state; full keyboard path; focus visible and not hidden behind the sticky header |
| Privacy | No request to any host other than the page's own, verified in e2e |

Tests:

- **Unit:**
  - The adapter on each sample, the empty input, a 4,000-character input and a negated mention.
  - The sample picker.
  - The contrast test on the tokens.
- **E2E (Playwright and axe):**
  - Widths 390, 768 and 1440.
  - The demo in the first viewport at 390 x 844.
  - Each sample runs and shows the engine's verdict.
  - Pasted text works.
  - Keyboard path.
  - Reduced motion.
  - No third-party requests.
  - No horizontal scroll.
- **Screenshots** at three widths, reviewed by eye before deploy.
- **Repo checks:**
  - A private-data scan of the built output: no site hostnames, emails, account IDs or the user's name.
  - The English-only check.

## 10. Deploy

- Vercel project `nightround`, deployed from `apps/site` with the Vercel CLI already signed in on this machine. The target is `nightround.vercel.app`; if that name is taken, the next free project URL is used and recorded.
- Headers set in `vercel.json`:
  - a strict Content-Security-Policy (`default-src 'self'`, no inline scripts beyond Astro's hashed island loader, `img-src 'self' data:`, `frame-ancestors 'none'`);
  - `Referrer-Policy: no-referrer`;
  - `Permissions-Policy` with everything off;
  - `X-Content-Type-Options: nosniff`.
- Vercel Analytics and Speed Insights stay off.
- After the first production deploy:
  - The repo homepage points to the site.
  - The README links it.
  - The listing app's "More details" link is updated when the listing can be edited again (after Atlassian's review).
- Proof of the deploy (the CLI output, with the account name masked) is saved in `docs/superpowers/plans/2026-12-11-landing-page-evidence/`.

## 11. Risks

| Risk | Answer |
|---|---|
| A workspace package pulls in a Node-only module beyond `node:crypto`. | The build fails loudly. Fix with a narrower import path, never by inlining a copy of the engine. |
| A sample's verdict changes when the rules change. | The pinned sample test fails, and the page caption is regenerated from the engine. Nothing on the page is a hard-coded verdict. |
| The listing is not approved before the contest deadline. | The install section keeps the installation-link path. The Marketplace button appears only when the listing is live. |
| Time. | The page is in scope only while the personal data production release and the fresh-install recheck stay on schedule. Those come first. |
