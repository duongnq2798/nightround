import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { jsonSchemas } from '@nightround/contract';
import { describe, expect, it } from 'vitest';

const dir = new URL('../schema/', import.meta.url);

describe('published JSON Schemas', () => {
  it('match the zod schemas (run with UPDATE_SCHEMAS=1 to regenerate)', async () => {
    await mkdir(dir, { recursive: true });
    for (const [name, schema] of Object.entries(jsonSchemas())) {
      const file = new URL(`${name}.schema.json`, dir);
      const expected = `${JSON.stringify(schema, null, 2)}\n`;
      if (process.env.UPDATE_SCHEMAS) await writeFile(file, expected);
      const actual = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      expect(actual, `${name}.schema.json is stale`).toBe(expected);
    }
  });
});
