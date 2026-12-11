# @nightround/contract

The data Nightround writes to Jira is a public, versioned contract. Any tool that reads Jira issue properties (Jira Automation, ScriptRunner, an eQMS connector, a BI job) can rely on it.

| Issue property | Meaning |
|---|---|
| `nightround-triage` | The screening suggestion. Not a decision. |
| `nightround-determination` | Mirror of the complaint determination. The record in Nightround storage is the source of truth; `hash` detects tampering. |
| `nightround-seed` | Marks demo data. |

## What `hash` covers

`nightround-determination.hash` is `determinationHash(record)` from `@nightround/contract/hash`: the sha256 of the canonical JSON (sorted keys, `undefined` dropped) of the full determination record Nightround stores in Forge SQL. The record is every field of `DeterminationRecordSchema`; the hash itself is not part of it.

When the recorder's Atlassian account is closed, Nightround erases it (spec 2026-12-11, personal data reporting): `decidedBy` becomes the fixed marker `erased-account` in both the record and the property, and neither `hash` is recomputed. The hash stays the hash of the record as it was first written, with the original `decidedBy`. An integration therefore cannot recompute the hash of an erased determination; Nightround checks it against the hash it stored with the record. `erased-account` is not an account ID: do not look it up as a user.

The record, not the property, is the source of truth. Nightround compares the property's `recordId`, `outcome`, `path`, `decidedBy`, `decidedAt` and `hash` with the stored record. A property that was edited by hand, copied from another issue, or written by something other than Nightround has no matching record: the panel shows "Determination record mismatch", and the safety net reopens the request if it was resolved. An external tool that wants to check a property gets the record from Nightround's actions and recomputes the hash with `determinationHash`.

`nightround-triage` may also carry `contentHash` (the sha256 of the ticket text the triage read, so a reader can tell whether the triage is current) and `rationale` (the LLM's reason, at most 400 characters). Both are optional, so `schemaVersion` stays 1.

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
