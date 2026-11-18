# @nightround/contract

The data Nightround writes to Jira is a public, versioned contract. Any tool that reads Jira issue properties (Jira Automation, ScriptRunner, an eQMS connector, a BI job) can rely on it.

| Issue property | Meaning |
|---|---|
| `nightround-triage` | The screening suggestion. Not a decision. |
| `nightround-determination` | Mirror of the complaint determination. The record in Nightround storage is the source of truth; `hash` detects tampering. |
| `nightround-seed` | Marks demo data. |

Every property carries `schemaVersion`. JSON Schemas live in [`schema/`](./schema) and are generated from the zod schemas in this package; a test fails if they drift.

```ts
import { DeterminationInputSchema, needsReportabilityAssessment } from '@nightround/contract';

declare const formValues: unknown;

const input = DeterminationInputSchema.parse(formValues); // throws with field-level messages
if (needsReportabilityAssessment(input)) {
  // show "Reportability assessment needed"
}
```

`canonicalJson` and `hashRecord` (Node only) are in `@nightround/contract/hash`; the main entry point has no Node dependencies and is safe for browser bundles.

Reading a property with the Jira REST API:

    GET /rest/api/3/issue/CORV-12/properties/nightround-determination
