import { route } from '@forge/api';
import { field, list, ok } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  getProperty,
  projectInfo,
  SEED_KEY,
  seedValue,
  setProperty,
} from '../jira-helpers';
import { type Op, str } from '../op';
import { readProjectWorkflows, summarize } from '../workflows';

const describe: Op = async (jira, args) => {
  const key = str(args, 'key');
  return {
    project: await projectInfo(jira, key),
    workflows: summarize(await readProjectWorkflows(jira, key)),
  };
};

export const s8Ops: Record<string, Op> = {
  's8-create-project': async (jira, args) => {
    const key = str(args, 'key');
    const me = ok<{ accountId: string }>(await jira.request(route`/rest/api/3/myself`), 'myself');
    const created = await jira.request(route`/rest/api/3/project`, {
      method: 'POST',
      body: {
        key,
        name: str(args, 'name'),
        projectTypeKey: 'service_desk',
        projectTemplateKey: str(args, 'template'),
        leadAccountId: me.accountId,
        description: 'Nightround Plan 2 spike project. Safe to delete.',
      },
    });
    if (created.status !== 201) return { created: { status: created.status, error: created.body } };
    return { created: { status: 201 }, ...((await describe(jira, args)) as object) };
  },
  's8-describe-project': describe,
  's8-create-issues': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const project = await projectInfo(jira, projectKey);
    const issueType = project.issueTypes[0];
    if (!issueType) throw new Error(`Project ${projectKey} has no standard issue type`);
    const check = async (key: string, id: string) => {
      const value = await getProperty(jira, key, SEED_KEY);
      return { key, propertyPresent: value !== null, matches: field(value, 'id') === id };
    };

    const single = await createIssue(jira, projectKey, 'S8 single create with property', [
      { key: SEED_KEY, value: seedValue('probe-single') },
    ]);
    const ids = ['probe-bulk-1', 'probe-bulk-2'];
    const bulk = await jira.request(route`/rest/api/3/issue/bulk`, {
      method: 'POST',
      body: {
        issueUpdates: ids.map((id) => ({
          fields: {
            project: { key: projectKey },
            issuetype: { id: issueType.id },
            summary: `S8 bulk create ${id}`,
          },
          properties: [{ key: SEED_KEY, value: seedValue(id) }],
        })),
      },
    });
    const bulkKeys = list(field(bulk.body, 'issues')).map((i) => String(field(i, 'key')));
    return {
      single: await check(single.key, 'probe-single'),
      bulk: {
        status: bulk.status,
        errors: field(bulk.body, 'errors'),
        issues: await Promise.all(bulkKeys.map((key, i) => check(key, ids[i] ?? ''))),
      },
    };
  },
  // Creates one test issue, with a determination when `outcome` is given.
  'make-issue': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const { key } = await createIssue(jira, projectKey, str(args, 'summary'));
    const outcome = args.outcome;
    if (outcome === 'COMPLAINT' || outcome === 'NOT_COMPLAINT') {
      await setProperty(jira, key, DETERMINATION_KEY, determinationValue(outcome));
    }
    return { issueKey: key, outcome: outcome ?? null };
  },
};
