import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { Radio } from '@atlaskit/radio';
import Textfield from '@atlaskit/textfield';
import { useEffect, useRef, useState } from 'react';
import type { AdminState, UserOption } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { errorIdFor, Field } from '../shared/Field';
import { Notice } from '../shared/Notice';
import {
  lotThresholdProblem,
  parseProjectKeys,
  REGIME_OPTIONS,
  REGIMES_LEGEND,
  regimeOption,
  SCAN_WINDOW_OPTIONS,
  SETTINGS_COPY,
  searchProblem,
  searchResultText,
} from './admin-labels';

type Reviewer = AdminState['settings']['reviewers'][number];

/**
 * Spec §6.3: protected projects, designated reviewers, the daily LLM cap, and (Plan 4 R12) the
 * Night round's default window and the lot threshold for "Consider CAPA"; (spec 2026-12-11) the
 * reporting regimes whose clocks Nightround shows.
 */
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
  const [windowDays, setWindowDays] = useState(admin.settings.scanWindowDays);
  const [threshold, setThreshold] = useState(String(admin.settings.lotThreshold));
  const [regimes, setRegimes] = useState(regimeOption(admin.settings.reportingRegimes));
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const thresholdField = useRef<HTMLInputElement>(null);
  // The wizard protects CORV and Remove demo data unprotects it: the field follows a saved list
  // that changed elsewhere on the page, so a later Save cannot quietly undo it.
  const saved = admin.settings.protectedProjects.join(', ');
  useEffect(() => setProjects(saved), [saved]);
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
    const problem = lotThresholdProblem(threshold);
    setThresholdError(problem);
    if (problem) {
      thresholdField.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const next = await call<AdminState>('saveSettings', {
        protectedProjects: parseProjectKeys(projects),
        reviewers: reviewers.map((r) => r.accountId),
        dailyLlmCap: Number(cap),
        scanWindowDays: windowDays,
        lotThreshold: Number(threshold.trim()),
        reportingRegimes: [
          ...(REGIME_OPTIONS.find((o) => o.id === regimes)?.regimes ?? ['FDA', 'EU_MDR']),
        ],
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
      <Field label={SETTINGS_COPY.windowLegend} group>
        <Inline space="space.200" shouldWrap>
          {SCAN_WINDOW_OPTIONS.map((days) => (
            <Radio
              key={days}
              name="nr-scan-window"
              value={String(days)}
              label={SETTINGS_COPY.windowOption(days)}
              isChecked={windowDays === days}
              onChange={() => setWindowDays(days)}
            />
          ))}
        </Inline>
      </Field>
      <Field
        label={SETTINGS_COPY.thresholdLabel}
        htmlFor="nr-lot-threshold"
        error={thresholdError ?? undefined}
      >
        <Textfield
          id="nr-lot-threshold"
          ref={thresholdField}
          type="number"
          min={1}
          max={50}
          value={threshold}
          isInvalid={thresholdError !== null}
          aria-describedby={thresholdError ? errorIdFor('nr-lot-threshold') : undefined}
          onChange={(e) => {
            setThreshold(e.currentTarget.value);
            setThresholdError(null);
          }}
        />
      </Field>
      <Field label={REGIMES_LEGEND} group>
        <Inline space="space.200" shouldWrap>
          {REGIME_OPTIONS.map((option) => (
            <Radio
              key={option.id}
              name="nr-reporting-regimes"
              value={option.id}
              label={option.label}
              isChecked={regimes === option.id}
              onChange={() => setRegimes(option.id)}
            />
          ))}
        </Inline>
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
