import { Text } from '@atlaskit/primitives/compiled';
import { Notice } from '../shared/Notice';
import { GUIDE_COPY } from './wizard-labels';

/**
 * Shown when steps 1 to 4 are done: the four screens to open, in order. `took` is the time a
 * "Set up the demo" run took, when this page ran one; the counts are the ones in GUIDE_COPY.
 */
export function JudgePath({ took }: { took: string | null }) {
  return (
    <Notice tone="success" title={GUIDE_COPY.title}>
      {took && <Text>{took}</Text>}
      <ol className="nr-points">
        {GUIDE_COPY.items.map((item) => (
          <li key={item}>
            <Text>{item}</Text>
          </li>
        ))}
      </ol>
    </Notice>
  );
}
