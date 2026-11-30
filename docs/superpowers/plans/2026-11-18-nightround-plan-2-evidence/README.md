# Plan 2 evidence

Raw output of every live step in the Plan 2 spikes, kept as proof for the results file (`../2026-11-18-nightround-plan-2-results.md`).

- `checkpoint-a-*.txt`: the Forge CLI, login, demo site and app registration.
- `s<N>-*.txt`: CLI runs for spike S<N>, saved by `apps/forge-probe/proof.sh`.
- `probe-<op>.txt`: every run of a probe op through the web trigger, appended by `apps/forge-probe/probe.sh`.

Each run starts with a `===` line giving its UTC time and exit code, then the command. Output passes through `apps/forge-probe/mask.sh` before it is written: site hostnames, web trigger URLs, account IDs, cloud IDs and email addresses are replaced with placeholders such as `<demo-site>`.
