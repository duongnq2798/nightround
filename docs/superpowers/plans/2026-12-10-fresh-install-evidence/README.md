# Fresh-install check, 10 December 2026

The production version had never been installed before this check. These files record installing it from the installation link on a brand-new Jira Service Management site, walking `docs/judges.md`, the blocker that turned up, and the fix.

| File | What it shows |
|---|---|
| [t4-judge-path.txt](t4-judge-path.txt) | Both runs of the judge path, with times and findings F1 to F4 |
| [t1-install-list.txt](t1-install-list.txt) | `forge install list` after the install and after the fix: production installed, up to date |
| [t2-deploy-dev.txt](t2-deploy-dev.txt) | The fix deployed to development, 3.17.0 |
| [t3-deploy-prod.txt](t3-deploy-prod.txt) | The fix deployed to production from `main`, 2.1.0 |
| [t5-deploy-dev-rovo-plain-keys.txt](t5-deploy-dev-rovo-plain-keys.txt) | The Rovo plain-key rule deployed to development, 3.18.0 |
| [t6-devpost-video.txt](t6-devpost-video.txt) | The live demo video checked as public and linked on Devpost |
| [t7-deploy-prod-rovo-plain-keys.txt](t7-deploy-prod-rovo-plain-keys.txt) | The Rovo plain-key rule deployed to production, 2.2.0, eligible for Runs on Atlassian |
| [t8-tests.txt](t8-tests.txt) | `npm run check` on `main`: 1,731 tests and both dev-set gates pass |

Findings:

- **F1, docs.** Nightround setup is an admin page: Settings, then Marketplace apps, then Nightround setup under Apps. `docs/judges.md` and the Devpost draft said "Apps, then Nightround setup". Both are corrected.
- **F2, blocker, fixed.** A fresh install names no complaint reviewer, so CORV-418's panel showed no determination form and the path stopped at step 7. "Set up the demo" now names the admin who runs it (59b57cd, PR #14), and the second run passed end to end.
- **F3, minor, open.** The Settings form keeps the reviewers it loaded with until the page is reloaded. Saving it with nobody listed names the saver, so nothing breaks.
- **F4, note.** The second round listed 8 possible missed complaints, not 7: one borderline "Complaint possible". Nothing was tuned.
