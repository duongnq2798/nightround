# p3: the index migrations failed live on development, and the fix

Date: 11 Dec 2026, development environment, demo site.

1. Deployed 4.0.0 (new scope `report:personal-data`, so a major version, approved with `--approve MAJOR_VERSION_RULE`) and upgraded the site's installation (`p1-deploy-dev.txt`).
2. The first panel load after the upgrade ran migrations v016 to v020 (`CREATE INDEX` on the five account columns). The call timed out ("Function timed out. Limit of 25.00 seconds") and the log shows "schema migration failed: Failed to execute migration with name v018_index_finding_closed_by".
3. Every later SQL call failed at the migration step ("Failed to execute migration with name v020_index_reportability_decided_by"), so the panel showed "Nightround did not load". `@forge/sql` runs a migration's DDL and records it in a separate step; a call that dies in between leaves the index built and the migration unrecorded, and a plain `CREATE INDEX` then fails on every retry. The independent re-review had predicted this (finding N1).
4. Fix: every index migration is `CREATE INDEX IF NOT EXISTS`, with a test that fails on any index migration without it. Deployed as 4.1.0 (`p2-deploy-dev-index-fix.txt`).
5. The next panel load on CORV-418 ran the remaining migrations and showed the full panel: the reporting clocks, the EU MDR decision with "Change decision", and the determination record.

Production never ran these migrations: it was on 2.4.0, without them, throughout.
