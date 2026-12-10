import type { DeterminationRecord } from '@nightround/contract';
import { z } from 'zod';
import type { MirrorState } from '../api-types';
import {
  bothErased,
  checkMirror,
  needsReopen,
  parseDeterminationProperty,
} from '../domain/determination';
import type { TriageReason } from '../domain/jobs';
import {
  changedFields,
  contentChanged,
  pickReopenTransition,
  safetyNetComment,
  statusChanged,
} from '../domain/safety-net';
import { ISSUE_KEY_RE, isProtected, projectKeyOf, seedingActiveFor } from '../domain/settings';
import type { Deps, DeterminationStore } from '../ports';
import { isTrustedSeed } from './marks';

/** The part of a Jira product event Nightround reads. Everything else passes through unread. */
export const IssueEventSchema = z.looseObject({
  issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }),
  changelog: z.unknown().optional(),
  selfGenerated: z.boolean().optional(),
});
export type IssueEvent = z.infer<typeof IssueEventSchema>;

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** Pushes a triage job and marks it pending, unless the project is not protected or seeding runs. */
export async function queueTriage(
  issueKey: string,
  reason: TriageReason,
  deps: Deps,
  requestedBy: string | null = null,
): Promise<boolean> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, projectKeyOf(issueKey))) return false;
  if (
    reason !== 'rerun' &&
    seedingActiveFor(await deps.settings.setup(), projectKeyOf(issueKey), deps.clock())
  )
    return false;
  const at = deps.clock().getTime();
  await deps.pending.set(issueKey, at);
  await deps.queue.pushTriage({ issueKey, reason, requestedAt: at, requestedBy });
  return true;
}

export async function onIssueCreated(event: IssueEvent, deps: Deps): Promise<boolean> {
  if (event.selfGenerated) return false;
  return queueTriage(event.issue.key, 'created', deps);
}

export async function onIssueCommented(event: IssueEvent, deps: Deps): Promise<boolean> {
  if (event.selfGenerated) return false;
  return queueTriage(event.issue.key, 'commented', deps);
}

export async function onIssueUpdated(
  event: IssueEvent,
  deps: Deps,
): Promise<{ safetyNet: SafetyNetOutcome | null; queued: boolean }> {
  if (event.selfGenerated) return { safetyNet: null, queued: false };
  const fields = changedFields(event.changelog);
  const safetyNet = statusChanged(fields) ? await runSafetyNet(event.issue.key, deps) : null;
  const queued = contentChanged(fields)
    ? await queueTriage(event.issue.key, 'updated', deps)
    : false;
  return { safetyNet, queued };
}

/**
 * Ruling R4: compares the property with the record it names and with the issue's newest record.
 * Pass `latest` when the caller already read it.
 */
export async function verifyDetermination(
  issueKey: string,
  property: unknown,
  store: DeterminationStore,
  latest?: DeterminationRecord | null,
): Promise<MirrorState> {
  const newest = latest === undefined ? await store.latestFor(issueKey) : latest;
  const parsed = parseDeterminationProperty(property);
  const named =
    parsed && parsed.recordId !== newest?.id ? await store.byId(parsed.recordId) : newest;
  // Both copies erased (a closed account): only the hash stored with the record can prove them.
  const storedHash = named && bothErased(parsed, named) ? await store.hashOf(named.id) : null;
  const state = checkMirror(issueKey, property, named, storedHash);
  if (state === 'ok' && newest && named && newest.id !== named.id) return 'mismatch';
  return state;
}

export type SafetyNetOutcome =
  | {
      action: 'skipped';
      reason: 'not-protected' | 'seeding' | 'not-found' | 'not-done' | 'historical-seed';
    }
  | { action: 'none'; state: MirrorState }
  | {
      action: 'reopened' | 'not-reopened';
      state: MirrorState;
      transition: string | null;
      deletedPublicComment: boolean;
    };

/**
 * Spec §9: a ticket in a Done status without a valid determination goes back to an open status,
 * as the app, with an internal comment. Covers workflows the gate could not reach (not editable,
 * shared) and properties the gate accepted but no record backs (Review Focus 3).
 */
export async function runSafetyNet(issueKey: string, deps: Deps): Promise<SafetyNetOutcome> {
  const settings = await deps.settings.settings();
  if (!isProtected(settings, projectKeyOf(issueKey))) {
    return { action: 'skipped', reason: 'not-protected' };
  }
  if (seedingActiveFor(await deps.settings.setup(), projectKeyOf(issueKey), deps.clock()))
    return { action: 'skipped', reason: 'seeding' };
  const issue = await deps.issues.read(issueKey, 'app');
  if (!issue) return { action: 'skipped', reason: 'not-found' };
  if (issue.status.category !== 'done') return { action: 'skipped', reason: 'not-done' };
  if (await isTrustedSeed(issue, deps)) {
    return { action: 'skipped', reason: 'historical-seed' };
  }

  const state = await verifyDetermination(
    issue.key,
    issue.properties.determination,
    deps.determinations,
  );
  if (!needsReopen(state)) return { action: 'none', state };

  const target = pickReopenTransition(await deps.issues.transitions(issue.key));
  let reopened = false;
  if (target) {
    try {
      await deps.issues.transition(issue.key, target.id);
      reopened = true;
    } catch (error) {
      deps.log.warn('safety net could not reopen', {
        issueKey: issue.key,
        transition: target.name,
        error: message(error),
      });
    }
  }

  let deletedPublicComment = false;
  try {
    const comment = await deps.issues.addInternalComment(
      issue.key,
      safetyNetComment({ reopened, state }),
    );
    if (comment.public) {
      // Review Focus 4: the explanation must never reach the customer.
      await deps.issues.deleteComment(issue.key, comment.id);
      deletedPublicComment = true;
      deps.log.warn('safety net comment came back public and was deleted', { issueKey: issue.key });
    }
  } catch (error) {
    deps.log.warn('safety net could not comment', { issueKey: issue.key, error: message(error) });
  }

  deps.log.info('safety net', { issueKey: issue.key, state, reopened });
  return {
    action: reopened ? 'reopened' : 'not-reopened',
    state,
    transition: target?.name ?? null,
    deletedPublicComment,
  };
}
