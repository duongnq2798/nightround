import { Box, Stack, Text } from '@atlaskit/primitives/compiled';
import { meterTokens, usageLevel } from './admin-labels';

const ROUND = 'var(--ds-radius-full, 999px)';

/**
 * LLM calls today against the daily cap (dataviz meter: 8px, fully rounded, the fill carries the
 * level on a lighter track of the same hue). The bar is decoration; the text carries the figures.
 */
export function UsageMeter({ used, cap }: { used: number; cap: number }) {
  const usage = usageLevel(used, cap);
  const tokens = meterTokens(usage.level);
  return (
    <Stack space="space.050">
      <Box
        aria-hidden="true"
        backgroundColor={tokens.track}
        style={{ height: 8, maxWidth: 320, borderRadius: ROUND, overflow: 'hidden' }}
      >
        <Box
          backgroundColor={tokens.fill}
          style={{
            width: `${Math.round(usage.ratio * 100)}%`,
            height: '100%',
            borderRadius: ROUND,
          }}
        />
      </Box>
      {usage.note && <Text size="small">{usage.note}</Text>}
    </Stack>
  );
}
