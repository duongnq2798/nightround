import { randomUUID } from 'node:crypto';
import { getAppContext } from '@forge/api';
import type { Deps, Logger, PersonalDataDeps } from '../ports';
import { AssetsRegistry } from './assets';
import { ForgeDemo } from './demo';
import { ensureSchema, forgeSql } from './forge-sql';
import { ForgeIssues } from './issues';
import { jiraAs } from './jira';
import { KvsMarks, KvsPending, KvsPersonalData, KvsReports, KvsSettings } from './kvs';
import { forgeLlm } from './llm';
import { forgeAccountReporter } from './privacy';
import { forgeQueue } from './queue';
import { ForgeRealtime } from './realtime';
import { ForgeSearch } from './search';
import {
  SqlAccounts,
  SqlDeterminations,
  SqlDeviceRegistry,
  SqlFindings,
  SqlHealth,
  SqlLotIndex,
  SqlReportability,
  SqlScans,
  SqlTriageCache,
  SqlUsage,
} from './sql';
import { ForgeGates } from './workflows';

/** One JSON line per event: keys, counts and reasons only, never ticket text (spec §4.5). */
export const consoleLog: Logger = {
  info: (message, data) => console.log(JSON.stringify({ level: 'info', message, ...data })),
  warn: (message, data) => console.warn(JSON.stringify({ level: 'warn', message, ...data })),
};

export function forgeDeps(): Deps {
  const issues = new ForgeIssues();
  const settings = new KvsSettings();
  return {
    issues,
    determinations: new SqlDeterminations(forgeSql, ensureSchema),
    reportability: new SqlReportability(forgeSql, ensureSchema),
    triageCache: new SqlTriageCache(forgeSql, ensureSchema),
    usage: new SqlUsage(forgeSql, ensureSchema),
    health: new SqlHealth(forgeSql, ensureSchema),
    llm: forgeLlm,
    settings,
    pending: new KvsPending(),
    marks: new KvsMarks(),
    queue: forgeQueue,
    reports: new KvsReports(),
    gates: new ForgeGates(),
    scans: new SqlScans(forgeSql, ensureSchema),
    findings: new SqlFindings(forgeSql, ensureSchema),
    lotIndex: new SqlLotIndex(forgeSql, ensureSchema),
    devices: new AssetsRegistry(
      new SqlDeviceRegistry(forgeSql, ensureSchema),
      settings,
      consoleLog,
    ),
    search: new ForgeSearch(issues, jiraAs, consoleLog),
    realtime: new ForgeRealtime(consoleLog),
    demo: new ForgeDemo(issues, jiraAs, consoleLog),
    personalData: new KvsPersonalData(),
    app: {
      info: () => {
        const context = getAppContext();
        return {
          appId: context.appAri.appId,
          environmentId: context.environmentAri.environmentId,
          environmentType: String(context.environmentType),
        };
      },
    },
    ids: () => randomUUID(),
    clock: () => new Date(),
    log: consoleLog,
  };
}

/** The daily personal data run: the SQL account columns, the API, the properties and the state. */
export function personalDataDeps(deps: Deps): PersonalDataDeps {
  return {
    accounts: new SqlAccounts(forgeSql, ensureSchema),
    reporter: forgeAccountReporter,
    properties: new ForgeIssues(),
    state: deps.personalData,
    settings: deps.settings,
    health: deps.health,
    ids: deps.ids,
    clock: deps.clock,
    log: deps.log,
  };
}
