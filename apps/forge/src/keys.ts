/** Names the code and manifest.yml share; test/manifest.test.ts keeps them in step. */
export const QUEUES = { triage: 'triage-queue', eval: 'eval-queue', scan: 'scan-queue' } as const;

/** The Forge Realtime channel the Night round publishes progress on (counts and scan ID only). */
export const REALTIME_CHANNEL = 'nightround-scan';

/** R1: the 8 GET actions, in the order rovo:mcp lists them. */
export const ACTION_KEYS = [
  'find-unevaluated-complaints',
  'get-complaint-file',
  'lot-complaint-summary',
  'get-night-round-results',
  'screen-text',
  'parse-udi',
  'get-determination-status',
  'list-reportability-pending',
] as const;
export const AGENT_KEY = 'complaint-auditor';
export const MCP_KEY = 'nightround-mcp';
/** R11: the Automation action (not an MCP tool: it has a config form and exists for rules). */
export const AUTOMATION_ACTION_KEY = 'check-complaint-determination';
export const AUTOMATION_PROVIDER_KEY = 'nightround-automation';
