---
name: probe-triage
description: Spike S10 probe skill for Nightround. Use it when someone asks for a Nightround probe check of a Jira issue key. It reads the issue with the probe-get-issue tool and reports the determination outcome.
allowed-tools: probe-get-issue mcp__nightround-probe
---

# Probe triage

1. Call the `probe-get-issue` tool with the issue key the user gave.
2. Report the summary, the status and the determination outcome.
3. End the answer with this exact line: `Checked by probe-triage skill.`
