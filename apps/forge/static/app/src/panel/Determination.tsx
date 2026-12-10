import Button from '@atlaskit/button/default/button';
import { Checkbox } from '@atlaskit/checkbox';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { Outcome, Tri } from '@nightround/contract';
import { type Ref, useState } from 'react';
import type {
  DeterminationView,
  PanelState,
  ReportabilityPayload,
  SubmitPayload,
} from '../../../../src/api-types';
import { REVIEWER_REQUIRED } from '../../../../src/domain/copy';
import { errorIdFor, Field } from '../shared/Field';
import {
  AE_FIELDS,
  CATEGORY_ORDER,
  categoryLabel,
  shortTime,
  TRI_ORDER,
  triLabel,
} from '../shared/labels';
import { Notice } from '../shared/Notice';
import { formPreview, REPORTING } from '../shared/reporting-labels';
import {
  aePrefillSource,
  type FormField,
  type FormState,
  formIssues,
  initialForm,
  MANUAL_SOURCE,
  needsReportability,
  toggle,
  toPayload,
  withDayZero,
} from './form-state';
import { ReportingClocks } from './Reporting';

/**
 * The recorded determination. App moves focus here after a submit (WCAG 2.4.3). A flagged
 * complaint shows its Reporting clocks first, where the reviewer looks (spec 2026-12-11).
 */
export function DeterminationSummary({
  view,
  state,
  busy,
  onRecord,
  ref,
}: {
  view: DeterminationView;
  state: Pick<PanelState, 'reporting' | 'today' | 'canReview'>;
  busy: boolean;
  onRecord: (payload: ReportabilityPayload) => Promise<string | null>;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="nr-determination-title" className="nr-record">
      <Stack space="space.100">
        <Heading size="xsmall" as="h2" id="nr-determination-title">
          Determination
        </Heading>
        {view.reportabilityFlag && state.reporting.applies && (
          <ReportingClocks
            reporting={state.reporting}
            dayZero={view.dayZero}
            canReview={state.canReview}
            busy={busy}
            onRecord={onRecord}
          />
        )}
        <Text>
          {view.outcome === 'COMPLAINT' ? 'Complaint' : 'Not a complaint'}, recorded by{' '}
          {view.decidedByName ?? 'a reviewer'} (
          {view.path === 'fast' ? 'fast path' : 'reviewer path'}) on {shortTime(view.decidedAt)}.
        </Text>
        <Text size="small">
          Record ID <span className="nr-mono">{view.recordId}</span>
        </Text>
        {view.allegationQuote && <Text as="em">“{view.allegationQuote}”</Text>}
        {view.categories.length > 0 && (
          <Text size="small">Categories: {view.categories.map(categoryLabel).join(', ')}</Text>
        )}
        <Text size="small">
          Adverse event facts:{' '}
          {AE_FIELDS.map(([key, label]) => `${label} ${triLabel(view.ae[key]).toLowerCase()}`).join(
            ', ',
          )}
          .
        </Text>
        <Text size="small">
          Day 0: {view.dayZero} ({view.dayZeroSource}).
        </Text>
        {view.rationale && <Text size="small">Rationale: {view.rationale}</Text>}
      </Stack>
    </section>
  );
}

/** Spec §6.1: everyone else sees the prefilled form read-only, with the reviewer prompt. */
function ReadOnlyForm({ form }: { form: PanelState['form'] }) {
  return (
    <Stack space="space.100">
      <Notice tone="information">
        <Text>{REVIEWER_REQUIRED}</Text>
      </Notice>
      {form.allegationQuote && <Text as="em">“{form.allegationQuote}”</Text>}
      {form.categories.length > 0 && (
        <Text size="small">
          Suggested categories: {form.categories.map(categoryLabel).join(', ')}
        </Text>
      )}
      <Text size="small">
        Day 0: {form.dayZero} ({form.dayZeroSource}).
      </Text>
    </Stack>
  );
}

/** Spec §6.1 full form. Only designated reviewers can submit it; the server checks that again. */
export function DeterminationForm({
  state,
  busy,
  onSubmit,
}: {
  state: PanelState;
  busy: boolean;
  onSubmit: (payload: SubmitPayload) => void;
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(state.form));
  // Task 14 design critique: a preselected "No" must read as a suggestion, not as a decision.
  const [aeSource] = useState(() => aePrefillSource(state));
  const [open, setOpen] = useState(!state.determination);
  const [showErrors, setShowErrors] = useState(false);

  if (!state.canReview) {
    return state.determination ? null : <ReadOnlyForm form={state.form} />;
  }
  if (!open) {
    return (
      <Inline shouldWrap>
        <Button onClick={() => setOpen(true)}>Revise the determination</Button>
      </Inline>
    );
  }

  const set = (patch: Partial<FormState>) => setForm((current) => ({ ...current, ...patch }));
  const issues = formIssues(form, state.today);
  // WCAG 3.3.1: after a submit attempt each field shows its own error and its control names it.
  const issue = (field: FormField) =>
    showErrors ? issues.find((i) => i.field === field)?.text : undefined;
  const describedBy = (field: FormField, id: string) => (issue(field) ? errorIdFor(id) : undefined);
  const suggestion = state.form.suggestedDayZero;
  const submit = () => {
    setShowErrors(true);
    const payload = toPayload(form, state.today);
    if (payload) onSubmit(payload);
  };

  return (
    <Stack space="space.200">
      <Heading size="xsmall" as="h2">
        {state.determination ? 'Revise the determination' : 'Record the determination'}
      </Heading>
      <Field label="Outcome" group error={issue('outcome')}>
        <RadioGroup
          name="nr-outcome"
          value={form.outcome ?? undefined}
          onChange={(e) => set({ outcome: e.currentTarget.value as Outcome })}
          options={[
            { name: 'nr-outcome', value: 'COMPLAINT', label: 'Complaint' },
            { name: 'nr-outcome', value: 'NOT_COMPLAINT', label: 'Not a complaint' },
          ]}
        />
      </Field>
      {form.outcome === 'COMPLAINT' && (
        <>
          <Field
            label="Allegation, quoted from the request"
            htmlFor="nr-quote"
            error={issue('quote')}
          >
            <TextArea
              id="nr-quote"
              isInvalid={Boolean(issue('quote'))}
              aria-describedby={describedBy('quote', 'nr-quote')}
              value={form.allegationQuote}
              maxLength={300}
              minimumRows={2}
              onChange={(e) => set({ allegationQuote: e.target.value })}
            />
          </Field>
          <Field label="Deficiency categories (ISO 13485 §3.4)" group error={issue('categories')}>
            {CATEGORY_ORDER.map((category) => (
              <Checkbox
                key={category}
                name="nr-categories"
                value={category}
                label={categoryLabel(category)}
                isChecked={form.categories.includes(category)}
                onChange={() => set({ categories: toggle(form.categories, category) })}
              />
            ))}
          </Field>
        </>
      )}
      {aeSource && (
        <Text size="small" color="color.text.subtle">
          Adverse event answers are prefilled from {aeSource}. Check each one.
        </Text>
      )}
      {AE_FIELDS.map(([key, label]) => (
        <Field key={key} label={label} group>
          <RadioGroup
            name={`nr-ae-${key}`}
            value={form.ae[key]}
            onChange={(e) => set({ ae: { ...form.ae, [key]: e.currentTarget.value as Tri } })}
            options={TRI_ORDER.map((fact) => ({
              name: `nr-ae-${key}`,
              value: fact,
              label: triLabel(fact),
            }))}
          />
        </Field>
      ))}
      <Field
        label="Day 0 (the date the company became aware)"
        htmlFor="nr-day-zero"
        error={issue('dayZero')}
      >
        <Textfield
          id="nr-day-zero"
          isInvalid={Boolean(issue('dayZero'))}
          aria-describedby={describedBy('dayZero', 'nr-day-zero')}
          type="date"
          value={form.dayZero}
          max={state.today}
          onChange={(e) => setForm(withDayZero(form, e.currentTarget.value, MANUAL_SOURCE))}
        />
        <Text size="small" color="color.text.subtle">
          {form.dayZeroSource}
        </Text>
        {suggestion && suggestion.date !== form.dayZero && (
          <Inline shouldWrap>
            <Button
              appearance="subtle"
              spacing="compact"
              onClick={() => setForm(withDayZero(form, suggestion.date, suggestion.source))}
            >
              Use suggested date {suggestion.date} ({suggestion.source})
            </Button>
          </Inline>
        )}
      </Field>
      <Field
        label={form.outcome === 'NOT_COMPLAINT' ? 'Rationale (required)' : 'Rationale'}
        htmlFor="nr-rationale"
        error={issue('rationale')}
      >
        <TextArea
          id="nr-rationale"
          isInvalid={Boolean(issue('rationale'))}
          aria-describedby={describedBy('rationale', 'nr-rationale')}
          value={form.rationale}
          maxLength={2000}
          minimumRows={3}
          onChange={(e) => set({ rationale: e.target.value })}
        />
      </Field>
      {needsReportability(form) && (
        <Notice tone="information">
          <Text>{formPreview(form, state.reporting.regimes, state.reporting.today)}</Text>
        </Notice>
      )}
      {state.reporting.decisions.some((row) => row.decision) && (
        <Text size="small" color="color.text.subtle">
          {REPORTING.reopenWarning}
        </Text>
      )}
      {showErrors && issues.length > 0 && (
        <Notice tone="error" title="Check the form" headingLevel="h3">
          {issues.map(({ text }) => (
            <Text key={text} as="p">
              {text}
            </Text>
          ))}
        </Notice>
      )}
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" isLoading={busy} onClick={submit}>
          Record determination
        </Button>
        {state.determination && (
          <Button appearance="subtle" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
      </Inline>
    </Stack>
  );
}
