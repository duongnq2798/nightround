import { z } from 'zod';
import { PROPERTY_KEYS } from './keys.js';
import {
  DeterminationPropertySchema,
  SeedPropertySchema,
  TriagePropertySchema,
} from './schemas.js';

export function jsonSchemas(): Record<string, object> {
  return {
    [PROPERTY_KEYS.triage]: z.toJSONSchema(TriagePropertySchema),
    [PROPERTY_KEYS.determination]: z.toJSONSchema(DeterminationPropertySchema),
    [PROPERTY_KEYS.seed]: z.toJSONSchema(SeedPropertySchema),
  };
}
