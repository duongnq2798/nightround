import { z } from 'zod';
import { ISSUE_KEY_RE, PROJECT_KEY_RE } from '../domain/settings';
import { UserError, userParse } from '../services/errors';
import type { QueueContext } from '../services/night-round-view';
import type { PanelContext } from '../services/panel';

const AccountSchema = z.looseObject({ accountId: z.string().min(1).max(128) });

const PanelContextSchema = AccountSchema.extend({
  extension: z.looseObject({
    issue: z.looseObject({ key: z.string().regex(ISSUE_KEY_RE) }),
  }),
});

/** The issue key comes from the context Forge provides, never from the browser's payload. */
export function panelContext(context: unknown): PanelContext {
  const parsed = PanelContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Open this panel from a Jira request.');
  return { issueKey: parsed.data.extension.issue.key, accountId: parsed.data.accountId };
}

const QueueContextSchema = AccountSchema.extend({
  extension: z.looseObject({
    project: z.looseObject({ key: z.string().regex(PROJECT_KEY_RE) }),
  }),
});

/** The Night round page's project comes from the context Forge provides, never from the payload. */
export function queueContext(context: unknown): QueueContext {
  const parsed = QueueContextSchema.safeParse(context);
  if (!parsed.success) throw new UserError("Open Night round from a service project's queues.");
  return { projectKey: parsed.data.extension.project.key, accountId: parsed.data.accountId };
}

export function adminContext(context: unknown): { accountId: string } {
  const parsed = AccountSchema.safeParse(context);
  if (!parsed.success) throw new UserError('Sign in to Jira to use the Nightround setup.');
  return { accountId: parsed.data.accountId };
}

const ProjectPayload = z.object({
  projectKey: z.string().trim().toUpperCase().regex(PROJECT_KEY_RE, 'Pick a project.'),
});
const WorkflowPayload = z.object({
  workflowId: z.string('Pick a workflow.').min(1, 'Pick a workflow.').max(64),
});

export const projectKeyIn = (payload: unknown) => userParse(ProjectPayload, payload).projectKey;
export const workflowIdIn = (payload: unknown) => userParse(WorkflowPayload, payload).workflowId;
