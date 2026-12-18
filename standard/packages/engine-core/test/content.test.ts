import { describe, expect, it } from 'vitest';
import { buildContent, createHookRegistry, loadContent, type EngineIssue } from '../src/index.ts';
import { sampleContent, sampleFiles, sampleManifest, sampleRegistry } from './fixtures/load.ts';

type Files = Record<string, any>;

function load(edit: (f: Files) => void, registry = sampleRegistry()) {
  const files = structuredClone(sampleFiles()) as Files;
  edit(files);
  return loadContent(sampleManifest(), files, registry);
}

function issuesOf(r: ReturnType<typeof load>): EngineIssue[] {
  expect(r.ok).toBe(false);
  return r.ok ? [] : r.issues;
}

describe('content loading', () => {
  it('loads the sample game: refs resolved, rules defaulted, elements free', () => {
    const c = sampleContent();
    expect(Object.keys(c.units).sort()).toEqual(['ash-wolf', 'knight', 'mage', 'stone-golem']);
    expect(Object.keys(c.skills)).toHaveLength(11);
    // firebolt's `ref` to burn-chance is inlined
    expect(c.skills.firebolt.effects[1]).toEqual({ kind: 'status', id: 'burning', turns: 2, chance: 50 });
    expect(c.battles['first-gate'].rules.telegraphFrames).toBe(30);
    expect(c.battles['first-gate'].allies[1]).toEqual({ unit: 'mage', row: 'back', lane: 0 });
    expect(c.units['ash-wolf'].affinities).toEqual({ fire: 1.5 });
  });

  it('refuses a battle with 4 foes at battles.0.foes', () => {
    const issues = issuesOf(load((f) => f['data/battles.json'].battles[0].foes.push('ash-wolf', 'ash-wolf')));
    expect(issues).toContainEqual(
      expect.objectContaining({ file: 'data/battles.json', path: 'battles.0.foes', message: 'a battle has at most 3 foes' }),
    );
  });

  it('refuses an unknown hook id at load, pointing at the effect', () => {
    const issues = issuesOf(load((f) => (f['data/skills.json'].skills[6].effects[1].id = 'tremblor')));
    expect(issues).toEqual([
      expect.objectContaining({ file: 'data/skills.json', path: 'skills.6.effects.1.id', code: 'unknown-ref' }),
    ]);
    expect(issues[0].message).toContain('unknown hook "tremblor"');
  });

  it('refuses a skill whose effect references a missing named effect', () => {
    const issues = issuesOf(load((f) => (f['data/skills.json'].effects = [])));
    expect(issues).toEqual([
      { file: 'data/skills.json', path: 'skills.4.effects.1.id', message: 'unknown effect "burn-chance"', code: 'unknown-ref' },
    ]);
  });

  it("checks hook args against the hook's own schema", () => {
    const issues = issuesOf(load((f) => (f['data/skills.json'].skills[6].effects[1].args = { chance: 500 })));
    expect(issues).toEqual([expect.objectContaining({ file: 'data/skills.json', path: 'skills.6.effects.1.args.chance' })]);
  });

  it('refuses unknown skills, units and statuses, duplicates and malformed fields', () => {
    expect(issuesOf(load((f) => f['data/units.json'].units[0].skills.push('nope')))).toEqual([
      expect.objectContaining({ file: 'data/units.json', path: 'units.0.skills.3', code: 'unknown-ref' }),
    ]);
    expect(issuesOf(load((f) => (f['data/battles.json'].battles[0].allies[1].unit = 'ghost')))).toEqual([
      expect.objectContaining({ file: 'data/battles.json', path: 'battles.0.allies.1.unit', code: 'unknown-ref' }),
    ]);
    expect(issuesOf(load((f) => (f['data/skills.json'].skills[2].effects[0].id = 'calm')))).toEqual([
      expect.objectContaining({ path: 'skills.2.effects.0.id', message: 'unknown status "calm"' }),
    ]);
    expect(issuesOf(load((f) => f['data/battles.json'].units = [f['data/units.json'].units[0]]))).toEqual([
      expect.objectContaining({ file: 'data/battles.json', path: 'units.0.id', code: 'duplicate' }),
    ]);
    expect(issuesOf(load((f) => (f['data/skills.json'].skills[1].timing.window.perfect = 9)))).toEqual([
      expect.objectContaining({ path: 'skills.1.timing.window.perfect' }),
    ]);
    expect(issuesOf(load((f) => (f['data/units.json'].units[0].stats.luck = 3)))).toEqual([
      expect.objectContaining({ path: 'units.0.stats' }),
    ]);
  });

  it('refuses a missing file, a bad manifest, and hooks without a registry', () => {
    const files = sampleFiles();
    delete files['data/skills.json'];
    const r1 = loadContent(sampleManifest(), files, sampleRegistry());
    expect(r1.ok ? [] : r1.issues).toEqual([expect.objectContaining({ file: 'manifest', path: 'data.1', code: 'missing-file' })]);
    const r2 = loadContent({ ...sampleManifest(), format: 'pof.engine-game/9' }, sampleFiles(), sampleRegistry());
    expect(r2.ok ? [] : r2.issues).toEqual([expect.objectContaining({ file: 'manifest', path: 'format' })]);
    const r3 = loadContent(sampleManifest(), sampleFiles());
    expect(r3.ok ? [] : r3.issues).toEqual([expect.objectContaining({ file: 'manifest', path: 'hooks' })]);
  });

  it('a hook registry refuses duplicates and bad ids instead of throwing', () => {
    const r = createHookRegistry();
    expect(r.registerHook('tremor', (ctx) => ({ state: ctx.state, events: [] })).ok).toBe(true);
    expect(r.registerHook('tremor', (ctx) => ({ state: ctx.state, events: [] })).ok).toBe(false);
    expect(r.registerHook('Bad Id', (ctx) => ({ state: ctx.state, events: [] })).ok).toBe(false);
    expect(r.ids()).toEqual(['tremor']);
  });

  it('buildContent works without a manifest (an inline document)', () => {
    const r = buildContent([
      {
        file: 'inline',
        data: {
          units: [{ id: 'dummy', name: 'Dummy', stats: { hp: 10, atk: 1, def: 0, mag: 0, res: 0, spd: 1 }, skills: ['poke'] }],
          skills: [{ id: 'poke', name: 'Poke', cost: 0, target: 'enemy', effects: [{ kind: 'damage', power: 100, scale: 'atk' }] }],
          battles: [{ id: 'duel', allies: ['dummy'], foes: ['dummy'], arena: 'yard' }],
        },
      },
    ]);
    expect(r.ok).toBe(true);
  });
});
