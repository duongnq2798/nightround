import { Queue } from '@forge/events';
import { QUEUES } from '../keys';
import type { QueuePort } from '../ports';

const triageQueue = new Queue({ key: QUEUES.triage });
const evalQueue = new Queue({ key: QUEUES.eval });

export const forgeQueue: QueuePort = {
  /** One job at a time per issue, so two triage jobs never race on one ticket (Review Focus 2). */
  async pushTriage(job) {
    await triageQueue.push({ body: { ...job }, concurrency: { key: job.issueKey, limit: 1 } });
  },
  async pushEval(job) {
    await evalQueue.push({ body: { ...job } });
  },
};
