// The wizard's demo load as a loop over the service's batches (rulings 1 to 3). No DOM and no
// bridge: the page passes its calls in, so Vitest drives it with a fake service.
import type { WizardState } from '../../../../src/api-types';
import { DEMO_BATCH_SIZE, RESUME_DELAY_MS } from './wizard-labels';

/** The loadDemoBatch reply (services/wizard.ts DemoBatchResult). */
export interface BatchReply {
  batch: number;
  batches: number;
  created: number;
  skipped: number;
  retryAfter: number | null;
}

export type LoadEvent =
  | { kind: 'progress'; loaded: number; total: number }
  | { kind: 'slowdown'; seconds: number }
  | { kind: 'resuming' }
  | { kind: 'finishing' };

export interface LoadPorts {
  loadBatch(batch: number): Promise<BatchReply>;
  finish(): Promise<WizardState>;
  sleep(ms: number): Promise<void>;
  onEvent(event: LoadEvent): void;
}

/**
 * Slow-downs in a row on one batch before the load stops. Every call renews the seeding lease,
 * which mutes triage, so a load that Jira keeps refusing must not go on forever.
 */
export const MAX_SLOWDOWNS = 10;

/**
 * Loads the batches after `from.loaded`, one after another, then finishes the load. A reply with
 * `retryAfter` waits that many seconds, counting down, and calls the same batch again. The first
 * error stops the loop and is thrown as the service said it.
 */
export async function runDemoLoad(
  from: { loaded: number; total: number },
  ports: LoadPorts,
): Promise<WizardState> {
  let batches = Math.ceil(from.total / DEMO_BATCH_SIZE);
  // The service counts whole batches, so the next one follows what is loaded; nothing is left
  // when every request is in (the last batch is shorter than the others).
  let batch =
    from.loaded >= from.total ? batches + 1 : Math.floor(from.loaded / DEMO_BATCH_SIZE) + 1;
  let slowdowns = 0;
  ports.onEvent({ kind: 'progress', loaded: from.loaded, total: from.total });
  while (batch <= batches) {
    const reply = await ports.loadBatch(batch);
    batches = reply.batches;
    if (reply.retryAfter !== null) {
      slowdowns += 1;
      if (slowdowns > MAX_SLOWDOWNS) {
        throw new Error('Jira kept asking us to slow down. Wait a few minutes, then resume.');
      }
      for (let left = Math.max(1, Math.ceil(reply.retryAfter)); left > 0; left--) {
        ports.onEvent({ kind: 'slowdown', seconds: left });
        await ports.sleep(1000);
      }
      continue;
    }
    slowdowns = 0;
    const loaded = Math.min(from.total, reply.batch * DEMO_BATCH_SIZE);
    ports.onEvent({ kind: 'progress', loaded, total: from.total });
    batch += 1;
  }
  ports.onEvent({ kind: 'finishing' });
  return ports.finish();
}

/**
 * Ruling 2: Resume waits first, because the service finds the requests a cut-off batch created
 * with a search that is eventually consistent. It then reads the true state and loads from there.
 */
export async function resumeDemoLoad(
  ports: LoadPorts & { readState(): Promise<WizardState> },
): Promise<WizardState> {
  ports.onEvent({ kind: 'resuming' });
  await ports.sleep(RESUME_DELAY_MS);
  const state = await ports.readState();
  if (state.demo.finishedAt) return state;
  return runDemoLoad(state.demo, ports);
}
