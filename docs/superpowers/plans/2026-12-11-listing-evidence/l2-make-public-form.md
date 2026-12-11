# L2. Make App Public form for the listing app (11 Dec 2026)

The Marketplace listing uses the separate listing app (c289e5e3-73b8-4bb5-a90a-f7df5669caf0, Marketplace app 1808863269). Its production code is the same as main (see l1). Marketplace Hub created version 2.1.0 (build 2001000) from that deploy; the "Make App Public" wizard runs on that version.

## Page design

- Hero: the YouTube demo video (ZVhrakYph78).
- Three highlights, each 1840 x 900, captured from the production install on the fresh test site:

| # | Title | Image |
|---|---|---|
| 1 | The quote, not a score | `docs/marketplace/assets/highlight-1-quote.png` |
| 2 | Nothing closes unevaluated | `docs/marketplace/assets/highlight-2-clocks.png` |
| 3 | The night round | `docs/marketplace/assets/highlight-3-night-round.png` |

How the images were made: native-resolution tiles of a 1920 x 863 viewport, stitched, cropped to the 1840:900 ratio and scaled by 4 percent. The demo user's name is replaced by "Demo Agent" in the Jira page text and, inside the app frame, in the image; avatars are blurred. No site address is visible.

## Version step

- Release summary: "First public release: triage, Resolve gate, reporting clocks, night round".
- Release notes: the five features, personal data reporting, and the decision support line.
- License: "Commercial - no charge" (the list has no MIT entry; the source code licence link points to the MIT LICENSE in the repo).
- App version supported: No. Nightround is free and supported through GitHub issues.
- End user agreement: the Bonterms Standard End User Agreement, plus provider-specific terms that repeat the decision support statement.
- Documentation, privacy statement, issue tracker and support links point to the public repo.

## State at the end of this step

The form is complete. Submitting it opens "Ready to publish", which asks the publisher to accept the Atlassian Marketplace Publisher Agreement. That acceptance is left to the account owner.
