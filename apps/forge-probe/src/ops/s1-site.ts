import { route } from '@forge/api';
import { field, list } from '../http';
import type { Op } from '../op';

export const s1Ops: Record<string, Op> = {
  's1-site': async (jira) => {
    const server = await jira.request(route`/rest/api/3/serverInfo`);
    const workspace = await jira.request(route`/rest/servicedeskapi/assets/workspace`);
    const projects = await jira.request(
      route`/rest/api/3/project/search?typeKey=service_desk&maxResults=50`,
    );
    const roles = await jira.request(route`/rest/api/3/applicationrole`);
    return {
      serverInfo: {
        status: server.status,
        deploymentType: field(server.body, 'deploymentType'),
        version: field(server.body, 'version'),
      },
      assets: {
        status: workspace.status,
        workspaceCount: list(field(workspace.body, 'values')).length,
        error: workspace.status >= 300 ? workspace.body : undefined,
      },
      jsmProjects: {
        status: projects.status,
        total: field(projects.body, 'total'),
        keys: list(field(projects.body, 'values')).map((p) => field(p, 'key')),
      },
      applicationRoles: {
        status: roles.status,
        roles: list(roles.body).map((r) => ({ key: field(r, 'key'), name: field(r, 'name') })),
      },
    };
  },
};
