import { route } from '@forge/api';
import { type DeterminationProperty, PROPERTY_KEYS, type SeedProperty } from '@nightround/contract';
import { adfDocument } from '../domain/adf';
import type { DemoDevices } from '../domain/demo/dataset';
import { field, list } from '../domain/json';
import type { TransitionOption } from '../domain/safety-net';
import { PROJECT_KEY_RE } from '../domain/settings';
import type { DemoPort, Identity, IssuePort, Logger, ProjectInfo } from '../ports';
import { ProjectTaken } from '../services/errors';
import { installAssets } from './assets';
import { type Jira, jiraAs, ok } from './jira';
import {
  bulkResult,
  errorText,
  progressFrom,
  projectFrom,
  seedIdOf,
  takenField,
  transitionOptions,
} from './jira-map';
import { searchAll } from './search';

/** Requests a page while looking for the project's seeded requests. */
const SEED_PAGE = 100;

/** Whether a 400 names the resolution: the transition screen asks for one. */
const wantsResolution = (body: unknown) => errorText(body).toLowerCase().includes('resolution');

/** The resolution to send: "Done" if the screen allows it, else its first allowed value. */
function pickResolution(
  allowed: { id: unknown; name: unknown }[],
): { id: string } | { name: string } | null {
  const pick = allowed.find((v) => v.name === 'Done') ?? allowed[0];
  if (!pick) return null;
  return typeof pick.id === 'string' ? { id: pick.id } : { name: String(pick.name) };
}

/**
 * The setup wizard's Jira and Assets calls, every one as the user (spec §3.2): the audit trail of
 * the demo project and its requests names the admin who loaded it.
 */
export class ForgeDemo implements DemoPort {
  constructor(
    private readonly issues: Pick<IssuePort, 'setDetermination'>,
    private readonly as: (identity: Identity) => Jira = jiraAs,
    private readonly log?: Logger,
  ) {}

  /** What the last transitions read showed of each transition's screen. */
  private readonly screens = new Map<
    string,
    { name: string; done: boolean; resolution: { id: string } | { name: string } | null }
  >();
  private warnedNoResolution = false;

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
    const reply = await this.user.request(route`/rest/api/3/project`, {
      method: 'POST',
      body: {
        key: input.key,
        name: input.name,
        projectTypeKey: 'service_desk',
        projectTemplateKey: input.template,
        leadAccountId: input.leadAccountId,
      },
    });
    if (reply.status === 400) {
      const taken = takenField(reply.body);
      if (taken) throw new ProjectTaken(taken, errorText(reply.body));
    }
    ok(reply, `create project ${input.key}`);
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
    const ids = list(field(reply.body, 'issues')).map((issue) => String(field(issue, 'id') ?? ''));
    return this.keysInInputOrder(items, ids, keys);
  }

  /**
   * Jira does not document that a bulk create answers in input order, and the wizard maps request
   * i to key i. One strongly consistent read by ID gives each request's seed ID, which orders the
   * keys. A missing or repeated seed is an error: the order is never guessed.
   */
  private async keysInInputOrder(
    items: { seed: SeedProperty }[],
    ids: string[],
    keys: string[],
  ): Promise<string[]> {
    if (ids.length !== items.length || keys.length !== items.length) {
      throw new Error(
        `create the demo requests: Jira created ${keys.length} of ${items.length} requests.`,
      );
    }
    const found = await searchAll(
      this.user,
      {
        jql: `id in (${ids.join(', ')})`,
        fields: ['key'],
        properties: [PROPERTY_KEYS.seed],
        reconcileIssues: ids.map(Number),
        maxResults: Math.max(ids.length, 1),
      },
      'read back the new demo requests',
    );
    const keyOf = new Map<string, string>();
    for (const issue of found) {
      const seedId = seedIdOf(issue);
      if (!seedId) continue;
      if (keyOf.has(seedId))
        throw new Error(`The seed ${seedId} appears twice in the new requests.`);
      keyOf.set(seedId, String(field(issue, 'key') ?? ''));
    }
    return items.map((item) => {
      const key = keyOf.get(item.seed.id);
      if (!key) throw new Error(`The seed ${item.seed.id} is missing from the new requests.`);
      return key;
    });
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

  /**
   * The transitions with their screens' fields (one call, as the user). For a transition into a
   * Done-category status it remembers the resolution the screen offers, for `transition`.
   */
  async transitions(issueKey: string): Promise<TransitionOption[]> {
    const reply = await this.user.request(
      route`/rest/api/3/issue/${issueKey}/transitions?expand=transitions.fields`,
    );
    const body = ok(reply, `transitions of ${issueKey}`);
    for (const t of list(field(body, 'transitions'))) {
      const id = String(field(t, 'id') ?? '');
      const done = field(t, 'to', 'statusCategory', 'key') === 'done';
      const allowed = list(field(t, 'fields', 'resolution', 'allowedValues'))
        .map((v) => ({ id: field(v, 'id'), name: field(v, 'name') }))
        .filter((v) => typeof v.id === 'string' || typeof v.name === 'string');
      this.screens.set(`${issueKey}:${id}`, {
        name: String(field(t, 'name') ?? id),
        done,
        resolution:
          done && field(t, 'fields', 'resolution') !== undefined ? pickResolution(allowed) : null,
      });
    }
    return transitionOptions(body);
  }

  /**
   * Into a Done-category status the resolution the screen offers goes with the move ("Done" if
   * allowed, else the first value), so the request counts as resolved. A screen without the field
   * is moved as before, logged once. A 400 that names the resolution is retried once with "Done"
   * (a screen that requires it without listing it).
   */
  async transition(issueKey: string, transitionId: string): Promise<void> {
    const screen = this.screens.get(`${issueKey}:${transitionId}`);
    const post = (fields?: Record<string, unknown>) =>
      this.user.request(route`/rest/api/3/issue/${issueKey}/transitions`, {
        method: 'POST',
        body: { transition: { id: transitionId }, ...(fields ? { fields } : {}) },
      });
    if (screen?.done && !screen.resolution && !this.warnedNoResolution) {
      this.warnedNoResolution = true;
      this.log?.warn('The Done transition offers no allowed resolution; no resolution is set.', {
        transition: screen.name,
      });
    }
    let reply = await post(screen?.resolution ? { resolution: screen.resolution } : undefined);
    if (reply.status === 400 && wantsResolution(reply.body) && (!screen || screen.done)) {
      reply = await post({ resolution: screen?.resolution ?? { name: 'Done' } });
    }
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
    return installAssets(this.user, devices, this.log);
  }
}
