import { route } from '@forge/api';
import { PROPERTY_KEYS } from '@nightround/contract';
import { field, type Json } from '../domain/json';
import { mapLimit, SCAN_BATCH, SCAN_CONCURRENCY } from '../domain/night-round';
import { collectPages } from '../domain/pages';
import { ISSUE_KEY_RE } from '../domain/settings';
import type { ClosedRequest, Identity, IssuePort, Logger, ScanIssue, SearchPort } from '../ports';
import { type Jira, jiraAs, ok, type Reply } from './jira';
import {
  changelogPage,
  errorText,
  keyJql,
  refusedKeys,
  scanIssueFrom,
  searchPage,
  statusMoves,
  visibleFrom,
} from './jira-map';

/** Requests read per search in a scan batch (R1). */
export const READ_CHUNK = SCAN_BATCH;
/** Keys checked per search of the user's visibility. */
export const VISIBLE_CHUNK = 100;
/** M5: visibility searches in flight at once. */
export const VISIBLE_PARALLEL = 4;
/** IDs a page while listing a scan's requests; only keys are asked for, so pages can be large. */
const ID_PAGE = 500;
/** Requests a page while listing closed requests as the user. */
const USER_PAGE = 100;
const CHANGELOG_PAGE = 100;
/** Histories read per changelog; the newest is the last, so the whole changelog is read. */
const MAX_HISTORIES = 10_000;
const READ_FIELDS = [
  'summary',
  'description',
  'comment',
  'created',
  'resolutiondate',
  'status',
  'issuetype',
  'project',
];
const READ_PROPERTIES = [PROPERTY_KEYS.triage, PROPERTY_KEYS.determination, PROPERTY_KEYS.seed];
const VISIBLE_FIELDS = ['summary', 'resolutiondate', 'status'];

/** Jira refused a search; the reply says why. */
class SearchRefused extends Error {
  override readonly name = 'SearchRefused';
  constructor(
    what: string,
    readonly reply: Reply,
  ) {
    super(`${what}: HTTP ${reply.status} ${errorText(reply.body)}`.trim());
  }
}

/** Every page of one enhanced JQL search (POST /rest/api/3/search/jql), following nextPageToken. */
export async function searchAll(
  jira: Jira,
  body: Json,
  what: string,
  limit = Number.POSITIVE_INFINITY,
): Promise<unknown[]> {
  const issues: unknown[] = [];
  let token: string | null = null;
  do {
    const reply = await jira.request(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: token ? { ...body, nextPageToken: token } : body,
    });
    if (reply.status < 200 || reply.status > 299) throw new SearchRefused(what, reply);
    const page = searchPage(reply.body);
    issues.push(...page.issues);
    token = page.nextPageToken;
  } while (token && issues.length < limit);
  return issues;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The Night round's Jira reads (spec §6.2): as the app while scanning, as the user for the page. */
export class ForgeSearch implements SearchPort {
  /** Status ID to its category key, read once per job (one instance serves one invocation). */
  private readonly categories = new Map<string, Promise<string>>();

  constructor(
    private readonly issues: Pick<IssuePort, 'read'>,
    private readonly as: (identity: Identity) => Jira = jiraAs,
    private readonly log?: Logger,
  ) {}

  async closedIds(jql: string, limit: number): Promise<string[]> {
    // The scan works by request key (its rows, records and findings are keyed by it), so the
    // search asks for the key, which comes with the ID.
    const issues = await searchAll(
      this.as('app'),
      { jql, fields: ['key'], maxResults: ID_PAGE },
      'list the closed requests',
      limit,
    );
    return issues
      .map((issue) => String(field(issue, 'key') ?? ''))
      .filter((key) => ISSUE_KEY_RE.test(key))
      .slice(0, limit);
  }

  async readBatch(ids: string[]): Promise<ScanIssue[]> {
    const found = await this.searchKeys(
      'app',
      'id',
      ids,
      READ_CHUNK,
      { fields: READ_FIELDS, properties: READ_PROPERTIES },
      'read closed requests',
    );
    // Requests that may hold a Nightround note, or more comments than the search embeds, are read
    // in full, a few at a time; the map keeps the order of `ids`.
    const read = await mapLimit(found, SCAN_CONCURRENCY, async (raw) => {
      const { issue, fullRead } = scanIssueFrom(raw);
      if (!fullRead) return issue;
      const full = await this.issues.read(issue.key, 'app');
      return full ? { ...full, resolved: issue.resolved } : null;
    });
    const byKey = new Map<string, ScanIssue>();
    for (const issue of read) if (issue) byKey.set(issue.key, issue);
    return ids.flatMap((id) => byKey.get(id) ?? []);
  }

  async closer(issueKey: string): Promise<string | null> {
    const jira = this.as('app');
    const histories = await collectPages(async (startAt) => {
      const reply = await jira.request(
        route`/rest/api/3/issue/${issueKey}/changelog?startAt=${String(startAt)}&maxResults=${String(CHANGELOG_PAGE)}`,
      );
      return changelogPage(ok(reply, `changelog of ${issueKey}`));
    }, MAX_HISTORIES);
    for (const move of statusMoves(histories)) {
      if ((await this.categoryOf(move.toStatusId)) === 'done') return move.accountId;
    }
    return null;
  }

  async visible(
    keys: string[],
  ): Promise<Map<string, { summary: string; resolved: string | null; status: string }>> {
    const found = await this.searchKeys(
      'user',
      'key',
      keys,
      VISIBLE_CHUNK,
      { fields: VISIBLE_FIELDS },
      'check which requests you can view',
    );
    return new Map(found.map(visibleFrom));
  }

  async closedAsUser(jql: string, limit: number): Promise<ClosedRequest[]> {
    const found = await searchAll(
      this.as('user'),
      { jql, fields: VISIBLE_FIELDS, maxResults: USER_PAGE },
      'list closed requests',
      limit,
    );
    return found
      .map(visibleFrom)
      .filter(([key]) => ISSUE_KEY_RE.test(key))
      .slice(0, limit)
      .map(([key, value]) => ({ key, ...value }));
  }

  /**
   * Every issue of `keys` that the identity's search returns, `size` keys a search. Jira refuses a
   * whole search that names a request it cannot find or the identity cannot see: those keys are
   * left out and the rest searched again.
   */
  private async searchKeys(
    identity: Identity,
    clause: 'id' | 'key',
    keys: string[],
    size: number,
    body: Json,
    what: string,
  ): Promise<unknown[]> {
    const jira = this.as(identity);
    const wanted = [...new Set(keys)].filter((key) => ISSUE_KEY_RE.test(key));
    const searchChunk = async (chunk: string[]): Promise<unknown[]> => {
      let left = chunk;
      while (left.length > 0) {
        try {
          return await searchAll(
            jira,
            { ...body, jql: keyJql(clause, left), maxResults: size },
            what,
          );
        } catch (error) {
          const refused =
            error instanceof SearchRefused && error.reply.status === 400
              ? refusedKeys(error.reply.body, left)
              : [];
          if (refused.length === 0) throw error;
          this.log?.warn('search dropped keys', {
            what,
            dropped: refused.length,
            keys: refused,
          });
          left = left.filter((key) => !refused.includes(key));
        }
      }
      return [];
    };
    // M5: a few chunks at a time; the results keep the chunk order.
    const parts = await mapLimit(chunks(wanted, size), VISIBLE_PARALLEL, searchChunk);
    return parts.flat();
  }

  private categoryOf(statusId: string): Promise<string> {
    let category = this.categories.get(statusId);
    if (!category) {
      category = this.as('app')
        .request(route`/rest/api/3/status/${statusId}`)
        .then((reply) =>
          // A status deleted since the move has no category any more: it does not count as Done.
          reply.status === 404
            ? ''
            : String(field(ok(reply, `status ${statusId}`), 'statusCategory', 'key') ?? ''),
        );
      this.categories.set(statusId, category);
      category.catch(() => this.categories.delete(statusId));
    }
    return category;
  }
}
