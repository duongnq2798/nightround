import { route } from '@forge/api';
import { type DeterminationProperty, PROPERTY_KEYS, type SeedProperty } from '@nightround/contract';
import { adfDocument } from '../domain/adf';
import type { DemoDevices } from '../domain/demo/dataset';
import { field } from '../domain/json';
import type { TransitionOption } from '../domain/safety-net';
import { PROJECT_KEY_RE } from '../domain/settings';
import type { DemoPort, Identity, IssuePort, ProjectInfo } from '../ports';
import { installAssets } from './assets';
import { type Jira, jiraAs, ok } from './jira';
import { bulkResult, progressFrom, projectFrom, seedIdOf } from './jira-map';
import { searchAll } from './search';

/** Requests a page while looking for the project's seeded requests. */
const SEED_PAGE = 100;

/**
 * The setup wizard's Jira and Assets calls, every one as the user (spec §3.2): the audit trail of
 * the demo project and its requests names the admin who loaded it.
 */
export class ForgeDemo implements DemoPort {
  constructor(
    private readonly issues: Pick<IssuePort, 'transitionsAsUser' | 'setDetermination'>,
    private readonly as: (identity: Identity) => Jira = jiraAs,
  ) {}

  private get user(): Jira {
    return this.as('user');
  }

  async project(key: string): Promise<ProjectInfo | null> {
    const reply = await this.user.request(route`/rest/api/3/project/${key}`);
    if (reply.status === 404 || reply.status === 403) return null;
    // The demo load picks its issue type itself, so subtask types stay in the list, flagged.
    return projectFrom(ok(reply, `project ${key}`), true);
  }

  /** R13: a service project from the JSM template, the caller as its lead. */
  async createProject(input: {
    key: string;
    name: string;
    template: string;
    leadAccountId: string;
  }): Promise<ProjectInfo> {
    ok(
      await this.user.request(route`/rest/api/3/project`, {
        method: 'POST',
        body: {
          key: input.key,
          name: input.name,
          projectTypeKey: 'service_desk',
          projectTemplateKey: input.template,
          leadAccountId: input.leadAccountId,
        },
      }),
      `create project ${input.key}`,
    );
    const created = await this.project(input.key);
    if (!created) throw new Error(`Project ${input.key} was created but cannot be read.`);
    return created;
  }

  /** R17: to the trash, so an admin can restore it from Jira. */
  async deleteProject(key: string): Promise<void> {
    ok(
      await this.user.request(route`/rest/api/3/project/${key}?enableUndo=true`, {
        method: 'DELETE',
      }),
      `delete project ${key}`,
    );
  }

  async bulkCreate(
    project: ProjectInfo,
    issueTypeId: string,
    items: { summary: string; description: string; seed: SeedProperty }[],
  ): Promise<string[]> {
    const reply = await this.user.request(route`/rest/api/3/issue/bulk`, {
      method: 'POST',
      body: {
        issueUpdates: items.map((item) => ({
          fields: {
            project: { id: project.id },
            issuetype: { id: issueTypeId },
            summary: item.summary,
            description: adfDocument(item.description),
          },
          properties: [{ key: PROPERTY_KEYS.seed, value: item.seed }],
        })),
      },
    });
    const { keys, errors } = bulkResult(reply.body);
    if (errors.length > 0) throw new Error(`create the demo requests: ${errors.join('; ')}`);
    ok(reply, 'create the demo requests');
    return keys;
  }

  async comment(issueKey: string, text: string, internal: boolean): Promise<void> {
    ok(
      await this.user.request(route`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        body: {
          body: adfDocument(text),
          ...(internal
            ? { properties: [{ key: 'sd.public.comment', value: { internal: true } }] }
            : {}),
        },
      }),
      `comment on ${issueKey}`,
    );
  }

  transitions(issueKey: string): Promise<TransitionOption[]> {
    return this.issues.transitionsAsUser(issueKey);
  }

  /** A 400 usually means the screen wants a resolution: retried once with "Done" (Plan 3 pattern). */
  async transition(issueKey: string, transitionId: string): Promise<void> {
    const post = (fields?: Record<string, unknown>) =>
      this.user.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
        method: 'POST',
        body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
      });
    let reply = await post();
    if (reply.status === 400) reply = await post({ resolution: { name: 'Done' } });
    ok(reply, `transition ${issueKey}`);
  }

  setDetermination(issueKey: string, value: DeterminationProperty): Promise<void> {
    return this.issues.setDetermination(issueKey, value);
  }

  /** The project's requests that carry a seed property; the first request found keeps a seed ID. */
  async seededKeys(projectKey: string): Promise<Map<string, string>> {
    if (!PROJECT_KEY_RE.test(projectKey)) throw new Error('Not a project key.');
    const issues = await searchAll(
      this.user,
      {
        jql: `project = "${projectKey}" ORDER BY created ASC`,
        fields: ['key'],
        properties: [PROPERTY_KEYS.seed],
        maxResults: SEED_PAGE,
      },
      `find the seeded requests of ${projectKey}`,
    );
    const found = new Map<string, string>();
    for (const issue of issues) {
      const seedId = seedIdOf(issue);
      const key = field(issue, 'key');
      if (seedId && typeof key === 'string' && !found.has(seedId)) found.set(seedId, key);
    }
    return found;
  }

  async progress(issueKey: string): Promise<{ comments: number; done: boolean }> {
    const reply = await this.user.request(
      route`/rest/api/3/issue/${issueKey}?fields=status,comment`,
    );
    return progressFrom(ok(reply, `progress of ${issueKey}`));
  }

  installAssets(
    devices: DemoDevices,
  ): Promise<{ schemaId: string; productTypeId: string; lotTypeId: string }> {
    return installAssets(this.user, devices);
  }
}
