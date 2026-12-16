import { afterEach, describe, expect, it } from 'vitest';
import { parseFrameworkPack, type FrameworkPack } from '@pof-std/contracts';
import { getCheck, listChecks, listFrameworks, loadFramework, validateFrameworkPack } from '@pof-std/knowhow';
import { tmpRoot, writePack } from './tmpRoot.ts';

const disposers: (() => void)[] = [];
afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
});
function scratch(copy = false): string {
  const t = tmpRoot(copy);
  disposers.push(t.dispose);
  return t.root;
}
function realPack(id: string): FrameworkPack {
  const r = loadFramework(id);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}

describe('the shipped packs', () => {
  it('listFrameworks returns exactly the two packs', () => {
    expect(listFrameworks()).toEqual(['decision-story', 'web-action']);
  });

  it.each([
    ['decision-story', 'story', ['validate', 'walk', 'unit-tests']],
    ['web-action', 'web', ['lint', 'unit-tests', 'boot']],
  ] as const)('%s loads, validates and keeps the shape the brief fixes', (id, engine, evidenceKinds) => {
    const r = loadFramework(id);
    expect(r.ok, r.ok ? '' : JSON.stringify(r.issues)).toBe(true);
    if (!r.ok) return;
    const p = r.value;
    expect(parseFrameworkPack(p).ok).toBe(true);
    expect(p.engine).toBe(engine);
    expect(p.version).toBe('0.1.0');
    expect(p.evidenceKinds).toEqual([...evidenceKinds]);
    expect(p.pillars.length).toBeGreaterThanOrEqual(4);
    expect(p.pillars.length).toBeLessThanOrEqual(6);
    expect(p.rules.length).toBeGreaterThanOrEqual(8);
    expect(p.rules.length).toBeLessThanOrEqual(14);
    expect(p.rubric.dimensions.length).toBeGreaterThanOrEqual(5);
    expect(p.rubric.dimensions.length).toBeLessThanOrEqual(6);
    expect(p.starter).toBeUndefined();
    for (const rule of p.rules) {
      expect(rule.source).toBe('seed');
      expect(rule.since).toBe('0.1.0');
      expect(rule.statement).toMatch(/^When .+, because .+\.$/);
      if (rule.check !== undefined) expect(getCheck(rule.check)).toBeDefined();
    }
    // Every registered check is used by at least one rule of each pack.
    expect(new Set(p.rules.flatMap((x) => (x.check ? [x.check] : [])))).toEqual(new Set(listChecks().map((c) => c.id)));
  });
});

describe('loadFramework refuses', () => {
  it('a pack whose rule names a check the registry does not have', () => {
    const root = scratch();
    const pack = structuredClone(realPack('decision-story'));
    pack.rules[2] = { ...pack.rules[2], check: 'no-such-check' };
    writePack(root, 'decision-story', pack);
    const r = loadFramework('decision-story', root);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues).toEqual([{ path: 'rules.2.check', message: 'unknown check "no-such-check": the registry has no such check' }]);
    // The same verdict in memory, without the file system.
    expect(validateFrameworkPack(pack).ok).toBe(false);
  });

  it('a pack that fails the contract', () => {
    const root = scratch();
    const pack = structuredClone(realPack('web-action')) as Record<string, unknown>;
    pack.version = 'one';
    writePack(root, 'web-action', pack);
    const r = loadFramework('web-action', root);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.path)).toEqual(['version']);
  });

  it('a pack whose id is not its folder name', () => {
    const root = scratch();
    writePack(root, 'other-name', realPack('web-action'));
    const r = loadFramework('other-name', root);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].path).toBe('id');
  });

  it('a missing pack, a non-slug id and unreadable JSON, without throwing', () => {
    const root = scratch();
    writePack(root, 'broken', '{ not json');
    for (const [id, at] of [['absent', root], ['../escape', root], ['broken', root]] as const) {
      const r = loadFramework(id, at);
      expect(r.ok).toBe(false);
    }
  });

  it('listFrameworks of an empty root is empty', () => {
    expect(listFrameworks(scratch())).toEqual([]);
  });
});
