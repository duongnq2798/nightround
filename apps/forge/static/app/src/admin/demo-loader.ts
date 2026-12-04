// The wizard's demo load as a pool over the service's batches (rulings 1 to 3, P5). No DOM and no
// bridge: the page passes its calls in, so Vitest drives it with a fake service.
import type { WizardState } from '../../../../src/api-types';
import { DEMO_BATCH_SIZE, DEMO_PARALLEL, RESUME_DELAY_MS } from './wizard-labels';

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
  | { kind: 'slowdown'; batch: number; seconds: number }
  | { kind: 'retrying'; batch: number }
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

/** Requests in a batch: DEMO_BATCH_SIZE, except the last, which holds what is left. */
const batchSize = (batch: number, total: number) =>
  Math.max(0, Math.min(DEMO_BATCH_SIZE, total - (batch - 1) * DEMO_BATCH_SIZE));

/**
 * The batches now waiting on a slow-down. With several at once the page shows the longest
 * remaining wait, and announces only the entry into a slow-down, not every batch's countdown.
 */
export class SlowdownWaits {
  private readonly waits = new Map<number, number>();

  get active(): boolean {
    return this.waits.size > 0;
  }

  /** Takes a `slowdown` or `retrying` event; null when no batch waits any more. */
  apply(event: LoadEvent): { seconds: number; entered: boolean } | null {
    const wasActive = this.active;
    if (event.kind === 'slowdown') this.waits.set(event.batch, event.seconds);
    else if (event.kind === 'retrying') this.waits.delete(event.batch);
    if (!this.active) return null;
    return { seconds: Math.max(...this.waits.values()), entered: !wasActive };
  }

  clear(): void {
    this.waits.clear();
  }
}

/**
 * Loads the batches that have no done mark in `from.doneBatches`, up to `parallel` at once, then
 * the last batch alone, then finishes the load. Progress counts the requests in done batches. A reply with `retryAfter` makes
 * only that batch wait that many seconds, counting down, and call again; the others go on. The
 * first error stops new batches; the calls in flight settle; then the error is thrown as the
 * service said it.
 */
export async function runDemoLoad(
  from: { total: number; doneBatches: number[] },
  ports: LoadPorts,
  parallel: number = DEMO_PARALLEL,
): Promise<WizardState> {
  const { total } = from;
  const batches = Math.ceil(total / DEMO_BATCH_SIZE);
  const done = new Set(from.doneBatches.filter((b) => b >= 1 && b <= batches));
  const left = Array.from({ length: batches }, (_, i) => i + 1).filter((b) => !done.has(b));
  const progress = () => {
    let loaded = 0;
    for (const batch of done) loaded += batchSize(batch, total);
    ports.onEvent({ kind: 'progress', loaded, total });
  };
  let failure: { error: unknown } | null = null;

  /** Runs one batch to done; false when the load stopped while it waited. */
  async function loadOne(batch: number): Promise<boolean> {
    for (let slowdowns = 0; ; ) {
      const reply = await ports.loadBatch(batch);
      if (reply.retryAfter === null) return true;
      slowdowns += 1;
      if (slowdowns > MAX_SLOWDOWNS) {
        throw new Error('Jira kept asking us to slow down. Wait a few minutes, then resume.');
      }
      for (let wait = Math.max(1, Math.ceil(reply.retryAfter)); wait > 0; wait--) {
        if (failure) return false;
        ports.onEvent({ kind: 'slowdown', batch, seconds: wait });
        await ports.sleep(1000);
      }
      if (failure) return false;
      ports.onEvent({ kind: 'retrying', batch });
    }
  }

  async function worker(): Promise<void> {
    while (!failure) {
      const batch = left.shift();
      if (batch === undefined) return;
      try {
        if (!(await loadOne(batch))) return;
      } catch (error) {
        failure ??= { error };
        return;
      }
      done.add(batch);
      progress();
    }
  }

  progress();
  // Jira numbers requests as they are created, and the dataset ends with the open requests and
  // the main demo request, which the judge guide names by key. So the last batch runs alone,
  // after every other batch ended, and its requests get the highest keys.
  const last = left.at(-1) === batches ? left.pop() : undefined;
  const workers = Math.max(1, Math.min(parallel, left.length));
  await Promise.all(Array.from({ length: workers }, worker));
  if (last !== undefined && !failure) {
    left.push(last);
    await worker();
  }
  if (failure) throw (failure as { error: unknown }).error;
  ports.onEvent({ kind: 'finishing' });
  return ports.finish();
}

/**
 * Ruling 2: Resume waits first, because the service finds the requests a cut-off batch created
 * with a search that is eventually consistent. It then reads the true state and loads the batches
 * that have no done mark.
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
