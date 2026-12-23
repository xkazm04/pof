/**
 * The asset stage of the cook: each placed asset's mesh is prepared and encoded once, and each of its
 * images is cooked once (images shared between assets are cooked once as well), into blobs every layer
 * that places the asset shares.
 *
 * - `KitMaterial.flipV` is applied to a copy of the mesh's UVs (v becomes 1 - v) before `prepareMesh`.
 * - Meshes get LOD errors `[0, 0.05, 0.25]` m, tangents when a slot has a normal map, vertex colours
 *   when a slot reads them, a 64 m scale gate. A mesh is cached by its source content and recipe;
 *   the cache entry replays the findings `prepareMesh` logged, so a resumed cook reports the same gates.
 * - Images are resized (never in place: kit images are shared and read-only) to at most
 *   `assetTexelsMax` on the larger side, keeping the aspect, each side rounded up to a multiple of 4,
 *   at least 4.
 * - Every material is kind `standard`, with the family its slot name has in `kits/families.ts` (a slot in neither of
 *   its tables is refused); a mask material cuts at `DEFAULT_MASK_CUTOFF`.
 */
import { createHash } from 'node:crypto';
import { MeshResourceSchema, type MeshResource, type TextureResource } from '@pof-std/contracts';
import {
  PMS1_CODEC_VERSION, encodePms1, meshCodeDigest, meshLibraryVersion, prepareMesh,
  type BlobStore, type CookCache, type GateFinding, type GateLog, type MaterialDraft, type MeshRecipe, type RawImage,
  type SourceMesh, type TextureCooker,
} from '@pof-std/engine-cook';
import { DEFAULT_MASK_CUTOFF } from '@pof-std/engine-world';
import sharp from 'sharp';
import { kitMaterialFamily } from './kits/families.ts';
import type { KitMaterial } from './kits/kitTypes.ts';

export const MESH_LOD_ERRORS = [0, 0.05, 0.25];
export const MESH_MAX_EDGE_METRES = 64;
/** Bump when the asset stage changes what it hands `prepareMesh` (the flip, the recipe). */
const MESH_STAGE_VERSION = 1;

/** Anything the cook places: a kit asset, a synthetic box or the interior's room shell. */
export interface Cookable {
  id: string;
  mesh: SourceMesh;
  materials: Record<string, KitMaterial>;
  /** The LOD chain's error bounds; absent: `MESH_LOD_ERRORS` (the mill worker's segments take [0], one LOD). */
  lodErrorsMetres?: number[];
}

export interface CookedAsset {
  id: string;
  mesh: MeshResource;
  /** One material per slot of the cooked mesh, in its slot order. */
  materials: MaterialDraft[];
  /** The last LOD the mesh has (the coarse layers draw it). */
  lastLod: number;
}

export interface AssetCooker {
  /** Undefined when a gate refused (the findings are in the log). */
  cook(a: Cookable): Promise<CookedAsset | undefined>;
}

export interface AssetCookerOptions {
  store: BlobStore;
  cache: CookCache;
  textures: TextureCooker;
  log: GateLog;
  assetTexelsMax: number;
  supercompression: 'none' | 'zstd';
}

const ceil4 = (n: number): number => Math.max(4, Math.ceil(n / 4) * 4);

/** A mesh's cache key: the stage version, the codec version, the recipe, the source's hash, the mesh code's digest and the mesh library's version. */
export function meshCacheKey(recipe: MeshRecipe, source: string, code: string = meshCodeDigest(), library: string = meshLibraryVersion()): unknown {
  return { stage: 'mesh', version: MESH_STAGE_VERSION, codecVersion: PMS1_CODEC_VERSION, recipe, source, code, library };
}

/** A new image of at most `max` on the larger side (aspect kept, sides multiples of 4); the input itself when it already fits. */
export async function fitImage(img: RawImage, max: number): Promise<RawImage> {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const width = ceil4(Math.round(img.width * k));
  const height = ceil4(Math.round(img.height * k));
  if (width === img.width && height === img.height) return img;
  const input = Buffer.from(img.rgba.buffer, img.rgba.byteOffset, img.rgba.byteLength);
  const out = await sharp(input, { raw: { width: img.width, height: img.height, channels: 4 } }).resize(width, height, { fit: 'fill' }).raw().toBuffer();
  if (out.length !== width * height * 4) throw new Error(`resizing ${img.width}x${img.height} to ${width}x${height} gave ${out.length} bytes`);
  return { width, height, rgba: new Uint8Array(out.buffer, out.byteOffset, out.length) };
}

/** A copy of the mesh with v flipped in the primitives whose slot material asks for it. */
function flippedMesh(a: Cookable): SourceMesh {
  return {
    name: a.id,
    primitives: a.mesh.primitives.map((p) => {
      if (!a.materials[p.slot]?.flipV || p.uvs === undefined) return p;
      const uvs = new Float32Array(p.uvs.length);
      for (let i = 0; i < uvs.length; i += 2) {
        uvs[i] = p.uvs[i];
        uvs[i + 1] = 1 - p.uvs[i + 1];
      }
      return { ...p, uvs };
    }),
  };
}

function meshSourceHash(m: SourceMesh): string {
  const h = createHash('sha256');
  const add = (a: ArrayBufferView | undefined): void => {
    h.update(a === undefined ? '-' : `${a.byteLength}:`);
    if (a !== undefined) h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  };
  for (const p of m.primitives) {
    h.update(`${p.slot}\0`);
    for (const a of [p.positions, p.normals, p.uvs, p.colors, p.indices]) add(a);
  }
  return h.digest('hex');
}

const ROLES = ['baseColor', 'normal', 'orm', 'emissive'] as const;

export function createAssetCooker(o: AssetCookerOptions): AssetCooker {
  /** Per source image, per role and channels: the one cook of it. */
  const cooked = new WeakMap<RawImage, Map<string, Promise<TextureResource>>>();
  const texture = (img: RawImage, role: (typeof ROLES)[number], channels: 'rgb' | 'rgba'): Promise<TextureResource> => {
    let byJob = cooked.get(img);
    if (!byJob) cooked.set(img, (byJob = new Map()));
    const key = `${role}/${channels}`;
    let p = byJob.get(key);
    if (!p) {
      p = fitImage(img, o.assetTexelsMax).then((image) => o.textures.cook({ image, role, channels, supercompression: o.supercompression, gutter: 0 }));
      byJob.set(key, p);
    }
    return p;
  };

  const mesh = async (a: Cookable): Promise<MeshResource | undefined> => {
    const src = flippedMesh(a);
    const slots = new Set(src.primitives.map((p) => p.slot));
    const used = [...slots].map((s) => a.materials[s]).filter((m): m is KitMaterial => m !== undefined);
    const recipe: MeshRecipe = {
      lodErrorsMetres: a.lodErrorsMetres ?? MESH_LOD_ERRORS,
      maxEdgeMetres: MESH_MAX_EDGE_METRES,
      wantTangents: used.some((m) => m.normal !== undefined),
      keepColor: used.some((m) => m.vertexColor !== 'none'),
    };
    const key = meshCacheKey(recipe, meshSourceHash(src));
    const hit = (await o.cache.get(key)) as { descriptor?: unknown; findings?: GateFinding[] } | undefined;
    const parsed = MeshResourceSchema.safeParse(hit?.descriptor);
    if (parsed.success && Array.isArray(hit?.findings) && (await o.store.has(parsed.data.sha256, parsed.data.bytes))) {
      for (const f of hit.findings) o.log.add(f);
      return parsed.data;
    }
    const before = o.log.all().length;
    const prepared = await prepareMesh(src, recipe, o.log);
    const findings = o.log.all().slice(before).filter((f) => f.subject === src.name);
    if (!prepared) return undefined;
    const { bytes, descriptor } = await encodePms1(prepared);
    const put = await o.store.put(bytes);
    const resource: MeshResource = { ...descriptor, sha256: put.sha256, bytes: put.bytes };
    // The blob lands before the cache entry that names it.
    await o.cache.set(key, { descriptor: resource, findings });
    return resource;
  };

  return {
    async cook(a) {
      for (const p of a.mesh.primitives) {
        if (!a.materials[p.slot]) {
          o.log.add({ gate: 'asset-material', state: 'refuse', subject: a.id, detail: `slot ${p.slot} has no material` });
          return undefined;
        }
        if (kitMaterialFamily(p.slot) === undefined) {
          o.log.add({ gate: 'asset-material', state: 'refuse', subject: a.id, detail: `slot ${p.slot} has no family and is not in the no-family list (kits/families.ts)` });
          return undefined;
        }
      }
      const m = await mesh(a);
      if (!m) return undefined;
      const tangents = m.attributes.includes('tangent');
      const colors = m.attributes.includes('color0');
      const materials = await Promise.all(
        m.slots.map(async (slot): Promise<MaterialDraft> => {
          const km = a.materials[slot];
          const draft: MaterialDraft = {
            kind: 'standard',
            ...kitMaterialFamily(slot),
            normalSpace: km.normal !== undefined && tangents ? 'tangent' : 'none',
            vertexColor: colors ? km.vertexColor : 'none',
            alpha: km.alpha,
            wrap: km.wrap,
            uvScale: [1, 1],
            uvOffset: [0, 0],
          };
          if (km.alpha === 'mask') draft.alphaCutoff = DEFAULT_MASK_CUTOFF;
          for (const role of ROLES) {
            const img = km[role];
            if (img === undefined || (role === 'normal' && draft.normalSpace !== 'tangent')) continue;
            draft[role] = await texture(img, role, role === 'baseColor' && km.alpha === 'mask' ? 'rgba' : 'rgb');
          }
          return draft;
        }),
      );
      return { id: a.id, mesh: m, materials, lastLod: m.lods.length - 1 };
    },
  };
}
