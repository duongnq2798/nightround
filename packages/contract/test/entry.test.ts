import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const srcDir = new URL('../src/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, srcDir), 'utf8');

/** Source files reachable from `entry` through relative `from './x.js'` specifiers. */
function importGraph(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const match of read(name).matchAll(/from\s+'\.\/([\w-]+)\.js'/g)) visit(`${match[1]}.ts`);
  };
  visit(entry);
  return [...seen];
}

describe('@nightround/contract main entry point', () => {
  it('has no Node built-in import in its import graph, so browser bundles can use it', () => {
    const graph = importGraph('index.ts');
    expect(graph).toEqual(expect.arrayContaining(['index.ts', 'schemas.ts', 'vocab.ts']));
    expect(graph.filter((name) => /from\s+['"]node:/.test(read(name)))).toEqual([]);
  });
});
