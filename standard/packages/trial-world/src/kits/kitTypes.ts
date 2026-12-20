/**
 * The renderer-neutral form of a showcase kit's pieces, and the helpers the three kit adapters share.
 *
 * A `KitAsset` is one placeable piece: a mesh in its own frame (metres, Y up, origin at the centre of
 * its x/z bounds and at its lowest y, so a placement's translation is a point on the ground) and one
 * `KitMaterial` per slot name its primitives use. A material is a set of plain images in this
 * project's conventions plus four flags; whatever the game computed in a shader is baked into them.
 *
 * Image conventions (row 0 is the top row of every image):
 * - `baseColor`: sRGB RGBA; alpha is meaningful only when `alpha: 'mask'`, otherwise 255.
 * - `normal`: tangent space, `rgb = n * 0.5 + 0.5`, +X towards column +1, +Y (green) towards row 0.
 * - `orm`: linear; r = occlusion (255 where the game has none), g = roughness, b = metallic, a = 255.
 * - `emissive`: sRGB, a = 255; the format holds no intensity, so values above 1 are clipped.
 *
 * Flags: `vertexColor` says how the mesh's COLOR_0 enters (`tint`: base colour times vertex colour;
 * `ao`: occlusion; `none`: unused). `wrap` is `repeat` only when the mesh's UVs leave 0..1 and the
 * game sets repeat wrapping. `flipV` is true when the mesh's UVs have v = 0 at the bottom of the
 * image (the cook converts them to v = 0 at the top row).
 *
 * Materials and images may be shared between assets: treat them as read-only.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readGlb, type GateLog, type RawImage, type SourceMesh, type SourcePrimitive } from '@pof-std/engine-cook';
import sharp from 'sharp';

/** `figure`: a segment of the generated mill worker (figures.ts), never a kit's. */
export type KitKind = 'building' | 'rock' | 'bridge' | 'furniture' | 'figure';

export interface KitMaterial {
  baseColor?: RawImage;
  normal?: RawImage;
  orm?: RawImage;
  emissive?: RawImage;
  vertexColor: 'none' | 'tint' | 'ao';
  alpha: 'opaque' | 'mask';
  wrap: 'repeat' | 'clamp';
  flipV: boolean;
  /** The image files (relative to the kits root) the images were made from; absent for generated images. */
  sources?: string[];
}

export interface KitAsset {
  id: string;
  kind: KitKind;
  /** Bridge assets only: an end piece set on a bank, or a piece that spans between supports. */
  bridgeRole?: 'abutment' | 'span';
  mesh: SourceMesh;
  materials: Record<string /* slot */, KitMaterial>;
  /** The x/z bounding rectangle in the asset's frame: min = [x, z], max = [x, z]. */
  footprint: { min: [number, number]; max: [number, number] };
  /**
   * `file` is relative to the game's folder under the kits root; `licence` is from its ASSETS.md; `images` are
   * the image files (relative to the game's folder, sorted) the materials were made from.
   */
  provenance: { kit: string; file: string; node: string; licence: string; images: string[]; edits?: string[] };
}

/** Reads one kit GLB (`kit/file` under the kits root); a missing file is a `kit-file-missing` warn. */
export async function readKitGlb(kitsRoot: string, kit: string, file: string, log: GateLog): Promise<SourceMesh[] | undefined> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(join(kitsRoot, kit, file)));
  } catch (e) {
    log.add({ gate: 'kit-file-missing', state: 'warn', subject: `${kit}/${file}`, detail: (e as Error).message });
    return undefined;
  }
  return readGlb(bytes, log, `${kit}/${file}`);
}

/** The meshes of a file grouped by their top-level node (the first segment of the node path), in file order. */
export function byTopNode(meshes: SourceMesh[]): Map<string, SourceMesh[]> {
  const out = new Map<string, SourceMesh[]>();
  for (const m of meshes) {
    const top = m.name.split('/')[0];
    const list = out.get(top) ?? [];
    list.push(m);
    out.set(top, list);
  }
  return out;
}

/** A copy of `p` with `slot` renamed and its colours replaced when given. */
export function withSlot(p: SourcePrimitive, slot: string, colors?: Float32Array): SourcePrimitive {
  const q: SourcePrimitive = { ...p, slot };
  if (colors !== undefined) q.colors = colors;
  return q;
}

/**
 * Merges `parts` (scene-space meshes) into one mesh in the asset frame: translated so that the
 * centre of the x/z bounds is at the origin and the lowest point at y = 0. Primitives keep their slots.
 */
export function makeAsset(o: {
  id: string;
  kind: KitKind;
  bridgeRole?: 'abutment' | 'span';
  parts: SourceMesh[];
  materials: Record<string, KitMaterial>;
  /** `images` is filled from the materials' `sources`. */
  provenance: Omit<KitAsset['provenance'], 'images'>;
}): KitAsset {
  const prims = o.parts.flatMap((m) => m.primitives);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) {
    for (let i = 0; i < p.positions.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], p.positions[i + c]);
        hi[c] = Math.max(hi[c], p.positions[i + c]);
      }
    }
  }
  const shift = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  const primitives = prims.map((p) => {
    const positions = new Float32Array(p.positions.length);
    for (let i = 0; i < positions.length; i++) positions[i] = p.positions[i] - shift[i % 3];
    return { ...p, positions };
  });
  const half = [(hi[0] - lo[0]) / 2, (hi[2] - lo[2]) / 2];
  const asset: KitAsset = {
    id: o.id,
    kind: o.kind,
    mesh: { name: o.id, primitives },
    materials: o.materials,
    footprint: { min: [-half[0], -half[1]], max: [half[0], half[1]] },
    provenance: { ...o.provenance, images: imagesOf(o.provenance.kit, o.materials) },
  };
  if (o.bridgeRole !== undefined) asset.bridgeRole = o.bridgeRole;
  return asset;
}

/** The image files of the materials, relative to the kit's folder, sorted, each once. */
export function imagesOf(kit: string, materials: Record<string, KitMaterial>): string[] {
  const files = new Set<string>();
  for (const m of Object.values(materials)) {
    for (const f of m.sources ?? []) files.add(f.startsWith(`${kit}/`) ? f.slice(kit.length + 1) : f);
  }
  return [...files].sort();
}

/** Width (x), height (y) and depth (z) of an asset's mesh in metres. */
export function assetSize(a: KitAsset): [number, number, number] {
  let maxY = 0;
  for (const p of a.mesh.primitives) for (let i = 1; i < p.positions.length; i += 3) maxY = Math.max(maxY, p.positions[i]);
  return [a.footprint.max[0] - a.footprint.min[0], maxY, a.footprint.max[1] - a.footprint.min[1]];
}

export function triangleCount(m: SourceMesh): number {
  return m.primitives.reduce((n, p) => n + p.indices.length / 3, 0);
}

/** True when any UV of the primitives lies outside 0..1. */
export function uvsLeaveUnit(prims: SourcePrimitive[]): boolean {
  return prims.some((p) => p.uvs !== undefined && p.uvs.some((v) => v < 0 || v > 1));
}

/** Throws, naming what was found, when fewer than `n` assets of `kind` were bound. */
export function requireAtLeast(loader: string, kitsRoot: string, assets: KitAsset[], kind: KitKind, n: number, extra = ''): void {
  const found = assets.filter((a) => a.kind === kind);
  if (found.length >= n) return;
  const names = found.map((a) => a.id).join(', ');
  throw new Error(`${loader}: found ${found.length} ${kind} assets under ${kitsRoot}${names ? ` (${names})` : ''}, at least ${n}${extra} are needed`);
}

/** Decodes an image (relative to the kits root) to RGBA, alpha 255 when the file has none; cached per loader call. */
export function imageLoader(kitsRoot: string): (file: string) => Promise<RawImage> {
  const cache = new Map<string, Promise<RawImage>>();
  return (file) => {
    let hit = cache.get(file);
    if (!hit) {
      hit = (async () => {
        const { data, info } = await sharp(await readFile(join(kitsRoot, file))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        if (info.channels !== 4) throw new Error(`${file}: decoded to ${info.channels} channels, expected 4`);
        return { width: info.width, height: info.height, rgba: new Uint8Array(data.buffer, data.byteOffset, data.length) };
      })();
      cache.set(file, hit);
    }
    return hit;
  };
}

/** sRGB byte to linear 0..1. */
export const SRGB_TO_LINEAR: Float64Array = (() => {
  const t = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return t;
})();

const ENCODE_STEPS = 4096;
const LINEAR_TO_SRGB: Uint8Array = (() => {
  const t = new Uint8Array(ENCODE_STEPS + 1);
  for (let i = 0; i <= ENCODE_STEPS; i++) {
    const c = i / ENCODE_STEPS;
    t[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
  }
  return t;
})();

/** Linear value to an sRGB byte, clipped to 0..1 first. */
export function toSrgb(v: number): number {
  return LINEAR_TO_SRGB[Math.round(Math.min(1, Math.max(0, v)) * ENCODE_STEPS)];
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** A same-sized image whose texel at (x, y) `fill` writes into `out` at byte `o` (alpha preset to 255). */
export function mapTexels(src: RawImage, fill: (src: Uint8Array, o: number, out: Uint8Array, x: number, y: number) => void): RawImage {
  const { width: W, height: H } = src;
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      out[o + 3] = 255;
      fill(src.rgba, o, out, x, y);
    }
  }
  return { width: W, height: H, rgba: out };
}

/** A 4 x 4 image of one colour. */
export function flatImage(r: number, g: number, b: number, a = 255): RawImage {
  const rgba = new Uint8Array(64);
  for (let i = 0; i < 16; i++) rgba.set([r, g, b, a], i * 4);
  return { width: 4, height: 4, rgba };
}

/**
 * A tangent-space normal map with its x and y scaled by `strength` and renormalized, as three.js does
 * with `normalScale` (`mapN.xy *= normalScale`). `zOne` rebuilds the unscaled z as 1 (for a slope
 * map whose blue is ignored). Green is copied in its own sense; the adapters state each source's.
 */
export function scaledNormal(src: RawImage, strength: number, zOne = false): RawImage {
  return mapTexels(src, (s, o, out) => {
    const x = (s[o] / 255) * 2 - 1;
    const y = (s[o + 1] / 255) * 2 - 1;
    const z = zOne ? 1 : (s[o + 2] / 255) * 2 - 1;
    const nx = x * strength;
    const ny = y * strength;
    const len = Math.hypot(nx, ny, z) || 1;
    out[o] = Math.round((nx / len) * 127.5 + 127.5);
    out[o + 1] = Math.round((ny / len) * 127.5 + 127.5);
    out[o + 2] = Math.round((z / len) * 127.5 + 127.5);
  });
}

/** A primitive's vertex colours with rgb scaled by `k` and clipped to 1 (alpha kept). */
export function scaledColors(p: SourcePrimitive, k: number): Float32Array | undefined {
  if (p.colors === undefined) return undefined;
  const out = new Float32Array(p.colors.length);
  for (let i = 0; i < out.length; i++) out[i] = i % 4 === 3 ? p.colors[i] : Math.min(1, p.colors[i] * k);
  return out;
}
