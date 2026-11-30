import { createHash } from 'node:crypto';
import { type DeterminationRecord, DeterminationRecordSchema } from './schemas.js';

/** Applies toJSON() first, as JSON.stringify does, so a Date becomes its ISO string. */
function resolveToJSON(value: unknown): unknown {
  if ((typeof value === 'object' && value !== null) || typeof value === 'function') {
    const toJSON = (value as { toJSON?: unknown }).toJSON;
    if (typeof toJSON === 'function') return (toJSON as () => unknown).call(value);
  }
  return value;
}

/**
 * Serializes one value with JSON.stringify semantics and sorted object keys.
 * Returns undefined when the value has no JSON form (undefined, function, symbol); the caller
 * decides: null inside an array, omitted from an object, TypeError at the top level.
 */
function serialize(input: unknown): string | undefined {
  const value = resolveToJSON(input);
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return undefined;
  }
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`Cannot canonicalize the non-finite number ${value}.`);
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'bigint') throw new TypeError('Cannot canonicalize a bigint.');
  if (Array.isArray(value)) {
    // Array.from reads holes as undefined; map would skip them and leave gaps in the output.
    return `[${Array.from(value, (item) => serialize(item) ?? 'null').join(',')}]`;
  }
  const members: [string, string][] = [];
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const text = serialize(entry);
    if (text !== undefined) members.push([key, text]);
  }
  members.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${members.map(([key, text]) => `${JSON.stringify(key)}:${text}`).join(',')}}`;
}

/** Canonical JSON: the same bytes for the same data, whatever the key order. Always a string or a throw. */
export function canonicalJson(value: unknown): string {
  const text = serialize(value);
  if (text === undefined) {
    throw new TypeError('Cannot canonicalize undefined, a function or a symbol.');
  }
  return text;
}

export function hashRecord(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

/**
 * The value of `nightround-determination.hash`: sha256 of the canonical JSON of the full record
 * (spec §14.5). Throws when the record does not pass DeterminationRecordSchema.
 */
export function determinationHash(record: DeterminationRecord): string {
  return hashRecord(DeterminationRecordSchema.parse(record));
}
