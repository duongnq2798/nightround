import { readFileSync } from 'node:fs';
import { SYSTEM_PROMPT } from '@nightround/screening';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  AGENT_STARTERS,
  CLOCKS_RULE,
  COMPLAINT_DEFINITION,
  DATA_RULE,
  DEFINITION_CORE,
  REPORTING_RULE,
} from '../src/domain/agent';
import { DECISION_SUPPORT } from '../src/domain/copy';
import {
  ACTION_KEYS,
  AGENT_KEY,
  AUTOMATION_ACTION_KEY,
  AUTOMATION_PROVIDER_KEY,
  MCP_KEY,
} from '../src/keys';

interface Input {
  title: string;
  type: string;
  required: boolean;
  description: string;
}
interface ActionModule {
  key: string;
  name: string;
  function: string;
  actionVerb: string;
  description: string;
  inputs?: Record<string, Input>;
}
interface Manifest {
  modules: {
    action: ActionModule[];
    function: { key: string; handler: string }[];
    'rovo:agent': {
      key: string;
      name: string;
      description: string;
      prompt: string;
      conversationStarters: string[];
      actions: string[];
      skills?: string[];
    }[];
    'rovo:mcp': { key: string; name: string; tools: string[] }[];
    [module: string]: unknown[];
  };
}

const manifest = parse(
  readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'),
) as Manifest;
// Every module key except the function module's own entries, which a function key may not equal.
const moduleKeys = Object.entries(manifest.modules)
  .filter(([type]) => type !== 'function')
  .flatMap(([, list]) => (list as { key?: string }[]).map((m) => m.key));

describe('the 8 actions (R1, spec §14.3)', () => {
  const actions = ACTION_KEYS.map((key) => manifest.modules.action.find((a) => a.key === key));

  it('declares each as a GET action with a short name and description', () => {
    for (const [i, action] of actions.entries()) {
      expect(action, ACTION_KEYS[i]).toBeDefined();
      expect(action?.actionVerb).toBe('GET');
      expect(action?.name.length).toBeGreaterThan(0);
      expect(action?.description.length).toBeLessThanOrEqual(255);
    }
  });

  it('takes at most 10 inputs, each of a type rovo:mcp supports, with a title and a description', () => {
    for (const action of actions) {
      const inputs = Object.values(action?.inputs ?? {});
      expect(inputs.length).toBeLessThanOrEqual(10);
      for (const input of inputs) {
        expect(['string', 'integer', 'number', 'boolean']).toContain(input.type);
        expect(input.title.length).toBeGreaterThan(0);
        expect(input.description.length).toBeGreaterThan(0);
      }
    }
  });

  it('gives each its own function, of at most 23 characters, named unlike any module', () => {
    const functions = actions.map((a) => a?.function ?? '');
    expect(new Set(functions).size).toBe(ACTION_KEYS.length);
    for (const fn of functions) {
      expect(fn.length).toBeLessThanOrEqual(23);
      expect(moduleKeys).not.toContain(fn);
      expect(manifest.modules.function.some((f) => f.key === fn)).toBe(true);
    }
  });
});

describe('rovo:mcp (R9)', () => {
  it('exposes exactly the 8 actions as tools, in order', () => {
    const [mcp] = manifest.modules['rovo:mcp'];
    expect(mcp).toMatchObject({ key: MCP_KEY, name: 'Nightround' });
    expect(mcp?.tools).toEqual([...ACTION_KEYS]);
  });
});

describe('the Complaint Auditor agent (R8, spec §8)', () => {
  const agent = manifest.modules['rovo:agent'].find((a) => a.key === AGENT_KEY);

  it('has the name, the starters word for word and the 8 actions', () => {
    expect(agent?.name).toBe('Complaint Auditor');
    expect(agent?.name.length).toBeLessThanOrEqual(30);
    expect(agent?.description.length).toBeLessThanOrEqual(255);
    expect(agent?.conversationStarters).toEqual([...AGENT_STARTERS]);
    for (const starter of AGENT_STARTERS) expect(starter.length).toBeLessThanOrEqual(85);
    expect(agent?.actions).toEqual([...ACTION_KEYS]);
  });

  it('holds the definition, the reporting rule, the data rule and the decision-support sentence', () => {
    const prompt = agent?.prompt ?? '';
    for (const line of [COMPLAINT_DEFINITION, REPORTING_RULE, DATA_RULE, DECISION_SUPPORT]) {
      expect(prompt).toContain(line);
    }
  });

  it('keeps the three working rules: answer from the actions, cite and quote, change nothing', () => {
    const prompt = agent?.prompt ?? '';
    for (const line of [
      '- Answer only from what the Nightround actions return.',
      '- Always cite the request key, and quote the words a finding or a determination rests on.',
      '- You cannot change Jira. A person reopens a request or records a determination in Jira.',
    ]) {
      expect(prompt).toContain(line);
    }
  });

  it('writes request keys as plain text and never makes up a link to a site', () => {
    // Seen live on 10 Dec 2026: asked about a lot, the agent linked each key to a site address it
    // had made up, so Rovo showed "Can't find link" beside every key.
    expect(agent?.prompt ?? '').toContain(
      '- Write a request key as plain text, such as CORV-418. Never write a link or a site address: the actions return none, so any link would be made up.',
    );
  });

  it('F13-2 and F13-3: quotes identifiers as given, and judges no request the actions left open', () => {
    const prompt = agent?.prompt ?? '';
    for (const line of [
      '- Quote a UDI, a DI or a lot exactly as an action returns it. Never build a UDI or a label from its parts.',
      '- When an action returns no triage and no determination for a request, say so and leave the reading to a person. Never judge a request from its summary.',
    ]) {
      expect(prompt).toContain(line);
    }
  });

  it('quotes a reporting clock only as a deadline if reportable, right after the reporting rule (spec 2026-12-11)', () => {
    const prompt = agent?.prompt ?? '';
    expect(prompt).toContain(`- ${REPORTING_RULE}\n- ${CLOCKS_RULE}\n`);
    expect(CLOCKS_RULE).toContain('if the event is reportable');
    expect(CLOCKS_RULE).toContain('Never say an event is or is not reportable');
  });

  it('uses the same definition as the triage prompt', () => {
    expect(SYSTEM_PROMPT).toContain(DEFINITION_CORE);
  });
});

describe('the Automation action (R11)', () => {
  it('is a GET action with a native config form and an object output, offered by one provider', () => {
    const action = manifest.modules.action.find((a) => a.key === AUTOMATION_ACTION_KEY) as
      | (ActionModule & {
          config: { resource: string; render: string };
          outputs: Record<string, { type: string; nullable: boolean }>;
          outputContext: { entityName: string; outputType: string; outputDomain: string };
        })
      | undefined;
    expect(action).toMatchObject({
      actionVerb: 'GET',
      function: 'auto-determination-fn',
      config: { resource: 'automation-config', render: 'native' },
      outputContext: { entityName: 'complaint', outputType: 'OBJECT', outputDomain: 'nightround' },
    });
    expect(Object.keys(action?.outputs ?? {})).toEqual([
      'outcome',
      'reportabilityNeeded',
      'daysSinceDayZero',
      'decidedAt',
      'path',
      'nextReportingDue',
      'reportingOverdue',
    ]);
    expect(action?.description.length).toBeLessThanOrEqual(255);
    expect(action?.function.length).toBeLessThanOrEqual(23);
    expect(manifest.modules.function).toContainEqual({
      key: 'auto-determination-fn',
      handler: 'index.automationDeterminationAction',
    });
    expect(action?.outputContext.entityName.length).toBeLessThanOrEqual(12);
    const providers = manifest.modules['automation:actionProvider'] as {
      key: string;
      actions: string[];
    }[];
    expect(providers).toEqual([{ key: AUTOMATION_PROVIDER_KEY, actions: [AUTOMATION_ACTION_KEY] }]);
    const [mcp] = manifest.modules['rovo:mcp'];
    expect(mcp?.tools).not.toContain(AUTOMATION_ACTION_KEY);
  });
});
