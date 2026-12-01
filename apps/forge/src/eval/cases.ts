import { type EvalCase, EvalCaseSchema } from '@nightround/screening';
import type { EvalJob } from '../domain/jobs';
import blind from './data/blind.json';
import dev from './data/dev.json';
import dev2 from './data/dev2.json';

const SETS = { dev, dev2, blind };

export function casesFor(set: EvalJob['set']): EvalCase[] {
  return EvalCaseSchema.array().parse(SETS[set]);
}
