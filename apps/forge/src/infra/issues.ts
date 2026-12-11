import { route } from '@forge/api';
import {
  type DeterminationProperty,
  PROPERTY_KEYS,
  type TriageProperty,
} from '@nightround/contract';
import type { UserOption } from '../api-types';
import { adfParagraph } from '../domain/adf';
import type { IssueSnapshot } from '../domain/content';
import { field } from '../domain/json';
import { collectPages, readWithComments } from '../domain/pages';
import { ERASED_ACCOUNT, ERASED_ACCOUNT_NAME } from '../domain/personal-data';
import type { TransitionOption } from '../domain/safety-net';
import type { Identity, IssuePort } from '../ports';
import { jiraAs, ok, success } from './jira';
import {
  commentPage,
  NOTE_PROPERTY,
  snapshotFrom,
  transitionOptions,
  userOptions,
} from './jira-map';

const FIELDS = 'summary,description,created,status,issuetype,project';
const PROPERTIES = [PROPERTY_KEYS.triage, PROPERTY_KEYS.determination, PROPERTY_KEYS.seed].join(
  ',',
);
const COMMENT_PAGE = '100';
/** Comments read per ticket; later ones are left out of the triage text. */
export const MAX_COMMENTS = 1000;

export class ForgeIssues implements IssuePort {
  async read(issueKey: string, as: Identity): Promise<IssueSnapshot | null> {
    const jira = jiraAs(as);
    const both = await readWithComments(
      async () => {
        const reply = await jira.request(
          route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}&properties=${PROPERTIES}`,
        );
        if (reply.status === 404 || reply.status === 403) return null;
        return ok(reply, `read ${issueKey}`);
      },
      () =>
        collectPages(async (startAt) => {
          const page = await jira.request(
            route`/rest/api/3/issue/${issueKey}/comment?startAt=${String(startAt)}&maxResults=${COMMENT_PAGE}&orderBy=created&expand=properties`,
          );
          return commentPage(ok(page, `comments of ${issueKey}`));
        }, MAX_COMMENTS),
    );
    return both && snapshotFrom(both.issue, both.comments);
  }

  async setTriage(issueKey: string, value: TriageProperty): Promise<void> {
    ok(
      await jiraAs('app').request(
        route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.triage}`,
        { method: 'PUT', body: value },
      ),
      `write the triage of ${issueKey}`,
    );
  }

  async setDetermination(issueKey: string, value: DeterminationProperty): Promise<void> {
    ok(
      await this.putDetermination('user', issueKey, value),
      `write the determination of ${issueKey}`,
    );
  }

  /** Closed accounts (spec 2026-12-11): the daily personal data run has no user, so it writes as the app. */
  async setDeterminationAsApp(issueKey: string, value: DeterminationProperty): Promise<boolean> {
    const reply = await this.putDetermination('app', issueKey, value);
    if (reply.status === 404) return false;
    ok(reply, `erase the recorder of ${issueKey}`);
    return true;
  }

  /** The property value as the app; null when the request or the property does not exist. */
  async determinationAsApp(issueKey: string): Promise<unknown> {
    const reply = await jiraAs('app').request(
      route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.determination}`,
    );
    if (reply.status === 404) return null;
    return field(ok(reply, `read the determination of ${issueKey}`), 'value') ?? null;
  }

  private putDetermination(as: Identity, issueKey: string, value: DeterminationProperty) {
    return jiraAs(as).request(
      route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEYS.determination}`,
      { method: 'PUT', body: value },
    );
  }

  async transitions(issueKey: string): Promise<TransitionOption[]> {
    return this.listTransitions('app', issueKey);
  }

  async transition(issueKey: string, transitionId: string): Promise<void> {
    return this.move('app', issueKey, transitionId);
  }

  async addInternalComment(
    issueKey: string,
    text: string,
  ): Promise<{ id: string; public: boolean }> {
    return this.comment('app', issueKey, text);
  }

  async deleteComment(issueKey: string, commentId: string): Promise<void> {
    return this.removeComment('app', issueKey, commentId);
  }

  async transitionsAsUser(issueKey: string): Promise<TransitionOption[]> {
    return this.listTransitions('user', issueKey);
  }

  async transitionAsUser(issueKey: string, transitionId: string): Promise<void> {
    return this.move('user', issueKey, transitionId);
  }

  async addInternalCommentAsUser(
    issueKey: string,
    text: string,
  ): Promise<{ id: string; public: boolean }> {
    return this.comment('user', issueKey, text);
  }

  async deleteCommentAsUser(issueKey: string, commentId: string): Promise<void> {
    return this.removeComment('user', issueKey, commentId);
  }

  private async listTransitions(as: Identity, issueKey: string): Promise<TransitionOption[]> {
    const reply = await jiraAs(as).request(route`/rest/api/3/issue/${issueKey}/transitions`);
    return transitionOptions(ok(reply, `transitions of ${issueKey}`));
  }

  private async move(as: Identity, issueKey: string, transitionId: string): Promise<void> {
    ok(
      await jiraAs(as).request(route`/rest/api/3/issue/${issueKey}/transitions`, {
        method: 'POST',
        body: { transition: { id: transitionId } },
      }),
      `transition ${issueKey}`,
    );
  }

  /** `sd.public.comment` makes it internal in JSM; `nightround-note` keeps it out of triage. */
  private async comment(
    as: Identity,
    issueKey: string,
    text: string,
  ): Promise<{ id: string; public: boolean }> {
    const body = ok(
      await jiraAs(as).request(route`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        body: {
          body: adfParagraph(text),
          properties: [
            { key: 'sd.public.comment', value: { internal: true } },
            { key: NOTE_PROPERTY, value: { schemaVersion: 1 } },
          ],
        },
      }),
      `comment on ${issueKey}`,
    );
    return { id: String(field(body, 'id') ?? ''), public: field(body, 'jsdPublic') === true };
  }

  private async removeComment(as: Identity, issueKey: string, commentId: string): Promise<void> {
    ok(
      await jiraAs(as).request(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`, {
        method: 'DELETE',
      }),
      `delete comment ${commentId} on ${issueKey}`,
    );
  }

  async displayName(accountId: string, as: Identity = 'app'): Promise<string | null> {
    // The marker of a closed account names no one, so Jira is not asked.
    if (accountId === ERASED_ACCOUNT) return ERASED_ACCOUNT_NAME;
    const reply = await jiraAs(as).request(route`/rest/api/3/user?accountId=${accountId}`);
    const name = success(reply) ? field(reply.body, 'displayName') : null;
    return typeof name === 'string' ? name : null;
  }

  async findUsers(query: string): Promise<UserOption[]> {
    const reply = await jiraAs('user').request(
      route`/rest/api/3/user/search?query=${query}&maxResults=20`,
    );
    return userOptions(ok(reply, 'find users'));
  }
}
