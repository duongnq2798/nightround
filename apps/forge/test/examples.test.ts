import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { AUTOMATION_ACTION_KEY } from '../src/keys';
import { MCP_SERVER_NAME, mcpUrl } from '../static/app/src/admin/wizard-labels';

interface Manifest {
  app: { id: string };
  modules: {
    action: { key: string; outputs?: Record<string, unknown> }[];
    'jira:entityProperty': { values: { searchAlias: string }[] }[];
  };
}

const root = new URL('../../../examples/', import.meta.url);
const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'),
) as Manifest;
const appId = manifest.app.id.split('/').pop() ?? '';

describe('the examples match the app (R12)', () => {
  it('reads only outputs the Automation action declares', () => {
    const outputs = Object.keys(
      manifest.modules.action.find((a) => a.key === AUTOMATION_ACTION_KEY)?.outputs ?? {},
    );
    const dir = new URL('automation/', root);
    const used = new Set<string>();
    for (const file of readdirSync(dir)) {
      const text = readFileSync(new URL(file, dir), 'utf8');
      for (const [, name] of text.matchAll(/\{\{fetchedNightroundComplaint\.(\w+)\}\}/g)) {
        used.add(name ?? '');
      }
    }
    expect([...used].sort()).toEqual([...outputs].sort());
  });

  it('uses the JQL field the manifest indexes', () => {
    const aliases = manifest.modules['jira:entityProperty'].flatMap((p) =>
      p.values.map((v) => v.searchAlias),
    );
    const text = readFileSync(new URL('automation/reportability-reminder.md', root), 'utf8');
    expect(aliases).toContain('nightroundOutcome');
    expect(text).toContain('nightroundOutcome = COMPLAINT');
  });

  it('names the MCP server as the wizard and the skills do, at this app URL', () => {
    const config = JSON.parse(readFileSync(new URL('mcp/claude-code.mcp.json', root), 'utf8')) as {
      mcpServers: Record<string, { type: string; url: string }>;
    };
    expect(config.mcpServers).toEqual({
      [MCP_SERVER_NAME]: { type: 'http', url: mcpUrl(appId) },
    });
  });
});
