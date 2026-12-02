import { publishGlobal } from '@forge/realtime';
import { REALTIME_CHANNEL } from '../keys';
import type { Logger, RealtimePort, ScanProgress } from '../ports';

const ERROR_CHARS = 300;

function errorLine(errors: unknown): string {
  const list = Array.isArray(errors) ? errors : [errors];
  return list
    .map((error) =>
      typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : String(error),
    )
    .join('; ')
    .slice(0, ERROR_CHARS);
}

/**
 * Scan progress on the global Realtime channel (R7): consumers can only publish globally, and a
 * global channel is not secured by the app context, so the event carries counts and the scan ID
 * only (spec §4.5). A failed publish is logged and never stops the scan; the page polls instead.
 */
export class ForgeRealtime implements RealtimePort {
  constructor(private readonly log: Logger) {}

  async publish(progress: ScanProgress): Promise<void> {
    const { scanId, seq, status, total, reviewed, evaluated, candidates, held, skipped } = progress;
    const payload = { scanId, seq, status, total, reviewed, evaluated, candidates, held, skipped };
    try {
      const result = await publishGlobal(REALTIME_CHANNEL, payload);
      if (result.errors) {
        this.log.warn('scan progress not published', { scanId, error: errorLine(result.errors) });
      }
    } catch (error) {
      this.log.warn('scan progress not published', { scanId, error: errorLine(error) });
    }
  }
}
