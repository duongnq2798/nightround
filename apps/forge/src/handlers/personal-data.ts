import { errorKind } from '../domain/health';
import { forgeDeps, personalDataDeps } from '../infra/deps';
import { noteError } from '../services/health';
import { HEALTH_SOURCE, runPersonalData } from '../services/personal-data';

/**
 * The daily scheduled trigger (spec 2026-12-11, fix round): reports the stored account IDs once
 * a 7-day cycle, and works through the closed accounts waiting for erasure. A failure is recorded
 * for the Health tab by kind, never with an account ID or an issue key.
 */
export async function personalDataTrigger(): Promise<void> {
  const deps = forgeDeps();
  try {
    await runPersonalData(personalDataDeps(deps));
  } catch (error) {
    await noteError(deps, HEALTH_SOURCE, error);
    deps.log.warn('personal data run failed', { error: errorKind(error) });
  }
}
