import Button from '@atlaskit/button/default/button';
import Heading from '@atlaskit/heading';
import { Inline, Stack, Text } from '@atlaskit/primitives/compiled';
import { useCallback, useEffect, useState } from 'react';
import type { EvalReport } from '../../../../src/api-types';
import { call, messageOf } from '../shared/api';
import { EVAL_SET_NAMES, falseAlarmLines, reportLines } from './admin-labels';

function ReportView({ report }: { report: EvalReport }) {
  const lines = reportLines(report);
  const alarms = falseAlarmLines(report.rows);
  return (
    <Stack space="space.050">
      <Heading size="xxsmall" as="h3">
        {lines.title}
      </Heading>
      {lines.body.map((line) => (
        <Text key={line} size="small">
          {line}
        </Text>
      ))}
      {alarms.length > 0 && (
        <Stack space="space.050">
          <Text size="small" weight="bold">
            False alarms
          </Text>
          {alarms.map((line) => (
            <Text key={line} size="small">
              {line}
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

/** Ruling R9: the live LLM measurement, development only. Blind reports carry totals only. */
export function MeasurementCard() {
  const [reports, setReports] = useState<EvalReport[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setReports(await call<EvalReport[]>('evalReports'));
    } catch (error) {
      setNote(messageOf(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const start = async (set: EvalReport['set']) => {
    setBusy(true);
    try {
      const { runId } = await call<{ runId: string }>('startEval', { set });
      setNote(
        `Measuring ${set} as run ${runId.slice(0, 8)}. It takes a few minutes; then select Refresh reports.`,
      );
    } catch (error) {
      setNote(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small" as="h2">
        Measurement (development only)
      </Heading>
      <Text size="small" color="color.text.subtle">
        Runs an eval set through the live LLM path. The blind set reports totals only.
      </Text>
      <Inline space="space.100" shouldWrap>
        {EVAL_SET_NAMES.map((set) => (
          <Button key={set} isDisabled={busy} onClick={() => void start(set)}>
            Measure {set}
          </Button>
        ))}
        <Button appearance="subtle" onClick={() => void refresh()}>
          Refresh reports
        </Button>
      </Inline>
      <div role="status">{note && <Text size="small">{note}</Text>}</div>
      {reports.map((report) => (
        <ReportView key={report.runId} report={report} />
      ))}
    </Stack>
  );
}
