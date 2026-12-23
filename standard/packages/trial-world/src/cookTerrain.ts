/**
 * The terrain stage of the cook: heightfields on the global lattice, and the four baked maps of a
 * square region cooked to textures, cached at the bake level.
 *
 * A bake is the expensive step, so its result (the four texture descriptors) is cached under a key of
 * everything that determines its pixels and their encoding: the recipe fields the world function and
 * the planners read, a hash of the ground sets' decoded content, the region, the texel counts, the
 * gutter, the occluder boxes within reach (and with `water` the far occluders within reach), the codec settings and the encoder's arguments, `BAKE_VERSION` and the digest of the code the bake
 * worker runs (`BAKE_CODE_FILES`), so an edit of the bake or the world function misses. A hit counts only
 * when all four blobs are still in the store; the blobs land before the cache entry that names them.
 * The bake pool is started on the first miss, so a finished cook resumes without starting it.
 */
import { createHash } from 'node:crypto';
import { TextureResourceSchema, type HeightfieldResource, type TextureResource } from '@pof-std/contracts';
import { ktxArgs, sourceDigest, TEXTURE_CODEC_VERSION, type BlobStore, type CookCache, type KtxTool, type MaterialDraft, type TextureCooker } from '@pof-std/engine-cook';
import { encodePhf1, type Grid, type Heightfield } from '@pof-std/engine-world';
import type { BakeJob, Occluder, TerrainMaps } from './bake.ts';
import { createBakePool, type BakePool } from './bakePool.ts';
import type { GroundSet } from './groundSets.ts';
import { lightGutterFor, lightTexelsFor, type Recipe } from './recipe.ts';
import { turnedBounds, type TurnedBox } from './occluderIndex.ts';
import { defaultRelief } from './relief.ts';
import type { WorldFn } from './worldFn.ts';

/** Bump when the bake's output for the same key changes in a way the code digest cannot see. */
export const BAKE_VERSION = 4;
/** Every file the bake worker runs (bakeWorkerMain.ts and what it imports); a bake cache key holds their digest. */
export const BAKE_CODE_FILES: readonly URL[] = ['./bake.ts', './bakeWorkerMain.ts', './groundSets.ts', './occluderIndex.ts', './relief.ts', './rng.ts', './softSun.ts', './streets.ts', './townGrid.ts', './worldFn.ts']
  .map((f) => new URL(f, import.meta.url));
/** `sourceDigest(BAKE_CODE_FILES)`. */
export const bakeCodeDigest = (): string => sourceDigest(BAKE_CODE_FILES);
/** Metres around a region within which a box can shade it: the sun's reach (256), the sky's (24), the caches' margins. */
const OCCLUDER_REACH = 300;
export const PHF1_CODEC_VERSION = 1;

export interface Region {
  minX: number;
  minZ: number;
  size: number;
  texels: number;
  /** The root's region: nothing is drawn on the root, so its light map's g channel has no occluders (equals r). */
  root?: true;
}

export interface TerrainTextures {
  baseColor: TextureResource;
  normal: TextureResource;
  orm: TextureResource;
  light: TextureResource;
}

/** Heights at `(k0 + i) * spacing` on both axes, quantised with the grid's height range. */
export function regionHeightfield(fn: WorldFn, grid: Grid, minX: number, minZ: number, size: number, spacing: number): Heightfield {
  const per = size / spacing;
  const kx = minX / spacing;
  const kz = minZ / spacing;
  if (!Number.isInteger(per) || !Number.isInteger(kx) || !Number.isInteger(kz)) {
    throw new RangeError(`region ${minX}, ${minZ} size ${size} is not on the ${spacing} m lattice`);
  }
  const samples = per + 1;
  const heights = new Uint16Array(samples * samples);
  const scale = 65535 / (grid.heightMax - grid.heightMin);
  for (let j = 0; j < samples; j++) {
    for (let i = 0; i < samples; i++) {
      const q = Math.round((fn.height((kx + i) * spacing, (kz + j) * spacing) - grid.heightMin) * scale);
      heights[j * samples + i] = q < 0 ? 0 : q > 65535 ? 65535 : q;
    }
  }
  return { samples, spacing, heightMin: grid.heightMin, heightMax: grid.heightMax, heights };
}

export async function putHeightfield(store: BlobStore, h: Heightfield): Promise<HeightfieldResource> {
  const put = await store.put(encodePhf1(h));
  return { kind: 'heightfield', sha256: put.sha256, bytes: put.bytes, codecVersion: PHF1_CODEC_VERSION, codec: 'phf1', samples: h.samples, spacing: h.spacing };
}

/** A bake's cache key: see the header. `code` defaults to `bakeCodeDigest()`; `args` is a seam for tests. */
export function bakeCacheKey(recipe: Recipe, groundKey: string, job: BakeJob, toolSha256: string, code: string = bakeCodeDigest(), args: typeof ktxArgs = ktxArgs): unknown {
  const { supercompression, gutter } = recipe;
  return {
    stage: 'bake',
    version: BAKE_VERSION,
    code,
    world: { seed: recipe.seed, grid: recipe.grid, heightSpacing: recipe.heightSpacing, town: recipe.town, bridge: recipe.bridge, routes: recipe.routes },
    ground: groundKey,
    job,
    encode: {
      supercompression, toolSha256, codecVersion: TEXTURE_CODEC_VERSION,
      args: MAPS.map((role) => args({ role, channels: 'rgb', supercompression, gutter }, 'input.png', 'output.ktx2')),
    },
  };
}

/** A hash of what the bake reads from the ground sets: names, tiling and every texel. */
export function groundSetsKey(sets: GroundSet[]): string {
  const h = createHash('sha256');
  for (const s of sets) {
    h.update(`${s.name}\0${s.metresPerTile}\0${s.wrap}\0`);
    for (const img of [s.baseColor, s.normal, s.roughness]) {
      h.update(`${img.width}x${img.height}\0`);
      h.update(img.rgba);
    }
  }
  return h.digest('hex');
}

/**
 * A terrain material over a region's four maps: the UV transform addresses the interior, inside the gutter. Every
 * terrain material is of the `ground` family.
 */
export function terrainMaterial(t: TerrainTextures, texels: number, gutter: number): MaterialDraft {
  const side = texels + 2 * gutter;
  const scale = texels / side;
  const offset = gutter / side;
  return {
    ...t,
    kind: 'standard', family: 'ground', normalSpace: 'world', vertexColor: 'none', alpha: 'opaque', wrap: 'clamp',
    uvScale: [scale, scale], uvOffset: [offset, offset],
  };
}

/**
 * The bake job of a region; the job carries everything revision 2 adds, so it is in the cache key: the painted relief
 * (a recipe with `rocks`) and, with `water`, the two-channel softened light map and the turned far occluders `far`
 * (ledger R27; within reach: what stays drawn while a cell's or a shard's terrain shows): the g channel reads them in a
 * cell or shard region and none in the root, the sky term reads them everywhere. With `water` the caller leaves the far
 * sites' axis-aligned boxes out of `occluders` (generate.ts), so each far site occludes the sky once, turned.
 */
export function terrainBakeJob(recipe: Recipe, r: Region, occluders: Occluder[], far: TurnedBox[] = []): BakeJob {
  const j: BakeJob = { minX: r.minX, minZ: r.minZ, size: r.size, texels: r.texels, gutter: recipe.gutter, occluders, lightTexels: lightTexelsFor(r.texels) };
  if (recipe.rocks !== undefined) j.relief = defaultRelief(recipe.seed);
  if (recipe.water !== undefined) {
    j.lightOccluders = r.root === true ? [] : far;
    j.skyOccluders = far;
  }
  return j;
}

export interface TerrainCookerOptions {
  recipe: Recipe;
  store: BlobStore;
  cache: CookCache;
  textures: TextureCooker;
  tool: KtxTool;
  /** What the bake pool's workers load. */
  source: { kitsRoot: string } | { synthetic: true };
  groundKey: string;
  /** Every occluder of the world; a region's key and bake take those within reach. */
  occluders: Occluder[];
  /**
   * The far occluders turned with their sites (a recipe with `water`: the light map's g channel and the sky term), likewise
   * taken within reach; required with `water`, since without them g would silently equal r.
   */
  farOccluders?: TurnedBox[];
}

export interface TerrainCooker {
  /** The region's textures from the cache, or undefined. */
  lookup(r: Region): Promise<TerrainTextures | undefined>;
  bake(r: Region): Promise<TerrainMaps>;
  /** Cooks the four maps, then records the bake in the cache. */
  encode(r: Region, maps: TerrainMaps): Promise<TerrainTextures>;
  close(): Promise<void>;
}

const MAPS = ['baseColor', 'normal', 'orm', 'light'] as const;

export function createTerrainCooker(o: TerrainCookerOptions): TerrainCooker {
  const { recipe } = o;
  if (recipe.water !== undefined && o.farOccluders === undefined) {
    throw new Error(`createTerrainCooker: recipe ${recipe.id} has water but no far occluders were given: its light maps' g channel would equal r`);
  }
  let pool: Promise<BakePool> | undefined;
  const reaches = (r: Region, b: Occluder): boolean => b.max[0] >= r.minX - OCCLUDER_REACH && b.min[0] <= r.minX + r.size + OCCLUDER_REACH
    && b.max[2] >= r.minZ - OCCLUDER_REACH && b.min[2] <= r.minZ + r.size + OCCLUDER_REACH;
  const job = (r: Region): BakeJob =>
    terrainBakeJob(recipe, r, o.occluders.filter((b) => reaches(r, b)), (o.farOccluders ?? []).filter((b) => reaches(r, turnedBounds(b))));
  const keyOf = (r: Region) => bakeCacheKey(recipe, o.groundKey, job(r), o.tool.sha256);

  return {
    async lookup(r) {
      const hit = (await o.cache.get(keyOf(r))) as Record<string, unknown> | undefined;
      if (hit === undefined || hit === null || typeof hit !== 'object') return undefined;
      const out: Partial<TerrainTextures> = {};
      for (const m of MAPS) {
        const p = TextureResourceSchema.safeParse(hit[m]);
        if (!p.success || !(await o.store.has(p.data.sha256, p.data.bytes))) return undefined;
        out[m] = p.data;
      }
      return out as TerrainTextures;
    },
    async bake(r) {
      pool ??= createBakePool(recipe, o.source, Math.max(1, Math.min(recipe.jobs, 8)));
      return (await pool).bake(job(r));
    },
    async encode(r, maps) {
      const gutter = recipe.gutter;
      const cook = (m: (typeof MAPS)[number]) =>
        o.textures.cook({
          image: maps[m], role: m, channels: 'rgb', supercompression: recipe.supercompression,
          gutter: m === 'light' ? lightGutterFor(r.texels, gutter) : gutter,
        });
      const [baseColor, normal, orm, light] = await Promise.all(MAPS.map(cook));
      const t: TerrainTextures = { baseColor, normal, orm, light };
      await o.cache.set(keyOf(r), t);
      return t;
    },
    async close() {
      if (pool) await pool.then((p) => p.close(), () => {});
    },
  };
}
