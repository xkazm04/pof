/**
 * The water stage of the cook (a recipe with `water`, water.ts): the water material's two code-made images cooked once,
 * then every selected cell's river surface and the root fallback encoded as PMS1 blobs. The meshes are small and
 * their encoding cheap, so nothing is cached: a second run encodes them again and the store keeps one blob each.
 */
import type { BlobStore, MaterialDraft, TextureCooker } from '@pof-std/engine-cook';
import { encodePms1 } from '@pof-std/engine-cook';
import { cellIndex } from '@pof-std/engine-world';
import type { CookedAsset } from './cookAssets.ts';
import { rockGround } from './grounding.ts';
import type { Recipe } from './recipe.ts';
import { preparedWater, waterCellMesh, waterFallbackMesh, waterImages, type WaterMesh } from './water.ts';
import type { WorldFn } from './worldFn.ts';

export interface CookedWater {
  /** Per cell index: the cell's surface and its placement's translation. */
  cells: Map<number, { asset: CookedAsset; t: [number, number, number] }>;
  fallback?: { asset: CookedAsset; t: [number, number, number] };
  /** Triangles of every cell mesh, and of the fallback (figures for the report). */
  triangles: { cells: number[]; fallback: number };
}

export interface WaterCookOptions {
  recipe: Recipe;
  fn: WorldFn;
  store: BlobStore;
  textures: TextureCooker;
  selected(x: number, z: number): boolean;
}

export async function cookWater(o: WaterCookOptions): Promise<CookedWater> {
  const { recipe, fn } = o;
  const w = recipe.water;
  if (w === undefined) throw new Error(`cookWater: recipe ${recipe.id} has no water block`);
  const images = waterImages();
  const cook = (image: (typeof images)['baseColor'], role: 'baseColor' | 'normal') =>
    o.textures.cook({ image, role, channels: 'rgb', supercompression: recipe.supercompression, gutter: 0 });
  const [baseColor, normal] = await Promise.all([cook(images.baseColor, 'baseColor'), cook(images.normal, 'normal')]);
  // A water material has no family and no ORM; the vertex colour is white with the depth in alpha, so 'tint' leaves the colour as it is.
  const material: MaterialDraft = {
    kind: 'water', normalSpace: 'tangent', vertexColor: 'tint', alpha: 'opaque', wrap: 'repeat', uvScale: [1, 1], uvOffset: [0, 0], baseColor, normal,
  };
  const asset = async (id: string, m: WaterMesh): Promise<CookedAsset> => {
    const { bytes, descriptor } = await encodePms1(preparedWater(id, m, w.tileMetres));
    const put = await o.store.put(bytes);
    return { id, mesh: { ...descriptor, sha256: put.sha256, bytes: put.bytes }, materials: [material], lastLod: 0 };
  };

  const g = recipe.grid;
  const ground = rockGround(fn, recipe);
  const out: CookedWater = { cells: new Map(), triangles: { cells: [], fallback: 0 } };
  for (let z = 0; z < g.cellsZ; z++) {
    for (let x = 0; x < g.cellsX; x++) {
      if (!o.selected(x, z)) continue;
      const m = waterCellMesh(recipe, fn, ground, x, z);
      if (m === undefined) continue;
      out.cells.set(cellIndex(g, x, z), { asset: await asset(`water-${x}-${z}`, m), t: m.t });
      out.triangles.cells.push(m.indices.length / 3);
    }
  }
  const fb = waterFallbackMesh(recipe, fn);
  if (fb !== undefined) {
    out.fallback = { asset: await asset('water-fallback', fb), t: fb.t };
    out.triangles.fallback = fb.indices.length / 3;
  }
  return out;
}
