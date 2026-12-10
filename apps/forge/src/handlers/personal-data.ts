import { errorKind } from '../domain/health';
import { forgeDeps, personalDataDeps } from '../infra/deps';
import { noteError } from '../services/health';
import { reportPersonalData } from '../services/personal-data';

/**
 * The weekly scheduled trigger (spec 2026-12-11): reports the stored account IDs and erases the
 * closed ones. A refused request waits for next week's run; any other failure is recorded for the
 * Health tab by kind, never with an account ID.
 */
export async function personalDataTrigger(): Promise<void> {
  const deps = forgeDeps();
  try {
    await reportPersonalData(personalDataDeps(deps));
  } catch (error) {
    await noteError(deps, 'personalData', error);
    deps.log.warn('personal data report failed', { error: errorKind(error) });
  }
}
