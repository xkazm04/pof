/** Box-shaped stand-ins for the kit assets, so the planners' tests and the generator's `synthetic` mode never need the kits. */
import type { SourceMesh } from '@pof-std/engine-cook';
import type { KitAsset, KitKind, KitMaterial } from './kits/kitTypes.ts';

/** A closed box `w` (x) by `h` (y) by `d` (z), origin at the centre of its base. */
export function boxMesh(name: string, w: number, h: number, d: number): SourceMesh {
  const x = w / 2, z = d / 2;
  const positions = new Float32Array([
    -x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z,
    -x, h, -z, x, h, -z, x, h, z, -x, h, z,
  ]);
  const indices = new Uint32Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
  ]);
  return { name, primitives: [{ slot: 'body', positions, indices }] };
}

const MATERIAL: KitMaterial = {
  baseColor: { width: 1, height: 1, rgba: new Uint8Array([128, 128, 128, 255]) },
  vertexColor: 'none',
  alpha: 'opaque',
  wrap: 'clamp',
  flipV: false,
};

export function boxAsset(id: string, kind: KitKind, w: number, h: number, d: number, extra: Partial<KitAsset> = {}, kit = 'synthetic'): KitAsset {
  return {
    id,
    kind,
    mesh: boxMesh(id, w, h, d),
    materials: { body: MATERIAL },
    footprint: { min: [-w / 2, -d / 2], max: [w / 2, d / 2] },
    provenance: { kit, file: 'synthetic', node: id, licence: 'CC0-1.0', images: [] },
    ...extra,
  };
}

/** A full set: buildings (one small enough for the miniature town), rocks (some under 1 m), the bridge pieces and furniture. */
export function syntheticAssets(): KitAsset[] {
  return [
    boxAsset('inn', 'building', 10, 8, 8),
    boxAsset('cottage', 'building', 6.4, 4.8, 5.5),
    boxAsset('mill', 'building', 8.7, 10, 5),
    boxAsset('warehouse', 'building', 7.9, 5.8, 7.6),
    boxAsset('shed', 'building', 4.5, 3, 3.6),
    boxAsset('hut', 'building', 3.6, 3, 3.6),
    boxAsset('pebble', 'rock', 0.9, 0.6, 0.8),
    boxAsset('boulder', 'rock', 2, 2, 1.9),
    boxAsset('slab', 'rock', 2.2, 1.2, 1.6),
    boxAsset('stone', 'rock', 1.5, 0.8, 1.4),
    boxAsset('menhir', 'rock', 1, 3.5, 1),
    boxAsset('approach', 'bridge', 14.5, 5.4, 5.6, { bridgeRole: 'abutment' }),
    boxAsset('span', 'bridge', 28.7, 6.3, 9.3, { bridgeRole: 'span' }),
    boxAsset('bales', 'furniture', 2.5, 1.4, 1.2, {}, 'browser-strategy'),
    boxAsset('cane', 'furniture', 3.6, 1, 1.4, {}, 'browser-strategy'),
    boxAsset('holdall', 'furniture', 0.7, 1, 0.9, {}, 'crpg-fallout'),
    boxAsset('crate', 'furniture', 0.5, 0.45, 0.9, {}, 'crpg-fallout'),
    boxAsset('table', 'furniture', 0.6, 1, 1.4, {}, 'crpg-fallout'),
    boxAsset('chair', 'furniture', 0.8, 1, 1.2, {}, 'crpg-fallout'),
    boxAsset('lamp', 'furniture', 0.2, 0.5, 0.2, {}, 'crpg-fallout'),
    boxAsset('pot', 'furniture', 0.5, 0.4, 0.5, {}, 'crpg-fallout'),
  ];
}
