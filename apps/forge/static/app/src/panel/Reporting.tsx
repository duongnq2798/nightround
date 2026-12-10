import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { RadioGroup } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import { useEffect, useRef, useState } from 'react';
import type { ReportabilityPayload, ReportingState } from '../../../../src/api-types';
import type { DecisionOutcome, Regime } from '../../../../src/domain/reporting';
import { errorIdFor, Field } from '../shared/Field';
import { Notice } from '../shared/Notice';
import {
  clockAppearance,
  clockRule,
  clockStatusText,
  conditionText,
  confirmLines,
  type DecisionField,
  type DecisionForm,
  decisionFormIssues,
  decisionLine,
  dueText,
  earlierLine,
  emptyDecisionForm,
  OUTCOME_OPTIONS,
  REPORTING,
  sectionTone,
  supersededLine,
  toDecisionPayload,
  undecidedLine,
} from '../shared/reporting-labels';

/**
 * Moves keyboard focus to an element that is not focusable by itself, such as a heading or a line
 * of text (WCAG 2.4.3); -1 keeps it out of the tab order.
 */
function focusTarget(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.setAttribute('tabindex', '-1');
  element.focus();
}

/**
 * Spec 2026-12-11: one regime's Record reportability form, for designated reviewers. With a
 * current decision it changes it (fix round 1, I1): the newer row supersedes the older, which
 * stays in the history. A confirm step comes before the append-only write.
 */
function RecordForm({
  regime,
  changing,
  determinationId,
  dayZero,
  today,
  busy,
  onRecord,
  onRecorded,
}: {
  regime: Regime;
  /** The regime has a current decision: the form records a newer one. */
  changing: boolean;
  determinationId: string;
  dayZero: string;
  today: string;
  busy: boolean;
  /** Resolves to the refusal's message, or null once the decision is recorded. */
  onRecord: (payload: ReportabilityPayload) => Promise<string | null>;
  onRecorded: (regime: Regime) => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<DecisionForm>(emptyDecisionForm);
  const [showErrors, setShowErrors] = useState(false);
  const [review, setReview] = useState<ReportabilityPayload | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Fix round 2, N3: the button that was pressed leaves the page at each step, so focus moves to
  // the confirm notice's heading, and back to the chosen outcome on "Back to the form".
  const confirmHeading = useRef<HTMLHeadingElement>(null);
  const formStart = useRef<HTMLDivElement>(null);
  const returning = useRef(false);
  useEffect(() => {
    if (review) {
      focusTarget(confirmHeading.current);
      return;
    }
    if (!returning.current) return;
    returning.current = false;
    formStart.current?.querySelector<HTMLInputElement>('input:checked, input')?.focus();
  }, [review]);
  if (!open) {
    return (
      <Inline shouldWrap>
        {changing ? (
          <Button
            appearance="subtle"
            aria-label={REPORTING.changeLabel(regime)}
            onClick={() => setOpen(true)}
          >
            {REPORTING.change}
          </Button>
        ) : (
          <Button onClick={() => setOpen(true)}>{REPORTING.record(regime)}</Button>
        )}
      </Inline>
    );
  }
  const ctx = { determinationId, regime, dayZero, today };
  const close = () => {
    setOpen(false);
    setReview(null);
  };
  const back = () => {
    returning.current = true;
    setFailure(null);
    setReview(null);
  };
  const confirm = async (payload: ReportabilityPayload) => {
    setFailure(null);
    const refused = await onRecord(payload);
    // On success the form closes with the new state; the decision line takes focus.
    if (refused) setFailure(refused);
    else onRecorded(regime);
  };
  if (review) {
    return (
      <Notice
        tone="information"
        title={REPORTING.confirmQuestion}
        headingLevel="h4"
        headingRef={confirmHeading}
      >
        <ul className="nr-confirm">
          {confirmLines(review).map((line) => (
            <li key={line}>
              <Text>{line}</Text>
            </li>
          ))}
        </ul>
        {failure && (
          <div role="alert">
            <Text color="color.text.danger">{REPORTING.notRecorded(failure)}</Text>
          </div>
        )}
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" isLoading={busy} onClick={() => void confirm(review)}>
            {REPORTING.confirm}
          </Button>
          <Button appearance="subtle" onClick={back}>
            {REPORTING.back}
          </Button>
        </Inline>
      </Notice>
    );
  }
  const issues = decisionFormIssues(form, ctx);
  const issue = (field: DecisionField) =>
    showErrors ? issues.find((i) => i.field === field)?.text : undefined;
  const describedBy = (field: DecisionField, id: string) =>
    issue(field) ? errorIdFor(id) : undefined;
  const set = (patch: Partial<DecisionForm>) => setForm((current) => ({ ...current, ...patch }));
  const id = (field: string) => `nr-rd-${regime}-${field}`;
  const submit = () => {
    setShowErrors(true);
    const payload = toDecisionPayload(form, ctx);
    if (payload) setReview(payload);
  };
  return (
    <Stack space="space.150">
      <Heading size="xxsmall" as="h4">
        {changing ? REPORTING.changeHeading(regime) : REPORTING.formHeading(regime)}
      </Heading>
      <div ref={formStart}>
        <Field label={REPORTING.outcomeLegend} group error={issue('outcome')}>
          <RadioGroup
            name={id('outcome')}
            value={form.outcome ?? undefined}
            onChange={(e) => set({ outcome: e.currentTarget.value as DecisionOutcome })}
            options={OUTCOME_OPTIONS.map((o) => ({ name: id('outcome'), ...o }))}
          />
        </Field>
      </div>
      {form.outcome === 'REPORTED' && (
        <>
          <Field label={REPORTING.reportedOnLabel} htmlFor={id('date')} error={issue('reportedOn')}>
            <Textfield
              id={id('date')}
              type="date"
              isInvalid={Boolean(issue('reportedOn'))}
              aria-describedby={describedBy('reportedOn', id('date'))}
              value={form.reportedOn}
              min={dayZero}
              max={today}
              onChange={(e) => set({ reportedOn: e.currentTarget.value })}
            />
          </Field>
          <Field
            label={REPORTING.referenceLabel}
            htmlFor={id('reference')}
            error={issue('reference')}
          >
            <Textfield
              id={id('reference')}
              isInvalid={Boolean(issue('reference'))}
              aria-describedby={describedBy('reference', id('reference'))}
              value={form.reference}
              onChange={(e) => set({ reference: e.currentTarget.value })}
            />
          </Field>
        </>
      )}
      {(form.outcome === 'NOT_REPORTABLE' || form.outcome === 'NOT_APPLICABLE') && (
        <Field
          label={
            form.outcome === 'NOT_REPORTABLE'
              ? REPORTING.rationaleRequired
              : REPORTING.rationaleOptional
          }
          htmlFor={id('rationale')}
          error={issue('rationale')}
        >
          <TextArea
            id={id('rationale')}
            isInvalid={Boolean(issue('rationale'))}
            aria-describedby={describedBy('rationale', id('rationale'))}
            value={form.rationale}
            minimumRows={3}
            onChange={(e) => set({ rationale: e.target.value })}
          />
        </Field>
      )}
      {showErrors && issues.length > 0 && (
        <Notice tone="error" title={REPORTING.checkForm} headingLevel="h4">
          {issues.map(({ text }) => (
            <Text key={text} as="p">
              {text}
            </Text>
          ))}
        </Notice>
      )}
      <Inline space="space.100" shouldWrap>
        <Button appearance="primary" onClick={submit}>
          {REPORTING.submit}
        </Button>
        <Button appearance="subtle" onClick={close}>
          {REPORTING.cancel}
        </Button>
      </Inline>
    </Stack>
  );
}

/**
 * Spec 2026-12-11: the Reporting clocks section that replaced the "Reportability assessment
 * needed" banner. One row per clock with its rule, due date, status and condition; the current
 * decision per regime, the ones it superseded, for everyone; a Record reportability form per open
 * regime and a Change decision per decided one, for reviewers.
 */
export function ReportingClocks({
  reporting,
  dayZero,
  canReview,
  busy,
  onRecord,
}: {
  reporting: ReportingState;
  dayZero: string;
  canReview: boolean;
  busy: boolean;
  onRecord: (payload: ReportabilityPayload) => Promise<string | null>;
}) {
  const determinationId = reporting.determinationId;
  // Fix round 2, N3: after a decision is recorded, its line takes focus.
  const lineRefs = useRef<Partial<Record<Regime, HTMLElement | null>>>({});
  const [recorded, setRecorded] = useState<Regime | null>(null);
  useEffect(() => {
    if (!recorded) return;
    focusTarget(lineRefs.current[recorded]);
    setRecorded(null);
  }, [recorded]);
  const anyConditional = reporting.clocks.some((clock) => clock.conditional);
  return (
    <Stack space="space.150">
      <Notice tone={sectionTone(reporting)} title={REPORTING.heading} headingLevel="h3">
        <Text size="small">{REPORTING.lead}</Text>
        <ul className="nr-clocks" aria-label={REPORTING.clocksLabel}>
          {reporting.clocks.map((clock) => (
            <li key={`${clock.regime}-${clock.rule}`}>
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Text weight="bold">{clockRule(clock)}</Text>
                <Text>{dueText(clock)}</Text>
                <Lozenge appearance={clockAppearance(clock)}>{clockStatusText(clock)}</Lozenge>
              </Inline>
              {clock.condition && (
                <Text size="small" color="color.text.subtle">
                  {conditionText(clock.condition)}
                </Text>
              )}
            </li>
          ))}
        </ul>
        {anyConditional && (
          <Text size="small" color="color.text.subtle">
            {REPORTING.conditionalNote}
          </Text>
        )}
      </Notice>
      <Stack space="space.100">
        <Heading size="xxsmall" as="h3">
          {REPORTING.decisionsHeading}
        </Heading>
        {reporting.decisions.map(({ regime, decision, superseded, earlier }) => (
          <Stack key={regime} space="space.050">
            <div
              className="nr-record"
              ref={(element) => {
                lineRefs.current[regime] = element;
              }}
            >
              <Text size="small">{decision ? decisionLine(decision) : undecidedLine(regime)}</Text>
            </div>
            {decision?.rationale && (
              <Text size="small" color="color.text.subtle">
                {REPORTING.rationale(decision.rationale)}
              </Text>
            )}
            {superseded.map((older) => (
              <Text
                key={`${older.decidedAt}-${older.outcome}`}
                size="small"
                color="color.text.subtle"
              >
                {supersededLine(older)}
              </Text>
            ))}
            {earlier && (
              <Text size="small" color="color.text.subtle">
                {earlierLine(earlier)}
              </Text>
            )}
            {canReview && determinationId && (
              <RecordForm
                // A new decision resets the form to its closed state.
                key={decision?.decidedAt ?? 'none'}
                regime={regime}
                changing={decision !== null}
                determinationId={determinationId}
                dayZero={dayZero}
                today={reporting.today}
                busy={busy}
                onRecord={onRecord}
                onRecorded={setRecorded}
              />
            )}
          </Stack>
        ))}
        {reporting.open && !canReview && (
          <Text size="small" color="color.text.subtle">
            {REPORTING.readOnly}
          </Text>
        )}
      </Stack>
    </Stack>
  );
}
