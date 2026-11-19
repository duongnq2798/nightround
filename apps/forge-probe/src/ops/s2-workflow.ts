import { route } from '@forge/api';
import { field, type Jira, list, ok, type Reply } from '../http';
import {
  createIssue,
  DETERMINATION_KEY,
  determinationValue,
  doTransition,
  errorText,
  projectInfo,
  setProperty,
  statusOf,
  transitionsOf,
} from '../jira-helpers';
import { type Op, str } from '../op';
import {
  createPayload,
  gateRule,
  type Json,
  readProjectWorkflows,
  summarize,
  updatePayload,
  validateThenApply,
} from '../workflows';

export const GATE_MARKER = 'ISO 13485';

const strip = (value: unknown) => list(value).map(String);

/** Transitions; when Jira rejects for a reason other than the gate (a required resolution), retries with one. */
async function transitionOnce(jira: Jira, issueKey: string, id: string): Promise<Reply> {
  const first = await doTransition(jira, issueKey, id);
  if (first.status !== 400 || errorText(first.body).includes(GATE_MARKER)) return first;
  const resolutions = list(ok(await jira.request(route`/rest/api/3/resolution`), 'resolutions'));
  const resolutionId = field(resolutions[0], 'id');
  return doTransition(jira, issueKey, id, { resolution: { id: resolutionId } });
}

export const s2Ops: Record<string, Op> = {
  's2-capabilities': async (jira, args) => {
    const project = await projectInfo(jira, str(args, 'projectKey'));
    const issueTypeId = project.issueTypes[0]?.id ?? '';
    const body = ok<unknown>(
      await jira.request(
        route`/rest/api/3/workflows/capabilities?projectId=${project.id}&issueTypeId=${issueTypeId}`,
      ),
      'workflow capabilities',
    );
    const forgeRules = list(field(body, 'forgeRules'));
    return {
      editorScope: field(body, 'editorScope'),
      projectTypes: field(body, 'projectTypes'),
      forgeRuleCount: forgeRules.length,
      probeRules: forgeRules.filter((r) => JSON.stringify(r).includes('probe-gate')),
      ruleWeWouldSend: gateRule('a'),
    };
  },

  's2-update': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const bundle = await readProjectWorkflows(jira, projectKey);
    // The system workflow "jira" is shared and read-only; updating it fails NON_EDITABLE_WORKFLOW.
    const editable = (wf: Json) => wf.isEditable !== false && wf.name !== 'jira';
    const skipped = bundle.workflows.filter((wf) => !editable(wf)).map((wf) => wf.name);
    const target = { ...bundle, workflows: bundle.workflows.filter(editable) };
    const rule =
      args.remove === true ? null : gateRule(String(args.variant ?? 'a'), args.ruleOverride);
    const payload = updatePayload(target, rule, strip(args.strip));
    const outcome = await validateThenApply(jira, 'update', payload, args.dryRun === true);
    return {
      rule,
      skipped,
      ...outcome,
      after: summarize(await readProjectWorkflows(jira, projectKey)),
    };
  },

  's2-create': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const project = await projectInfo(jira, projectKey);
    const bundle = await readProjectWorkflows(jira, projectKey);
    const source = bundle.workflows[0];
    if (!source) throw new Error(`No workflow found for ${projectKey}`);
    const name = `NR Probe gate ${projectKey} ${Date.now()}`;
    const rule = gateRule(String(args.variant ?? 'a'), args.ruleOverride);
    const payload = createPayload(bundle, source, name, rule, strip(args.strip));
    const created = await validateThenApply(jira, 'create', payload, args.dryRun === true);
    if (!created.applied || created.applied.status >= 300) return { rule, created };

    const scheme = await jira.request(route`/rest/api/3/workflowscheme`, {
      method: 'POST',
      body: { name: `NR Probe scheme ${projectKey} ${Date.now()}`, defaultWorkflow: name },
    });
    if (scheme.status >= 300)
      return { rule, created, scheme: { status: scheme.status, error: scheme.body } };
    const schemeId = String(field(scheme.body, 'id'));
    // 'assign' needs a project without issues; 'switch' migrates a project that has issues.
    const assign =
      args.assignMode === 'switch'
        ? await jira.request(route`/rest/api/3/workflowscheme/project/switch`, {
            method: 'POST',
            body: {
              projectId: project.id,
              targetSchemeId: schemeId,
              mappingsByIssueTypeOverride: [],
            },
          })
        : await jira.request(route`/rest/api/3/workflowscheme/project`, {
            method: 'PUT',
            body: { projectId: project.id, workflowSchemeId: schemeId },
          });
    return {
      rule,
      created,
      scheme: { status: scheme.status, id: schemeId },
      assign: { status: assign.status, error: assign.status >= 300 ? assign.body : undefined },
      after: summarize(await readProjectWorkflows(jira, projectKey)),
    };
  },

  // Which workflow each issue type of the project uses, from its workflow scheme.
  's2-scheme': async (jira, args) => {
    const project = await projectInfo(jira, str(args, 'projectKey'));
    const body = ok<unknown>(
      await jira.request(route`/rest/api/3/workflowscheme/project?projectId=${project.id}`),
      'workflow scheme of project',
    );
    const scheme = field(list(field(body, 'values'))[0], 'workflowScheme');
    const mappings = (field(scheme, 'issueTypeMappings') ?? {}) as Record<string, unknown>;
    const fallback = field(scheme, 'defaultWorkflow');
    return {
      scheme: { id: field(scheme, 'id'), name: field(scheme, 'name'), defaultWorkflow: fallback },
      issueTypes: project.issueTypes.map((t) => ({
        ...t,
        workflow: mappings[t.id] ?? fallback,
      })),
    };
  },

  's2-block-test': async (jira, args) => {
    const projectKey = str(args, 'projectKey');
    const { key } =
      typeof args.issueTypeId === 'string'
        ? ok<{ key: string }>(
            await jira.request(route`/rest/api/3/issue`, {
              method: 'POST',
              body: {
                fields: {
                  project: { key: projectKey },
                  issuetype: { id: args.issueTypeId },
                  summary: 'S2 block test',
                },
              },
            }),
            `create issue of type ${args.issueTypeId} in ${projectKey}`,
          )
        : await createIssue(jira, projectKey, 'S2 block test');
    const attempts: Record<string, unknown>[] = [];
    const visited = new Set<string>();
    let leaked = false;
    for (let step = 0; step < 8 && !leaked; step++) {
      const status = await statusOf(jira, key);
      visited.add(status);
      const available = await transitionsOf(jira, key);
      for (const t of available.filter((t) => t.to.statusCategory.key === 'done')) {
        const reply = await transitionOnce(jira, key, t.id);
        const message = errorText(reply.body);
        attempts.push({
          from: status,
          transition: t.name,
          to: t.to.name,
          status: reply.status,
          gate: message.includes(GATE_MARKER),
          message,
        });
        if (reply.status === 204) {
          leaked = true;
          break;
        }
      }
      const next = available.find(
        (t) => t.to.statusCategory.key !== 'done' && !visited.has(t.to.name),
      );
      if (!next || leaked) break;
      ok(await doTransition(jira, key, next.id), `move ${key} to ${next.to.name}`);
    }
    if (leaked) return { issueKey: key, leaked, attempts };

    const done = (await transitionsOf(jira, key)).find((t) => t.to.statusCategory.key === 'done');
    if (!done)
      return { issueKey: key, leaked, attempts, error: 'No Done transition from the last status' };
    await setProperty(jira, key, DETERMINATION_KEY, {
      ...determinationValue('COMPLAINT'),
      outcome: 'MAYBE',
    });
    const invalid = await transitionOnce(jira, key, done.id);
    await setProperty(jira, key, DETERMINATION_KEY, determinationValue('NOT_COMPLAINT'));
    const valid = await transitionOnce(jira, key, done.id); // straight after the write: read-after-write
    return {
      issueKey: key,
      leaked,
      attempts,
      invalidValue: { status: invalid.status, gate: errorText(invalid.body).includes(GATE_MARKER) },
      validValue: { transition: done.name, status: valid.status, message: errorText(valid.body) },
    };
  },
};
