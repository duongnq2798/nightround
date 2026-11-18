# forge-probe

A throwaway Forge app for the Plan 2 spikes (`docs/superpowers/plans/2026-11-18-nightround-plan-2-spikes.md`). Plan 3 deletes it once `apps/forge` exists.

Every probe is an op in `src/ops/`. An op runs as the app through the web trigger, or as the signed-in user from the "Nightround probe" admin page (Jira settings, Apps). Both entry points store each op's last result in Forge storage.

    bash apps/forge-probe/probe.sh ping                        # runs as the app
    bash apps/forge-probe/probe.sh last '{"op":"s5-assets"}'   # the last admin-page run of s5-assets

`.probe-url` holds the web trigger URL. It is gitignored, because anyone with the URL can run every op as the app.

The Atlassian CLI is a devDependency here. Run it as `npx forge …` from this folder; a bare `forge` may be another tool.
