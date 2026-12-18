/**
 * 2.5D draw order. Layers are bands drawn in ascending `order` (ties: insertion order), and inside
 * a layer its sort mode orders the sprites:
 *  - `depth`: farther first (z descending), then higher on screen first (y ascending), then insertion;
 *  - `y`: higher on screen first (y ascending), then farther first, then insertion (top-down style);
 *  - `none`: insertion order.
 * Layer-major is deliberate: a parallax band must never interleave with another band, or the
 * parallax offset would tear a sprite out of the band it belongs to.
 */
import type { LayerNode, Scene, SortMode, SpriteNode } from './scene.ts';

export interface LayerDrawList {
  layer: LayerNode;
  sprites: SpriteNode[];
}

const seqOf = (scene: Scene, id: string): number => scene.seq[id] ?? Number.MAX_SAFE_INTEGER;

export function orderedLayers(scene: Scene): LayerNode[] {
  return Object.values(scene.layers).sort((a, b) => a.order - b.order || seqOf(scene, a.id) - seqOf(scene, b.id));
}

export function compareSprites(mode: SortMode, a: SpriteNode, b: SpriteNode, seqA: number, seqB: number): number {
  if (mode === 'depth') return b.z - a.z || a.y - b.y || seqA - seqB;
  if (mode === 'y') return a.y - b.y || b.z - a.z || seqA - seqB;
  return seqA - seqB;
}

/** Sorts one layer's sprites by the layer's mode (a new array). */
export function sortLayerSprites(scene: Scene, layer: LayerNode, sprites: readonly SpriteNode[]): SpriteNode[] {
  return [...sprites].sort((a, b) => compareSprites(layer.sort, a, b, seqOf(scene, a.id), seqOf(scene, b.id)));
}

/** The whole frame's draw order: layers in order, each with its sorted sprites. */
export function drawOrder(scene: Scene): LayerDrawList[] {
  const byLayer = new Map<string, SpriteNode[]>();
  for (const s of Object.values(scene.sprites)) {
    const list = byLayer.get(s.layer);
    if (list) list.push(s);
    else byLayer.set(s.layer, [s]);
  }
  return orderedLayers(scene).map((layer) => ({ layer, sprites: sortLayerSprites(scene, layer, byLayer.get(layer.id) ?? []) }));
}

/** The flat sprite id sequence of `drawOrder`. */
export function drawSequence(scene: Scene): string[] {
  return drawOrder(scene).flatMap((l) => l.sprites.map((s) => s.id));
}
