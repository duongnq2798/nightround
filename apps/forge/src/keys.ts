/** Names the code and manifest.yml share; test/manifest.test.ts keeps them in step. */
export const QUEUES = { triage: 'triage-queue', eval: 'eval-queue', scan: 'scan-queue' } as const;

/** The Forge Realtime channel the Night round publishes progress on (counts and scan ID only). */
export const REALTIME_CHANNEL = 'nightround-scan';
