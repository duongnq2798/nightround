# Nightround Plan 5 handoff: the Rovo agent, the MCP tools, the skills and the Automation action

Written 3 Dec 2026 (UTC) at the end of [Plan 5](2026-12-02-nightround-plan-5-rovo-mcp.md), branch `plan-5-rovo-mcp`. Plan 6 starts from this file. All proof is in [the evidence folder](2026-12-02-nightround-plan-5-evidence/README.md); site hostnames, account IDs, cloud IDs, emails and web trigger URLs are masked there, and the demo site is `<demo-site>`. The Jira user who ran the live steps is "the demo user". Spec §20 records what was built and what the live run found.

## Summary

1. `apps/forge` gained 8 read-only `GET` actions, the Rovo agent "Complaint Auditor" that uses them, one `rovo:mcp` server that exposes them as MCP tools, 3 skills in the agentskills.io format, and the Automation action "Check complaint determination" with a UI Kit form.
2. `examples/` holds the Jira, Zendesk and Freshdesk samples, three Automation recipes and the Claude Code MCP config; wizard step 5 tells an admin how to turn the tools on and connect Claude Code.
3. Plan 4's carried items are built: dismissals carry forward while the text is unchanged (R15), a request the batch read drops counts as `skipped` (R16), the Night round page's first call is light (R17), and the copy fixes R18 to R21.
4. It is deployed to the development environment of `<demo-site>` as version 3.11.0. Every deploy was a minor version of major 3 (3.6.0 to 3.11.0); no scope was added, so no `install --upgrade` was needed.
5. Every surface ran live on 2 Dec: Claude Code listed the 8 tools and called three of them as the signed-in user; a skill ran headless in Claude Code and guided the agent in Rovo; the agent answered its three starters and held the line on reportability; an Automation rule ran the action. The live run found four defects (F13-1 to F13-4), each fixed test first, redeployed and checked again.
6. 1,631 tests pass and `npm run check` passes.

## Done means, item by item

| Item from the plan | Result | Evidence |
|---|---|---|
| The plan is committed | PASS: `0594bbf` | [the plan](2026-12-02-nightround-plan-5-rovo-mcp.md) |
| The first `ALTER TABLE` (R22) | PASS: `v010` to `v012` applied on the first deploy (3.6.0); the fallback tables were not built; Plan 4 data stayed readable | `t1-deploy`, `t1-migrations`, `t1-page-check` |
| 8 `GET` actions, as the user, filtered by view permission (R1 to R7) | PASS in tests (every action test runs on `userOnly`); live from MCP and Rovo, no `asApp` refusal | `t13-mcp-tools`, `t13-agent`, `t13-logs` |
| The agent `complaint-auditor` (R8) | PASS: each starter called its action; "Is CORV-418 reportable to the FDA?" answered that a person must assess it. F13-2 and F13-3 fixed in the prompt | `t13-agent`, `t13-fix` |
| `rovo:mcp` `nightround-mcp` (R9) | PASS: after Enable tools and `/mcp`, Claude Code listed the 8 tools as `mcp__nightround__<key>_development` and called 3 | `t13-mcp`, `t13-mcp-tools` |
| 3 skills and their test (R10) | PASS: `lot-investigation` headless in Claude Code (with `Skill` allowed), `complaint-triage` in Rovo ("Read Skills for agents") | `t13-skills` |
| The Automation action and its form (R11) | PASS after F13-4: runs gave `COMPLAINT, true, 0, reviewer` and `NONE, false`; CORV-99999 refused with its message; `{{issue.key}}` kept on 13 of 13 keystroke checks | `t13-automation` |
| `examples/` (R12) | PASS in tests: the samples scan with the CLI, the recipes use exactly the action's outputs, the MCP config names the server and app | `apps/forge/test/examples.test.ts`; `t12-docs` for the export columns |
| Wizard step 5 (R13) | PASS: status "Optional", the admin path, the command with the app ID, `/mcp`; Task 14 made the command reachable by keyboard | `t13-wizard-mcp`, `t14-a11y` |
| Scopes and version (R14) | PASS: no scope added; 3.6.0 to 3.11.0, all minor | `t13-install`, `t14-deploy`, `t15-deploy` |
| React 18.3.1 for the UI Kit form and Custom UI (R11) | PASS: the three pages render; the fallback workspace was not needed | `t13-smoke`, `t10-packages` |
| A fresh demo reload (R19) | PASS: Remove demo data, the trash-held key named on Create, the trash deletion, 418 loaded in 6.8 min, devices, gate | `t13-reload` |
| B1, a dismissal carries forward (R15) | PASS live: CORV-370 dismissed in round #1 with "Checked: a how-to question."; round #2 showed it dismissed with no checkbox and "Dismissed in night round #1 by <the demo user> on 2026-12-03: Checked: a how-to question."; in the export `carried_from` is 1 on that row only. Round #2: 12.0 s, 0 LLM calls, the same 7 + 4 | `t13-night-round` |
| B2, `skipped` (R16) | PASS live: the 3 Dec round logged `reviewed 412, skipped 0`; a dropped request is pinned in tests | `t13-night-round` |
| B3, the light first `getNightRound` (R17) | PASS: the page's load fell from a warm median of 2,015 ms (Plan 4, 3.4.0) to 1,503 ms | `t13-queue-perf` |
| B4, the agent-role hint on a failed load (R18) | PASS in tests (copy only) | |
| B5, the trash-held key in the wizard (R19) | PASS live | `t13-reload` |
| B6, the Lots window labels (R20) | PASS live: the Lots tab names its 30-day window | `t13-lots` |
| B7, a failed reopen chunk refetches and says "Reload the page and try again." (R21) | PASS in tests; not provoked live | |
| The main complaint and Consider CAPA | PASS: CORV-418 COMPLAINT; lot 2406A at 3 complaints in 30 days, "Consider CAPA" | `t13-lots` |
| Each action ≤ 10 s and ≤ 60,000 characters | PASS: 16 calls, max 2,456 ms, max 7,568 characters; inputs arrive at the top level | `t13-logs` |
| A full scan of the 412 demo requests ≤ 120 s, ≤ 30 LLM calls | PASS: 3 Dec, 412 reviewed, 2 already evaluated, 7 + 4 held, 84 s, 19 LLM calls. The 84 s includes one Forge SQL platform error that the queue retried | `t13-night-round` |
| The Night round page's load ≤ 1,800 ms median | PASS: 1,503 ms median over 5 warm reloads (max 1,859 ms); 1,648 ms over all 12 measured runs. Some runs lost time before Jira started the app's frame, or to another process holding the CPU; every attempt is recorded | `t13-queue-perf` |
| Each Custom UI build ≤ 200 KB gzip | PASS: panel 128.2 KB, admin 129.7 KB, queue 132.7 KB | `t10-bundle`, `t15-bundle` |
| Design review and accessibility, both themes | PASS with gaps: light pass fixed 4 findings (3.10.0); the screens with a round and the dark pass found nothing to change. 375 px NOT MEASURED; "Findings loaded." pinned in tests, not heard live | `t14-design-critique`, `t14-a11y` |
| `npm run check` passes | PASS: lint, build, 1,631 tests, dev set 10/10 at 25.0% false alarm, second dev set 22/24 at 18.8% | `t15-tests` |
| The PR is open | PASS: [PR #5](https://github.com/duongnq2798/nightround/pull/5), against `main` after PR #4 merged | |

## Rulings held or changed

Every ruling is in the plan's ledger with its reason and its cost if wrong. These are the ones Plan 6 inherits:

- **One React.** `apps/forge` moved to React 18.3.1, so the UI Kit form and the Custom UI pages share one React. The R11 fallback workspace was not built; the panel stall seen once in Step 3 did not come back.
- **No migration fallback.** `ALTER TABLE ... ADD COLUMN` works on live Forge SQL, so the R22 fallback tables were not built.
- **R4a.** `get-night-round-results` refuses when the caller can view no request of the project, because the counts of a project the caller cannot browse would leak.
- **The action log names inputs, never values** (N5). It is how Step 15 proved inputs arrive at the top level.
- **The daily cap holds.** Step 5 moved to after 00:00 UTC on 3 Dec, because the site-wide cap of 3 night rounds a day (`MAX_SCANS_PER_DAY`) was used up and Remove demo data does not reset it, by design. The cap was not loosened.
- **A headless skill needs `Skill` allowed.** In `claude -p` mode the Skill tool needs its own permission: `--allowedTools "mcp__nightround Skill"`. The README and `examples/` say so.
- **The agent quotes identifiers, never builds them** (F13-2), and says so when an action returns no triage or determination instead of reading a request from its summary (F13-3).
- **The Automation form is a UI Kit `Form`** (F13-4), and it submits the saved value or `{{issue.key}}` once on mount.
- **I2 is not a defect on this evidence.** Live, a Jira search on a project the caller cannot see answers 200 with no issues, so R4a's refusal reaches the caller. Not tried live with a user who cannot browse CORV, since the site has one user.

## Deviations from the plan

- Step 5 (two night rounds) and Step 14 (page timing) ran on 3 Dec instead of 2 Dec, after the daily cap reset.
- 375 px was **not measured**: the browser tool cannot change the viewport (its width stays 1,920 px when the window is resized).
- The final review's I1 fix was deployed as 3.11.0 after Task 14's 3.10.0.
- The actor identity of the Automation rule was not separated from the demo user, because the site has one user.

## What the live run found

| ID | Finding | Fix | Checked again |
|---|---|---|---|
| F13-1 | A triage cache hit reused the quote times of the first request with the same text, so a reloaded CORV-418 showed quotes dated before it existed | Restamp each quote's time from the current request on a cache hit (`724e21b`) | 3.8.0, `t13-fix` |
| F13-2 | The agent assembled a UDI string from the complaint file's fields, and got it wrong | Agent prompt: quote identifiers only as an action returns them (`41f64f8`) | 3.8.0, `t13-fix` |
| F13-3 | With no triage and no determination, the agent characterised CORV-123 from its summary | Same prompt fix: say there is none and leave the reading to a person (`41f64f8`) | 3.8.0, `t13-fix` |
| F13-4 | Automation's Next did nothing on the action's form | The form became a UI Kit `Form` whose submit calls `view.submit` (`7dce27f`) | 3.9.0, `t13-automation` |

## Final review

One whole-branch review on the most capable model: 0 Critical, 2 Important, 7 Minor.

- **I1, fixed.** The complaint file's timeline sorted times with different UTC offsets as text, so a request created at `+0700` could sort after a later UTC record. Each time is now turned into a UTC instant before the sort, test first (`06451ee`), deployed as 3.11.0 and checked from Claude Code (`t15-review-check`).
- **I2, not a defect** on the live evidence above.
- **M7, fixed.** The local Windows profile path in the plan files of Plans 3 to 5 is now written `<home>`.
- **M1 to M6, recorded and moved to Plan 6** (below). None changes what a person is told about a complaint.

## Moved to Plan 6

1. M1: `parse-udi` cuts its lists at 50 and does not say how many more there were. Return `udisMore` and `lotsMore`.
2. M2: a refusal lists the protected project keys, including keys of projects the caller cannot view. List only the keys the caller can view.
3. M3: `get-complaint-file` returns the reviewer's rationale, up to 2,000 characters, which can carry ticket text. Cut it to 300 characters, like a quote.
4. M4: the `night-round-review` skill says "ask for a narrower question", but nothing narrows `get-night-round-results`. Change the skill text or add a filter.
5. M5: visibility checks over long lists run as sequential searches of 100 keys. Cap them, or run them in parallel within the time limit.
6. M6: the Automation form saves an empty request key when the field is cleared. Submit on change only when the trimmed value is not empty.
7. 375 px for the three pages, with a tool that can set the viewport.
8. A live check of R4a with a second user who cannot browse CORV.
9. Plan 6's own scope: the Health tab, the judge path from an empty site in under 5 minutes, Runs on Atlassian.

## Open items for the user

- The Claude Code sign-in on the builder's machine expires between 8 and 11 Dec; run `claude auth login` before the MCP part of the video.
- The submission still needs a public YouTube video under 5 minutes, the production deploy with its installation link, and the Devpost form. The draft is in `docs/submission/devpost-draft.md`.

## How to run it again

```bash
npm ci
npm run check                      # lint, build, 1,631 tests, both dev-set gates
cd apps/forge
forge deploy -e development        # minor version of major 3; no scope change, no install --upgrade
forge logs -e development --since 15m
```

Then, on the site: Apps, **Nightround setup**, steps 1 to 4 (about 7 minutes of demo data); CORV, Queues, **Night round**, **Start night round** (at most 3 rounds a day, site-wide); wizard step 5 and `claude mcp add --transport http nightround https://mcp.atlassian.com/forge/7d76671e-1b94-44a5-a0b5-78e5950f669b`, then `/mcp` in Claude Code.
