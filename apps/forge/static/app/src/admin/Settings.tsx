import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import Textfield from '@atlaskit/textfield';
import { useState } from 'react';
import type { AdminState, UserOption } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { Field } from '../shared/Field';
import { Notice } from '../shared/Notice';
import { parseProjectKeys, searchProblem, searchResultText } from './admin-labels';

type Reviewer = AdminState['settings']['reviewers'][number];

/** Spec §6.3: protected projects, designated reviewers, the daily LLM cap. */
export function SettingsCard({
  admin,
  onSaved,
}: {
  admin: AdminState;
  onSaved: (next: AdminState) => void;
}) {
  const [projects, setProjects] = useState(admin.settings.protectedProjects.join(', '));
  const [reviewers, setReviewers] = useState<Reviewer[]>(admin.settings.reviewers);
  const [cap, setCap] = useState(String(admin.settings.dailyLlmCap));
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<UserOption[]>([]);
  const [searched, setSearched] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [problem, setProblem] = useState<string | null>(null);

  const search = async () => {
    const issue = searchProblem(query);
    setProblem(issue);
    if (issue) {
      setFound([]);
      setSearched(false);
      return;
    }
    try {
      setFound(await call<UserOption[]>('findUsers', { query }));
      setSearched(true);
    } catch (error) {
      setNote({ ok: false, text: messageOf(error) });
    }
  };

  const add = (user: UserOption) => {
    if (!reviewers.some((r) => r.accountId === user.accountId)) setReviewers([...reviewers, user]);
    setFound([]);
    setSearched(false);
    setProblem(null);
    setQuery('');
  };

  const save = async () => {
    setBusy(true);
    try {
      const next = await call<AdminState>('saveSettings', {
        protectedProjects: parseProjectKeys(projects),
        reviewers: reviewers.map((r) => r.accountId),
        dailyLlmCap: Number(cap),
      });
      setReviewers(next.settings.reviewers);
      setNote({ ok: true, text: 'Settings saved.' });
      onSaved(next);
    } catch (error) {
      setNote({ ok: false, text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">
        Settings
      </Heading>
      <Field label="Protected projects (project keys, comma separated)" htmlFor="nr-projects">
        <Textfield
          id="nr-projects"
          value={projects}
          onChange={(e) => setProjects(e.currentTarget.value)}
        />
      </Field>
      <Field label="Complaint reviewers" group>
        {reviewers.length === 0 && (
          <Text size="small" color="color.text.subtle">
            No reviewers yet. Find a person below, or save with nobody listed to make yourself the
            reviewer.
          </Text>
        )}
        {reviewers.map((r) => (
          <Inline key={r.accountId} space="space.100" alignBlock="center" shouldWrap>
            <Text>{r.displayName ?? r.accountId}</Text>
            <Button
              appearance="subtle"
              spacing="compact"
              aria-label={`Remove ${r.displayName ?? r.accountId}`}
              onClick={() => setReviewers(reviewers.filter((x) => x.accountId !== r.accountId))}
            >
              Remove
            </Button>
          </Inline>
        ))}
        {/* A form, so Enter in the field searches; a grid, so the field shrinks and the button
            stays beside it at 320 px (a Textfield takes a whole wrapped row). */}
        <form
          className="nr-search"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <Textfield
            aria-label="Find a person"
            placeholder="Find a person by name"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Button type="submit">Search</Button>
        </form>
        <div role="status">
          {(problem || searched) && (
            <Text size="small" color="color.text.subtle">
              {problem ?? searchResultText(found.length)}
            </Text>
          )}
        </div>
        {found.map((user) => (
          <Inline key={user.accountId} space="space.100" alignBlock="center" shouldWrap>
            <Text>{user.displayName}</Text>
            <Button
              spacing="compact"
              aria-label={`Add ${user.displayName}`}
              onClick={() => add(user)}
            >
              Add
            </Button>
          </Inline>
        ))}
      </Field>
      <Field label="Daily LLM limit (calls per day, resets at 00:00 UTC)" htmlFor="nr-cap">
        <Textfield
          id="nr-cap"
          type="number"
          min={0}
          max={10000}
          value={cap}
          onChange={(e) => setCap(e.currentTarget.value)}
        />
      </Field>
      {note && (
        <Notice tone={note.ok ? 'success' : 'error'}>
          <Text>{note.text}</Text>
        </Notice>
      )}
      <Inline shouldWrap>
        <Button appearance="primary" isLoading={busy} onClick={() => void save()}>
          Save settings
        </Button>
      </Inline>
    </Stack>
  );
}
