import { describe, expect, it } from 'vitest';
import { applyCommands, createScene, drawOrder, drawSequence, type SceneCommand, type SpriteNode } from '../src/index.ts';

const sprite = (id: string, layer: string, x: number, y: number, z: number): SceneCommand => ({
  op: 'add',
  node: { kind: 'sprite', id, layer, material: { albedo: 'p', blend: 'normal' }, x, y, z } satisfies SpriteNode,
});

describe('2.5D draw order', () => {
  it('orders layers by `order`, then sprites by depth (far first), then y, then insertion', () => {
    const { scene, issues } = applyCommands(createScene(), [
      { op: 'add', node: { kind: 'layer', id: 'front', parallax: 1.2, sort: 'none', order: 5 } },
      { op: 'add', node: { kind: 'layer', id: 'actors', parallax: 1, sort: 'depth', order: 1 } },
      { op: 'add', node: { kind: 'layer', id: 'sky', parallax: 0.2, sort: 'none', order: 0 } },
      sprite('fog', 'front', 0, 0, 0),
      sprite('near', 'actors', 0, 50, 1),
      sprite('far', 'actors', 0, 10, 9),
      sprite('midHigh', 'actors', 0, 5, 4),
      sprite('midLow', 'actors', 0, 40, 4),
      sprite('midLow2', 'actors', 0, 40, 4),
      sprite('sun', 'sky', 0, 0, 100),
    ]);
    expect(issues).toEqual([]);
    expect(drawOrder(scene).map((l) => l.layer.id)).toEqual(['sky', 'actors', 'front']);
    // A far sprite in the sky layer still draws before every actor: layer-major.
    expect(drawSequence(scene)).toEqual(['sun', 'far', 'midHigh', 'midLow', 'midLow2', 'near', 'fog']);
  });

  it('y mode sorts top-down first, none keeps insertion', () => {
    const { scene } = applyCommands(createScene(), [
      { op: 'add', node: { kind: 'layer', id: 'ground', parallax: 1, sort: 'y', order: 0 } },
      { op: 'add', node: { kind: 'layer', id: 'ui', parallax: 0, sort: 'none', order: 1 } },
      sprite('low', 'ground', 0, 90, 0),
      sprite('high', 'ground', 0, 10, 0),
      sprite('u2', 'ui', 0, 90, 5),
      sprite('u1', 'ui', 0, 10, 0),
    ]);
    expect(drawSequence(scene)).toEqual(['high', 'low', 'u2', 'u1']);
  });

  it('equal layer orders tie-break by insertion; a re-sort follows a depth change', () => {
    let { scene } = applyCommands(createScene(), [
      { op: 'add', node: { kind: 'layer', id: 'a', parallax: 1, sort: 'depth', order: 0 } },
      { op: 'add', node: { kind: 'layer', id: 'b', parallax: 1, sort: 'depth', order: 0 } },
      sprite('a1', 'a', 0, 0, 1),
      sprite('a2', 'a', 0, 0, 2),
      sprite('b1', 'b', 0, 0, 0),
    ]);
    expect(drawSequence(scene)).toEqual(['a2', 'a1', 'b1']);
    scene = applyCommands(scene, [{ op: 'set', kind: 'sprite', id: 'a1', patch: { z: 3 } }]).scene;
    expect(drawSequence(scene)).toEqual(['a1', 'a2', 'b1']);
  });
});
