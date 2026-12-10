# p5: development 4.2.0 after fix rounds 3 and 4

- Deploy: development 4.2.0, a minor version over 4.1.0 (`p4-deploy-dev-round3.txt`).
- `forge logs -e development`: after the N1 fix the remaining index migration ran ("migrations applied", `v020_index_reportability_decided_by`), so Forge SQL accepts `CREATE INDEX IF NOT EXISTS`; no migration error since.
- Admin page, Health tab, demo site: the new "Personal data" section reads "No complete report to Atlassian yet. The daily run sends it, going on where a refused request stopped." and "No closed account is waiting to be erased." Latest errors: "No errors in the last 30 days."
- The first daily run had not fired yet when this was written; its log lines are recorded in a later proof file.
- Final independent re-review of fix rounds 3 and 4: no blocker, no important finding.
