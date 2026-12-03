import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { DATA_RULE, REPORTING_RULE } from '../src/domain/agent';
import { DECISION_SUPPORT } from '../src/domain/copy';
import { ACTION_KEYS, AGENT_KEY } from '../src/keys';

interface SkillModule {
  key: string;
  source: { dir: string };
  dependencies: { tools: string[] };
}
interface Manifest {
  modules: {
    'rovo:skill': SkillModule[];
    'rovo:agent': { key: string; skills?: string[] }[];
    'rovo:mcp': { tools: string[] }[];
  };
}

const app = new URL('../', import.meta.url);
const skillsDir = new URL('skills/', app);
const manifest = parse(readFileSync(new URL('manifest.yml', app), 'utf8')) as Manifest;
const modules = manifest.modules['rovo:skill'];
const folders = readdirSync(skillsDir).sort();

function skill(folder: string) {
  const text = readFileSync(new URL(`${folder}/SKILL.md`, skillsDir), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${folder}/SKILL.md has no frontmatter`);
  const front = parse(match[1] ?? '') as {
    name: string;
    description: string;
    'allowed-tools': string;
  };
  return { front, body: match[2] ?? '' };
}

describe('the skills (R10, spec §14.4)', () => {
  it('M4: night-round-review sends a person to the page and the CSV for a cut list, not to a narrower question', () => {
    const { body } = skill('night-round-review');
    expect(body).not.toContain('narrower question');
    expect(body).toContain('the full list is on the Night round page and in its CSV export');
  });

  it('declares one rovo:skill per folder, from that folder, and the agent lists them all', () => {
    expect(modules.map((m) => m.key).sort()).toEqual(folders);
    for (const m of modules) expect(m.source.dir).toBe(`skills/${m.key}`);
    const agent = manifest.modules['rovo:agent'].find((a) => a.key === AGENT_KEY);
    expect(agent?.skills?.slice().sort()).toEqual(folders);
  });

  it('names each skill after its folder, in lowercase letters, digits and hyphens', () => {
    for (const folder of folders) {
      const { name } = skill(folder).front;
      expect(name).toBe(folder);
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(name.length).toBeLessThanOrEqual(64);
    }
  });

  it('describes each in 50 to 1,024 characters, with a body of at most 500 lines', () => {
    for (const folder of folders) {
      const { front, body } = skill(folder);
      expect(front.description.length, folder).toBeGreaterThanOrEqual(50);
      expect(front.description.length, folder).toBeLessThanOrEqual(1024);
      expect(body.split('\n').length, folder).toBeLessThanOrEqual(500);
    }
  });

  it('holds only SKILL.md: rovo:skill runs no scripts', () => {
    for (const folder of folders) {
      expect(readdirSync(new URL(`${folder}/`, skillsDir))).toEqual(['SKILL.md']);
    }
  });

  it('pre-approves exactly its declared tools plus mcp__nightround, each a real action and MCP tool', () => {
    const [mcp] = manifest.modules['rovo:mcp'];
    for (const m of modules) {
      const allowed = skill(m.key).front['allowed-tools'].split(' ');
      expect(allowed).toEqual([...m.dependencies.tools, 'mcp__nightround']);
      for (const tool of m.dependencies.tools) {
        expect(ACTION_KEYS as readonly string[]).toContain(tool);
        expect(mcp?.tools).toContain(tool);
      }
    }
  });

  it('carries the reporting rule, the data rule and the decision-support sentence', () => {
    for (const folder of folders) {
      const { body } = skill(folder);
      for (const line of [REPORTING_RULE, DATA_RULE, DECISION_SUPPORT]) {
        expect(body, folder).toContain(line);
      }
    }
  });
});
