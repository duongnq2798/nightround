// User-facing text shared by the services and the Custom UI. No imports: the UI bundles this file.

export const REVIEWER_REQUIRED = 'A complaint reviewer must decide.';

export const FAST_PATH_RATIONALE =
  'Routine request: no allegation of a device deficiency and no harm signal. Screened by Nightround triage and confirmed by the agent.';

/** The validator's message (spec §6.1). */
export const GATE_ERROR_MESSAGE =
  'A complaint determination by a designated reviewer is required before resolving (ISO 13485 §8.2.2).';

/** Text that identifies the gate in a Jira error reply. */
export const GATE_MARKER = 'ISO 13485';
