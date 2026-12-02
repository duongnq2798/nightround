# Examples

Files to try Nightround with, outside Jira and inside it. Nightround is decision support. It is not validated software, it does not replace the person responsible for complaint handling, and it files nothing with any regulator.

## Help desk exports for `nightround scan`

| File | Help desk | Command |
| --- | --- | --- |
| `jira-export-sample.csv` | Jira Service Management CSV export | `npx nightround scan examples/jira-export-sample.csv` |
| `zendesk/zendesk-export-sample.csv` | Zendesk | `npx nightround scan examples/zendesk/zendesk-export-sample.csv --format csv --map "$(cat examples/zendesk/map.txt)"` |
| `freshdesk/freshdesk-export-sample.csv` | Freshdesk | `npx nightround scan examples/freshdesk/freshdesk-export-sample.csv --format csv --map "$(cat examples/freshdesk/map.txt)"` |

Zendesk's built-in CSV export leaves out the description. Export a view or a report that includes it, with these column names, or map the names your export uses.

Each holds the same 6 fictional closed tickets: the scan reviews 6, finds 2 possible missed complaints, and 1 of them has a harm signal. A `map.txt` names the columns: `id`, `summary`, `text` (repeat it for more text columns) and `closed`.

## Automation rules

`automation/` holds three rules to build by hand with Nightround's **Check complaint determination** action. Later steps read its outputs as `{{fetchedNightroundComplaint.outcome}}`, `.reportabilityNeeded`, `.daysSinceDayZero`, `.decidedAt` and `.path`.

## MCP

`mcp/claude-code.mcp.json` adds the Nightround tools to Claude Code as the server `nightround`. A site admin turns the tools on first (Atlassian Administration, Connected apps, Nightround, Details, Tools, Enable tools); then run `/mcp` in Claude Code and sign in. Keep the server name `nightround`: the skills in `apps/forge/skills/` pre-approve `mcp__nightround`.
