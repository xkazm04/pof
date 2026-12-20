/**
 * The mill worker (phase 3, plan P19, Task 11 rulings 2 and 7): a figure of rigid segments built by code, and the UV
 * layout of its one costume texture.
 *
 * Thirteen body segments and one attachment (the flour sack), each its own small closed mesh, a ring loft (loft.ts)
 * in the segment's own frame with its origin at the joint it turns about (the sack's at the middle of its base). A left
 * and a right limb are separate meshes of the same shape: their islands differ, so a painter can put an emblem on one
 * sleeve. Rounded superellipse rings give the torso a smock that flares into an apron at the hips, the head a flat cap
 * with a brim, the feet boots with a heel shaft and a toe, the forearms flat hands. About 1.75 m tall in the stand pose
 * (mannequinPoses.ts), 2,112 triangles. Normals are smoothed below 55 degrees and creased above (loft.ts).
 *
 * The costume layout is a sewing pattern on a `COSTUME_SIZE` texture: every segment is cut into front and back panels
 * (head, chest, pelvis, sack), a wrapped sleeve or leg piece with its seam on the inner side (limbs; a forearm's hand
 * is its own piece), a cap, or an outer and inner side (boots); 23 islands, each cut flat by true lengths, with world
 * up toward the texture's top, packed in shelves (in body order or tallest first, whichever is denser) at one texel
 * density (the face 1.5 times finer), the largest that fits with `ISLAND_GAP` pixels between islands and
 * `ISLAND_MARGIN` from the edge.
 */
import type { SourceMesh } from '@pof-std/engine-cook';
import { loft, type FlatIsland, type LoftSpec } from './loft.ts';

export const SEGMENTS = [
  'pelvis', 'chest', 'head', 'upper-arm-l', 'forearm-l', 'upper-arm-r', 'forearm-r', 'thigh-l', 'shin-l', 'boot-l', 'thigh-r', 'shin-r', 'boot-r', 'sack',
] as const;
export type Segment = (typeof SEGMENTS)[number];

export const COSTUME_SIZE = 1024;
export const FIGURE_TRIANGLES_MAX = 2500;
/** Pixels between two islands: 16 as ruled, plus 2 so that rounding to pixel centres never brings two closer. */
export const ISLAND_GAP = 18;
export const ISLAND_MARGIN = 12;
/** The costume's one material slot (a fabric, kits/families.ts). */
export const COSTUME_SLOT = 'costume';

type Ring = LoftSpec['rings'][number];
const pole = (at: number, cx = 0, cz = 0): Ring => ({ at, w: 0, d: 0, cx, cz });
const ring = (at: number, w: number, d: number, cz = 0, round?: number): Ring => (round === undefined ? { at, w, d, cz } : { at, w, d, cz, round });
/** A boot ring: `h` tall from the sole (0.09 below the ankle) up, centred on x. */
const bootRing = (z: number, w: number, h: number): Ring => ({ at: z, w, d: h, cz: -0.09 + h / 2, round: 3 });
const PANELS_12 = (name: string, part: Segment): LoftSpec['bands'][number]['islands'] => [
  { name: `${name}-front`, part, start: 9, count: 6 },
  { name: `${name}-back`, part, start: 3, count: 6 },
];

/** The segments' lofts. Limb seams lie on the inner side: point 8 of 10 on the left (+x) limbs, point 2 on the right. */
function specs(): Record<Segment, LoftSpec> {
  const arm = (side: 'l' | 'r'): [LoftSpec, LoftSpec] => {
    const seam = side === 'l' ? 8 : 2;
    return [
      {
        axis: 'y', sides: 10,
        rings: [pole(0.05), ring(0.035, 0.08, 0.08), ring(0, 0.105, 0.1), ring(-0.07, 0.105, 0.1), ring(-0.18, 0.09, 0.088), ring(-0.27, 0.08, 0.078), ring(-0.3, 0.065, 0.065), pole(-0.315)],
        bands: [{ from: 0, to: 7, islands: [{ name: `sleeve-${side}`, part: `upper-arm-${side}`, start: seam, count: 10 }] }],
      },
      {
        axis: 'y', sides: 10,
        rings: [
          pole(0.04), ring(0.025, 0.075, 0.075), ring(-0.04, 0.082, 0.08), ring(-0.15, 0.07, 0.065), ring(-0.235, 0.062, 0.056), ring(-0.25, 0.068, 0.062),
          ring(-0.258, 0.048, 0.046), ring(-0.3, 0.034, 0.09, 0.005), ring(-0.36, 0.03, 0.088, 0.008), ring(-0.405, 0.026, 0.066, 0.008), pole(-0.43, 0, 0.006),
        ],
        bands: [
          { from: 0, to: 6, islands: [{ name: `cuff-${side}`, part: `forearm-${side}`, start: seam, count: 10 }] },
          { from: 6, to: 10, islands: [{ name: `hand-${side}`, part: `forearm-${side}`, start: seam, count: 10 }] },
        ],
      },
    ];
  };
  const leg = (side: 'l' | 'r'): [LoftSpec, LoftSpec, LoftSpec] => {
    const seam = side === 'l' ? 8 : 2;
    // The left boot's outer side is its +x half (points 0..6 from the top), the right boot's its -x half.
    const [outer, inner] = side === 'l' ? [0, 6] : [6, 0];
    return [
      {
        axis: 'y', sides: 10,
        rings: [pole(0.07), ring(0.05, 0.14, 0.15), ring(-0.06, 0.15, 0.16), ring(-0.25, 0.13, 0.14), ring(-0.4, 0.115, 0.12), ring(-0.44, 0.1, 0.1), pole(-0.455)],
        bands: [{ from: 0, to: 6, islands: [{ name: `thigh-${side}`, part: `thigh-${side}`, start: seam, count: 10 }] }],
      },
      {
        axis: 'y', sides: 10,
        rings: [pole(0.035), ring(0.02, 0.105, 0.11), ring(-0.1, 0.105, 0.115, -0.005), ring(-0.25, 0.085, 0.09), ring(-0.36, 0.075, 0.078), pole(-0.4)],
        bands: [{ from: 0, to: 5, islands: [{ name: `shin-${side}`, part: `shin-${side}`, start: seam, count: 10 }] }],
      },
      {
        axis: 'z', sides: 12,
        rings: [
          { ...pole(-0.075), cz: -0.04 }, bootRing(-0.065, 0.075, 0.13), bootRing(-0.05, 0.09, 0.19), bootRing(0, 0.098, 0.2), bootRing(0.05, 0.1, 0.14),
          bootRing(0.1, 0.104, 0.09), bootRing(0.155, 0.098, 0.072), bootRing(0.195, 0.08, 0.06), { ...pole(0.215), cz: -0.065 },
        ],
        bands: [{
          from: 0, to: 8, layout: 'columns',
          islands: [{ name: `boot-${side}-out`, part: `boot-${side}`, start: outer, count: 6 }, { name: `boot-${side}-in`, part: `boot-${side}`, start: inner, count: 6 }],
        }],
      },
    ];
  };
  const [ual, fal] = arm('l');
  const [uar, far] = arm('r');
  const [tl, sl, bl] = leg('l');
  const [tr, sr, br] = leg('r');
  return {
    pelvis: {
      axis: 'y', sides: 12,
      rings: [pole(0.17), ring(0.15, 0.29, 0.195), ring(0.08, 0.32, 0.215), ring(0, 0.35, 0.235), ring(-0.09, 0.37, 0.25, 0.01), ring(-0.2, 0.4, 0.28, 0.02), ring(-0.235, 0.41, 0.29, 0.022), ring(-0.225, 0.33, 0.21, 0.01), pole(-0.1)],
      bands: [{ from: 0, to: 8, islands: [{ name: 'apron', part: 'pelvis', start: 9, count: 6 }, { name: 'hips-back', part: 'pelvis', start: 3, count: 6 }] }],
    },
    chest: {
      axis: 'y', sides: 12,
      rings: [pole(-0.05), ring(-0.04, 0.29, 0.19), ring(0.05, 0.3, 0.2), ring(0.17, 0.33, 0.225, 0.005), ring(0.27, 0.355, 0.23, 0.005), ring(0.34, 0.37, 0.21), ring(0.395, 0.31, 0.17, -0.01), ring(0.435, 0.15, 0.12, -0.005), ring(0.455, 0.115, 0.105, 0), pole(0.465)],
      bands: [{ from: 0, to: 9, islands: PANELS_12('shirt', 'chest') }],
    },
    head: {
      axis: 'y', sides: 12, rings: [
        pole(-0.045, 0, 0.005), ring(-0.03, 0.09, 0.095, 0.005), ring(0.045, 0.092, 0.1, 0.005), ring(0.07, 0.118, 0.15, 0.03), ring(0.1, 0.145, 0.19, 0.022),
        ring(0.15, 0.152, 0.198, 0.012), ring(0.195, 0.158, 0.205, 0.008),
        ring(0.205, 0.172, 0.218, 0.006), ring(0.212, 0.182, 0.31, 0.055, 3), ring(0.218, 0.172, 0.22, 0.008), ring(0.25, 0.172, 0.215), ring(0.275, 0.13, 0.165, -0.005), pole(0.285),
      ],
      bands: [
        { from: 0, to: 6, islands: [{ name: 'face', part: 'head', start: 9, count: 6, density: 1.5 }, { name: 'head-back', part: 'head', start: 3, count: 6 }] },
        { from: 6, to: 12, islands: [{ name: 'cap', part: 'head', start: 6, count: 12 }] },
      ],
    },
    'upper-arm-l': ual, 'forearm-l': fal, 'upper-arm-r': uar, 'forearm-r': far,
    'thigh-l': tl, 'shin-l': sl, 'boot-l': bl, 'thigh-r': tr, 'shin-r': sr, 'boot-r': br,
    sack: {
      axis: 'y', sides: 12,
      rings: [pole(0), ring(0.005, 0.26, 0.15), ring(0.04, 0.36, 0.22), ring(0.22, 0.4, 0.25), ring(0.42, 0.37, 0.22), ring(0.52, 0.22, 0.14), ring(0.56, 0.075, 0.065), ring(0.585, 0.08, 0.07), ring(0.62, 0.13, 0.09), pole(0.64)],
      bands: [{ from: 0, to: 9, islands: PANELS_12('sack', 'sack') }],
    },
  };
}

export interface MannequinSegment {
  name: Segment;
  positions: Float32Array;
  normals: Float32Array;
  /** 0..1 on the costume texture, v = 0 on the top row. */
  uvs: Float32Array;
  indices: Uint32Array;
  /** Per triangle: the index of its island in `Mannequin.islands`. */
  islands: Uint16Array;
}

export interface MannequinIsland {
  name: string;
  part: Segment;
  /** Pixel rectangle on the texture: x0, y0, x1, y1. */
  rect: [number, number, number, number];
  /** Pixels per metre. */
  density: number;
}

export interface Mannequin {
  segments: MannequinSegment[];
  islands: MannequinIsland[];
  /** The packing's pixels per metre at density 1. */
  scale: number;
}

interface Packed { scale: number; at: [number, number][] }

/** Shelf packing in the given order at `scale`; undefined when it does not fit. */
function pack(sizes: { w: number; h: number }[], scale: number): [number, number][] | undefined {
  const at: [number, number][] = [];
  let x = ISLAND_MARGIN, y = ISLAND_MARGIN, shelf = 0;
  for (const s of sizes) {
    const w = Math.ceil(s.w * scale), h = Math.ceil(s.h * scale);
    if (x + w > COSTUME_SIZE - ISLAND_MARGIN) {
      x = ISLAND_MARGIN;
      y += shelf + ISLAND_GAP;
      shelf = 0;
    }
    if (x + w > COSTUME_SIZE - ISLAND_MARGIN || y + h > COSTUME_SIZE - ISLAND_MARGIN) return undefined;
    at.push([x, y]);
    x += w + ISLAND_GAP;
    shelf = Math.max(shelf, h);
  }
  return at;
}

/**
 * Skyline packing in the given order at `scale`: each island goes where its top edge ends highest (lowest y), then
 * leftmost, above what is already placed; undefined when it does not fit.
 */
function packSkyline(sizes: { w: number; h: number }[], scale: number): [number, number][] | undefined {
  const S = COSTUME_SIZE, M = ISLAND_MARGIN;
  // sky[x]: the first free row at column x (gap included below it).
  const sky = new Int32Array(S).fill(M);
  const at: [number, number][] = [];
  for (const s of sizes) {
    const w = Math.ceil(s.w * scale), h = Math.ceil(s.h * scale);
    let best: [number, number] | undefined;
    for (let x = M; x + w <= S - M; x++) {
      let y = 0;
      for (let c = x; c < x + w; c++) y = Math.max(y, sky[c]);
      if (y + h <= S - M && (best === undefined || y < best[1])) best = [x, y];
    }
    if (best === undefined) return undefined;
    at.push(best);
    for (let c = Math.max(0, best[0] - ISLAND_GAP); c < Math.min(S, best[0] + w + ISLAND_GAP); c++) sky[c] = Math.max(sky[c], best[1] + h + ISLAND_GAP);
  }
  return at;
}

/** The largest scale (to 0.25 px per metre) at which `packer` packs the islands. */
function largestPacking(sizes: { w: number; h: number }[], packer: typeof pack): Packed {
  let lo = 1, hi = 4 * COSTUME_SIZE;
  while (hi - lo > 0.25) {
    const mid = (lo + hi) / 2;
    if (packer(sizes, mid)) lo = mid;
    else hi = mid;
  }
  return { scale: lo, at: packer(sizes, lo)! };
}

let cached: Mannequin | undefined;

export function mannequin(): Mannequin {
  if (cached) return cached;
  const all = specs();
  const lofts = SEGMENTS.map((name) => ({ name, mesh: loft(all[name]) }));
  // Every island of every segment, in segment order; the packing order is the same (body order).
  const flats: { seg: number; local: number; f: FlatIsland }[] = [];
  lofts.forEach((l, seg) => l.mesh.islands.forEach((f, local) => flats.push({ seg, local, f })));
  const sizes = flats.map(({ f }) => ({ w: f.width * f.density, h: f.height * f.density }));
  // Shelves in body order, or tallest first, or a skyline tallest first or largest first: whichever is densest.
  const body = sizes.map((_, k) => k);
  const tallest = [...body].sort((a, b) => sizes[b].h - sizes[a].h || a - b);
  const largest = [...body].sort((a, b) => sizes[b].w * sizes[b].h - sizes[a].w * sizes[a].h || a - b);
  let packed: Packed = { scale: 0, at: [] };
  for (const [order, packer] of [[body, pack], [tallest, pack], [tallest, packSkyline], [largest, packSkyline]] as const) {
    const p = largestPacking(order.map((k) => sizes[k]), packer);
    if (p.scale <= packed.scale) continue;
    const at: [number, number][] = [];
    order.forEach((k, i) => { at[k] = p.at[i]; });
    packed = { scale: p.scale, at };
  }
  const islands: MannequinIsland[] = flats.map(({ f }, k) => {
    const [x, y] = packed.at[k];
    const d = packed.scale * f.density;
    return { name: f.name, part: f.part as Segment, rect: [x, y, x + Math.ceil(f.width * d), y + Math.ceil(f.height * d)], density: d };
  });
  const segments = lofts.map((l, seg): MannequinSegment => {
    const base = flats.findIndex((q) => q.seg === seg);
    const m = l.mesh;
    const uvs = new Float32Array((m.positions.length / 3) * 2);
    for (let v = 0; v < uvs.length / 2; v++) {
      const isl = islands[base + m.vertexIsland[v]];
      uvs[v * 2] = (isl.rect[0] + m.flat[v * 2] * isl.density) / COSTUME_SIZE;
      uvs[v * 2 + 1] = (isl.rect[1] + m.flat[v * 2 + 1] * isl.density) / COSTUME_SIZE;
    }
    const tri = new Uint16Array(m.triangleIsland.length);
    for (let t = 0; t < tri.length; t++) tri[t] = base + m.triangleIsland[t];
    return { name: l.name, positions: m.positions, normals: m.normals, uvs, indices: m.indices, islands: tri };
  });
  cached = { segments, islands, scale: packed.scale };
  return cached;
}

/** One segment as the cook's source mesh: one primitive in the costume slot. */
export function mannequinSourceMesh(name: Segment): SourceMesh {
  const s = mannequin().segments.find((q) => q.name === name)!;
  return { name: `mannequin-${name}`, primitives: [{ slot: COSTUME_SLOT, positions: s.positions, normals: s.normals, uvs: s.uvs, indices: s.indices }] };
}
