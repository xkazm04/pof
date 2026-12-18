import { describe, expect, it } from 'vitest';
import { applyCommands, assetIdsOf, createScene, diffScenes, isEmptyDiff, type Scene, type SceneCommand, type SpriteNode } from '../src/index.ts';

const sprite = (id: string, over: Partial<SpriteNode> = {}): SpriteNode => ({
  kind: 'sprite',
  id,
  layer: 'actors',
  material: { albedo: `${id}.png`, blend: 'normal' },
  x: 0,
  y: 0,
  z: 0,
  ...over,
});

const base = (): Scene =>
  applyCommands(createScene(), [
    { op: 'add', node: { kind: 'layer', id: 'bg', parallax: 0.5, sort: 'none', order: 0 } },
    { op: 'add', node: { kind: 'layer', id: 'actors', parallax: 1, sort: 'depth', order: 1 } },
  ]).scene;

const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

describe('applyCommands', () => {
  it('adds, sets and removes nodes', () => {
    let s = base();
    s = applyCommands(s, [{ op: 'add', node: sprite('a') }, { op: 'add', node: sprite('b', { x: 5 }) }]).scene;
    expect(Object.keys(s.sprites)).toEqual(['a', 'b']);
    s = applyCommands(s, [{ op: 'set', kind: 'sprite', id: 'a', patch: { x: 10, alpha: 0.5 } }]).scene;
    expect(s.sprites.a.x).toBe(10);
    expect(s.sprites.a.alpha).toBe(0.5);
    expect(s.sprites.a.material.albedo).toBe('a.png');
    s = applyCommands(s, [{ op: 'remove', id: 'b' }]).scene;
    expect(Object.keys(s.sprites)).toEqual(['a']);
    expect(s.seq.b).toBeUndefined();
  });

  it('is pure: the input scene is never mutated (frozen input still applies)', () => {
    const s0 = deepFreeze(applyCommands(base(), [{ op: 'add', node: sprite('a') }]).scene);
    const before = JSON.stringify(s0);
    const { scene: s1, issues } = applyCommands(s0, [
      { op: 'set', kind: 'sprite', id: 'a', patch: { x: 3 } },
      { op: 'add', node: sprite('c') },
      { op: 'camera', patch: { x: 40 } },
      { op: 'effect', effect: { kind: 'flash', durationMs: 100, intensity: 1 } },
      { op: 'advance', dtMs: 16 },
      { op: 'remove', id: 'c' },
    ]);
    expect(issues).toEqual([]);
    expect(JSON.stringify(s0)).toBe(before);
    expect(s1).not.toBe(s0);
    expect(s1.sprites.a.x).toBe(3);
    expect(s1.camera.x).toBe(40);
  });

  it('applies in order: a later command sees an earlier one', () => {
    const { scene, issues } = applyCommands(base(), [
      { op: 'add', node: sprite('a') },
      { op: 'set', kind: 'sprite', id: 'a', patch: { x: 1 } },
      { op: 'set', kind: 'sprite', id: 'a', patch: { x: 2 } },
      { op: 'remove', id: 'a' },
      { op: 'add', node: sprite('a', { x: 9 }) },
    ]);
    expect(issues).toEqual([]);
    expect(scene.sprites.a.x).toBe(9);
    // the re-added node gets a later insertion sequence
    expect(scene.seq.a).toBe(scene.nextSeq - 1);
  });

  it('keeps identity of untouched nodes and returns the same scene for a no-op batch', () => {
    const s0 = applyCommands(base(), [{ op: 'add', node: sprite('a') }, { op: 'add', node: sprite('b') }]).scene;
    const s1 = applyCommands(s0, [{ op: 'set', kind: 'sprite', id: 'a', patch: { y: 4 } }]).scene;
    expect(s1.sprites.b).toBe(s0.sprites.b);
    expect(s1.sprites.a).not.toBe(s0.sprites.a);
    expect(s1.lights).toBe(s0.lights);
    expect(applyCommands(s1, []).scene).toBe(s1);
  });

  it('skips and reports commands that cannot apply, without throwing', () => {
    const s0 = applyCommands(base(), [{ op: 'add', node: sprite('a') }]).scene;
    const cmds: SceneCommand[] = [
      { op: 'add', node: sprite('a') },
      { op: 'add', node: sprite('x', { layer: 'nope' }) },
      { op: 'set', kind: 'sprite', id: 'ghost', patch: { x: 1 } },
      { op: 'set', kind: 'light', id: 'a', patch: { intensity: 1 } },
      { op: 'remove', id: 'ghost' },
      { op: 'remove', id: 'actors' },
      { op: 'effect', effect: { kind: 'shake', durationMs: 0, intensity: 3 } },
      { op: 'set', kind: 'sprite', id: 'a', patch: { layer: 'nope' } },
    ];
    const { scene, issues } = applyCommands(s0, cmds);
    expect(issues.map((i) => i.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(scene).toBe(s0);
  });

  it('advance moves time and expires finished effects', () => {
    let s = applyCommands(base(), [
      { op: 'effect', effect: { kind: 'flash', durationMs: 100, intensity: 1 } },
      { op: 'effect', effect: { kind: 'shake', durationMs: 300, intensity: 4 } },
    ]).scene;
    s = applyCommands(s, [{ op: 'advance', dtMs: 150 }]).scene;
    expect(s.timeMs).toBe(150);
    expect(s.effects.map((e) => e.kind)).toEqual(['shake']);
    s = applyCommands(s, [{ op: 'advance', dtMs: 150 }]).scene;
    expect(s.effects).toEqual([]);
  });
});

describe('diffScenes / assetIdsOf', () => {
  it('reports added, changed and removed by identity', () => {
    const s0 = applyCommands(base(), [{ op: 'add', node: sprite('a') }, { op: 'add', node: sprite('b') }]).scene;
    const s1 = applyCommands(s0, [
      { op: 'set', kind: 'sprite', id: 'a', patch: { x: 1 } },
      { op: 'remove', id: 'b' },
      { op: 'add', node: sprite('c') },
    ]).scene;
    const d = diffScenes(s0, s1);
    expect(d.sprites).toEqual({ added: ['c'], changed: ['a'], removed: ['b'] });
    expect(d.lights).toEqual({ added: [], changed: [], removed: [] });
    expect(d.camera).toBe(false);
    expect(isEmptyDiff(diffScenes(s1, s1))).toBe(true);
    expect(diffScenes(undefined, s1).sprites.added.sort()).toEqual(['a', 'c']);
  });

  it('lists every material asset once', () => {
    const s = applyCommands(base(), [
      { op: 'add', node: sprite('a', { material: { albedo: 'page', normal: 'page.n', blend: 'normal' } }) },
      { op: 'add', node: sprite('b', { material: { albedo: 'page', emissive: 'page.e', blend: 'add' } }) },
    ]).scene;
    expect(assetIdsOf(s)).toEqual(['page', 'page.n', 'page.e']);
  });
});
