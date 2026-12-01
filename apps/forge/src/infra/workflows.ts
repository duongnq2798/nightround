import { route } from '@forge/api';
import {
  DeterminationPropertySchema,
  PROPERTY_KEYS,
  SCHEMA_VERSION,
  SeedPropertySchema,
} from '@nightround/contract';
import { hashRecord } from '@nightround/contract/hash';
import { GATE_MARKER } from '../domain/copy';
import type { WorkflowBundle, WorkflowUsage } from '../domain/gate';
import { field, type Json, list } from '../domain/json';
import type { TransitionOption } from '../domain/safety-net';
import type { ApplyResult, GatePort, ProjectInfo } from '../ports';
import { jiraAs, ok, success } from './jira';
import { errorText, projectFrom, transitionOptions, usageFrom } from './jira-map';

/** A resolver has 25 s; the task poll gives up after 12 s and asks the admin to re-read. */
const TASK_POLLS = 8;
const TASK_POLL_MS = 1500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Workflow reads and writes as the app (S2), plus the gate check's test issue. */
export class ForgeGates implements GatePort {
  private readonly app = jiraAs('app');

  async callerIsAdmin(): Promise<boolean> {
    const reply = await jiraAs('user').request(
      route`/rest/api/3/mypermissions?permissions=ADMINISTER`,
    );
    return (
      success(reply) && field(reply.body, 'permissions', 'ADMINISTER', 'havePermission') === true
    );
  }

  async project(projectKey: string): Promise<ProjectInfo | null> {
    const reply = await this.app.request(route`/rest/api/3/project/${projectKey}`);
    if (reply.status === 404 || reply.status === 403) return null;
    return projectFrom(ok(reply, `project ${projectKey}`));
  }

  async workflows(project: ProjectInfo): Promise<WorkflowBundle> {
    const body = ok(
      await this.app.request(route`/rest/api/3/workflows`, {
        method: 'POST',
        body: {
          projectAndIssueTypes: project.issueTypes.map((t) => ({
            projectId: project.id,
            issueTypeId: t.id,
          })),
        },
      }),
      `workflows of ${project.key}`,
    );
    return {
      statuses: list(field(body, 'statuses')) as Json[],
      workflows: list(field(body, 'workflows')) as Json[],
    };
  }

  async usage(workflowId: string, project: ProjectInfo): Promise<WorkflowUsage> {
    const projects = await this.app.request(
      route`/rest/api/3/workflow/${workflowId}/projectUsages?maxResults=50`,
    );
    const issueTypes = await this.app.request(
      route`/rest/api/3/workflow/${workflowId}/project/${project.id}/issueTypeUsages?maxResults=50`,
    );
    return usageFrom(
      success(projects) ? projects.body : null,
      success(issueTypes) ? issueTypes.body : null,
      project.id,
    );
  }

  /** Validates (levels ERROR and WARNING), applies, then waits for the update task if Jira made one. */
  async apply(payload: Json): Promise<ApplyResult> {
    const validation = await this.app.request(route`/rest/api/3/workflows/update/validation`, {
      method: 'POST',
      body: { payload, validationOptions: { levels: ['ERROR', 'WARNING'] } },
    });
    if (!success(validation)) {
      return {
        ok: false,
        errors: [
          `Jira refused the validation (HTTP ${validation.status}). ${errorText(validation.body)}`.trim(),
        ],
      };
    }
    const blocking = list(field(validation.body, 'errors'))
      .filter((e) => field(e, 'level') === 'ERROR')
      .map((e) => String(field(e, 'message') ?? 'Validation error.'));
    if (blocking.length > 0) return { ok: false, errors: blocking };
    const applied = await this.app.request(route`/rest/api/3/workflows/update`, {
      method: 'POST',
      body: payload,
    });
    if (!success(applied)) {
      return {
        ok: false,
        errors: [
          `Jira refused the update (HTTP ${applied.status}). ${errorText(applied.body)}`.trim(),
        ],
      };
    }
    const taskId = field(applied.body, 'taskId');
    const task = typeof taskId === 'string' ? await this.waitForTask(taskId) : 'COMPLETE';
    if (task === 'COMPLETE') return { ok: true, errors: [] };
    const error =
      task === 'STILL_RUNNING'
        ? 'The workflow update is still running. Read the gate status again in a minute.'
        : `The workflow update ended as ${task}.`;
    return { ok: false, errors: [error] };
  }

  async createTestIssue(project: ProjectInfo, issueTypeId: string): Promise<string> {
    const seed = SeedPropertySchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id: `gate-check-${Date.now()}`,
      historical: true,
    });
    const body = ok(
      await this.app.request(route`/rest/api/3/issue`, {
        method: 'POST',
        body: {
          fields: {
            project: { id: project.id },
            issuetype: { id: issueTypeId },
            summary: 'Nightround gate check (test)',
          },
          properties: [{ key: PROPERTY_KEYS.seed, value: seed }],
        },
      }),
      `create a test issue in ${project.key}`,
    );
    return String(field(body, 'key'));
  }

  async statusOf(issueKey: string): Promise<string> {
    const body = ok(
      await this.app.request(route`/rest/api/3/issue/${issueKey}?fields=status`),
      `status of ${issueKey}`,
    );
    return String(field(body, 'fields', 'status', 'name') ?? '');
  }

  async transitionsOf(issueKey: string): Promise<TransitionOption[]> {
    const reply = await this.app.request(route`/rest/api/3/issue/${issueKey}/transitions`);
    return transitionOptions(ok(reply, `transitions of ${issueKey}`));
  }

  async move(issueKey: string, transitionId: string): Promise<void> {
    ok(await this.post(issueKey, transitionId), `move ${issueKey}`);
  }

  /** A 400 that is not the gate usually means the screen wants a resolution: retry with one. */
  async tryTransition(
    issueKey: string,
    transitionId: string,
  ): Promise<{ status: number; message: string }> {
    let reply = await this.post(issueKey, transitionId);
    if (reply.status === 400 && !errorText(reply.body).includes(GATE_MARKER)) {
      const resolution = await this.firstResolution();
      if (resolution) {
        reply = await this.post(issueKey, transitionId, { resolution: { id: resolution } });
      }
    }
    return { status: reply.status, message: success(reply) ? '' : errorText(reply.body) };
  }

  async setTestDetermination(issueKey: string): Promise<void> {
    const base = {
      schemaVersion: SCHEMA_VERSION,
      outcome: 'NOT_COMPLAINT' as const,
      path: 'reviewer' as const,
      decidedBy: 'nightround-gate-check',
      decidedAt: new Date().toISOString(),
      recordId: `gate-check-${Date.now()}`,
    };
    const value = DeterminationPropertySchema.parse({ ...base, hash: hashRecord(base) });
    ok(
      await this.app.request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.determination}`,
        { method: 'PUT', body: value },
      ),
      `test determination on ${issueKey}`,
    );
  }

  async deleteIssue(issueKey: string): Promise<boolean> {
    return success(
      await this.app.request(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' }),
    );
  }

  private post(issueKey: string, transitionId: string, fields?: Json) {
    return this.app.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
      method: 'POST',
      body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
    });
  }

  private async firstResolution(): Promise<string | null> {
    const reply = await this.app.request(route`/rest/api/3/resolution`);
    const first = success(reply) ? list(reply.body)[0] : undefined;
    return first ? String(field(first, 'id')) : null;
  }

  private async waitForTask(taskId: string): Promise<string> {
    for (let i = 0; i < TASK_POLLS; i++) {
      const reply = await this.app.request(route`/rest/api/3/task/${taskId}`);
      const status = String(field(reply.body, 'status') ?? 'UNKNOWN');
      if (status !== 'ENQUEUED' && status !== 'RUNNING') return status;
      await sleep(TASK_POLL_MS);
    }
    return 'STILL_RUNNING';
  }
}
