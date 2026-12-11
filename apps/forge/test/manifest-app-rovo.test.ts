import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// Required from 5 Jan 2027 for apps with rovo:skill or rovo:mcp modules; without it Forge blocks
// deployments. Limits from the Forge manifest reference, "Rovo metadata".
const manifest = parse(readFileSync(join(__dirname, '..', 'manifest.yml'), 'utf8')) as {
  app: { rovo?: { tag: string; description: string; keywords: string[] } };
  modules: Record<string, unknown[]>;
};
const skillDirs = ['complaint-triage', 'night-round-review', 'lot-investigation'];

describe('app.rovo metadata', () => {
  it('is declared, because the manifest has rovo:skill and rovo:mcp modules', () => {
    expect(manifest.modules['rovo:skill']?.length).toBeGreaterThan(0);
    expect(manifest.modules['rovo:mcp']?.length).toBeGreaterThan(0);
    expect(manifest.app.rovo).toBeDefined();
  });

  it('keeps to the documented limits', () => {
    const rovo = manifest.app.rovo;
    if (!rovo) throw new Error('app.rovo is missing from the manifest');
    expect(rovo.tag.length).toBeGreaterThan(0);
    expect(rovo.tag.length).toBeLessThanOrEqual(8);
    expect(rovo.tag).toMatch(/^[a-z][a-z0-9]*$/);
    expect(rovo.description.length).toBeGreaterThan(0);
    expect(rovo.description.length).toBeLessThanOrEqual(100);
    expect(rovo.keywords.length).toBeGreaterThan(0);
    expect(rovo.keywords.join('').length).toBeLessThanOrEqual(50);
  });

  it('leaves room for the tag prefix on every skill name (at most 55 characters)', () => {
    for (const dir of skillDirs) {
      const text = readFileSync(join(__dirname, '..', 'skills', dir, 'SKILL.md'), 'utf8');
      const name = /^name:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? '';
      expect(name.length, dir).toBeGreaterThan(0);
      expect(name.length, dir).toBeLessThanOrEqual(55);
    }
  });
});
