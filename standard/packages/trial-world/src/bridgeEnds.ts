/**
 * The bridge ends of world revision 2 (Task 12, R48): the kit's abutment (`bridgeRole: 'abutment'`, crpg-fallout's
 * `RoadSpanApproach`, a ramp of road deck rising toward the river) floated over the bank with a modern road's
 * markings on it. No kit offers stone or timber bridge pieces (the browser-strategy wharf pieces are quay fittings
 * that attach to one building; browser-arpg's masonry has no adapter), so the abutment is kept and changed at cook
 * time, in a recipe with water only (`bridgeEndsKit`; revision 1 places the kit asset as it is):
 *
 * - The markings: the atlas `infrastructure.webp` is two columns by four rows of swatches, and only the marking strips
 *   (the dashes and the edge line, 68 triangles) take their UVs in the white-paint and orange-paint swatches
 *   (`MARKING_TILES`). Their base colour, normal and ORM texels are replaced by the deck swatch's texels at the same
 *   place in the tile (`DECK_TILE`), so the strips read as the deck's concrete. The edit is named in the asset's
 *   provenance (`edits`), the kit asset and its shared images are left untouched.
 * - The foundation: a solid footing under the whole deck, from just below its underside (found by rays up from below on
 *   a 0.5 m grid) down to `FOUNDATION_DEPTH` below the asset's ground, in the weathered concrete swatch, so the ramp
 *   stands on the bank with its river end carried down into the ground instead of overhanging it.
 */
import type { RawImage, SourceMesh } from '@pof-std/engine-cook';
import type { KitAsset, KitMaterial } from './kits/kitTypes.ts';
import type { Recipe } from './recipe.ts';

/** Atlas tiles as [column, row] of a 2 x 4 grid, v down. */
export const DECK_TILE: readonly [number, number] = [0, 0];
export const MARKING_TILES: readonly (readonly [number, number])[] = [[0, 1], [1, 1]];
/** The footing's swatch: the cracked, weathered concrete. */
export const FOOTING_TILE: readonly [number, number] = [1, 0];
const COLS = 2;
const ROWS = 4;
/** How deep the footing reaches below the asset's ground (metres): past the lowest bank under either end. */
export const FOUNDATION_DEPTH = 4;
/** The footing's top stands this far under the deck's underside. */
export const FOOTING_GAP = 0.02;
/** The grid the underside is found on, and the metres one swatch covers on the footing. */
const STEP = 0.5;
const SWATCH_METRES = 1.5;

/** A copy of `img` with the texels of each marking tile replaced by the deck tile's at the same place. */
export function withoutMarkings(img: RawImage): RawImage {
  const rgba = new Uint8Array(img.rgba);
  const tw = img.width / COLS, th = img.height / ROWS;
  for (const [c, r] of MARKING_TILES) {
    const y0 = Math.round(r * th), y1 = Math.round((r + 1) * th), x0 = Math.round(c * tw), x1 = Math.round((c + 1) * tw);
    for (let y = y0; y < y1; y++) {
      const sy = Math.min(img.height - 1, Math.round(y - r * th + DECK_TILE[1] * th));
      for (let x = x0; x < x1; x++) {
        const sx = Math.min(img.width - 1, Math.round(x - c * tw + DECK_TILE[0] * tw));
        rgba.copyWithin((y * img.width + x) * 4, (sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4);
      }
    }
  }
  return { width: img.width, height: img.height, rgba };
}

/** The nearest hit of a ray straight up from (x, y, z), or Infinity. */
function upHit(mesh: SourceMesh, x: number, y: number, z: number): number {
  let best = Infinity;
  for (const p of mesh.primitives) {
    const v = p.positions;
    for (let i = 0; i < p.indices.length; i += 3) {
      const a = p.indices[i] * 3, b = p.indices[i + 1] * 3, c = p.indices[i + 2] * 3;
      // Barycentric in xz, then the height there.
      const d = (v[b + 2] - v[c + 2]) * (v[a] - v[c]) + (v[c] - v[b]) * (v[a + 2] - v[c + 2]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((v[b + 2] - v[c + 2]) * (x - v[c]) + (v[c] - v[b]) * (z - v[c + 2])) / d;
      const l2 = ((v[c + 2] - v[a + 2]) * (x - v[c]) + (v[a] - v[c]) * (z - v[c + 2])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const h = l1 * v[a + 1] + l2 * v[b + 1] + l3 * v[c + 1];
      if (h > y && h < best) best = h;
    }
  }
  return best;
}

/** The deck's underside on the STEP grid: per x column, the lowest underside over the deck's width, and that width. */
export function undersideProfile(asset: KitAsset): { xs: number[]; under: number[]; z0: number; z1: number } {
  const f = asset.footprint;
  const xs: number[] = [], under: number[] = [];
  let z0 = Infinity, z1 = -Infinity;
  for (let x = f.min[0] + STEP / 2; x < f.max[0]; x += STEP) {
    let low = Infinity;
    for (let z = f.min[1] + STEP / 2; z < f.max[1]; z += STEP) {
      const h = upHit(asset.mesh, x, -1, z);
      // Only the deck's body counts: a hit above 3 m is a lamp or a rail.
      if (h > 3) continue;
      low = Math.min(low, h);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    if (low === Infinity) continue;
    xs.push(x);
    under.push(low);
  }
  return { xs, under, z0, z1 };
}

/** The abutment with its markings painted out and a footing under its deck (see the header). */
export function groundedAbutment(asset: KitAsset): KitAsset {
  const slot = Object.keys(asset.materials)[0];
  const m = asset.materials[slot];
  const material: KitMaterial = {
    ...m,
    ...(m.baseColor === undefined ? {} : { baseColor: withoutMarkings(m.baseColor) }),
    ...(m.normal === undefined ? {} : { normal: withoutMarkings(m.normal) }),
    ...(m.orm === undefined ? {} : { orm: withoutMarkings(m.orm) }),
  };
  const { xs, under, z0, z1 } = undersideProfile(asset);
  const p0 = asset.mesh.primitives.find((p) => p.slot === slot)!;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  // The footing's vertex colour: the mean of the abutment's own (its tint and baked occlusion), so it sits in the same light.
  const tint = [1, 1, 1, 1];
  if (p0.colors !== undefined) {
    const n = p0.colors.length / 4;
    for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += p0.colors[i * 4 + c];
      tint[c] = s / n;
    }
  }
  const [tc, tr] = FOOTING_TILE;
  const tile = (s: number, t: number): [number, number] => {
    const fu = ((s / SWATCH_METRES) % 1 + 1) % 1, fv = ((t / SWATCH_METRES) % 1 + 1) % 1;
    return [(tc + 0.02 + 0.96 * fu) / COLS, (tr + 0.02 + 0.96 * fv) / ROWS];
  };
  /** A quad a b c d (in order around it), facing `n`, each corner's uv from its (s, t) on the face. */
  const quad = (q: [number, number, number][], n: [number, number, number], st: [number, number][]): void => {
    const first = pos.length / 3;
    q.forEach((p, k) => {
      pos.push(...p);
      nrm.push(...n);
      uv.push(...tile(st[k][0], st[k][1]));
      col.push(...tint);
    });
    // Wound so the front faces along n.
    const e1 = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], e2 = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    else idx.push(first, first + 2, first + 1, first, first + 3, first + 2);
  };
  const bottom = -FOUNDATION_DEPTH;
  const za = z0 - STEP / 2 + 0.05, zb = z1 + STEP / 2 - 0.05;
  const top = under.map((u) => u - FOOTING_GAP);
  for (let i = 0; i < xs.length; i++) {
    const xa = xs[i] - STEP / 2, xb = xs[i] + STEP / 2;
    const y = top[i];
    // Two side walls per column slice, cut in swatch rows so the clamp-wrapped atlas never stretches past a swatch.
    for (let yb = bottom; yb < y; yb = Math.min(y, yb + SWATCH_METRES)) {
      const yt = Math.min(y, yb + SWATCH_METRES);
      quad([[xa, yb, zb], [xb, yb, zb], [xb, yt, zb], [xa, yt, zb]], [0, 0, 1], [[xa, -yb], [xb, -yb], [xb, -yt], [xa, -yt]]);
      quad([[xa, yb, za], [xb, yb, za], [xb, yt, za], [xa, yt, za]], [0, 0, -1], [[xa, -yb], [xb, -yb], [xb, -yt], [xa, -yt]]);
    }
    // The step between neighbouring slices, and the two end walls.
    const prev = i === 0 ? bottom : top[i - 1];
    const lo = Math.min(prev, y), hi = Math.max(prev, y);
    if (hi > lo) quad([[xa, lo, za], [xa, lo, zb], [xa, hi, zb], [xa, hi, za]], [prev < y ? -1 : 1, 0, 0], [[za, -lo], [zb, -lo], [zb, -hi], [za, -hi]]);
    if (i === xs.length - 1) quad([[xb, bottom, za], [xb, bottom, zb], [xb, y, zb], [xb, y, za]], [1, 0, 0], [[za, -bottom], [zb, -bottom], [zb, -y], [za, -y]]);
    // The top under the deck (never seen, but it closes the footing).
    quad([[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], [0, 1, 0], [[xa, za], [xb, za], [xb, zb], [xa, zb]]);
  }
  const prims = asset.mesh.primitives.map((p) => {
    if (p !== p0) return p;
    const n = p.positions.length / 3;
    const cat = (a: Float32Array | undefined, b: number[], fill: number[]): Float32Array => {
      const out = new Float32Array((a?.length ?? n * fill.length) + b.length);
      if (a !== undefined) out.set(a);
      else for (let i = 0; i < n; i++) out.set(fill, i * fill.length);
      out.set(b, out.length - b.length);
      return out;
    };
    const indices = new Uint32Array(p.indices.length + idx.length);
    indices.set(p.indices);
    indices.set(idx.map((k) => k + n), p.indices.length);
    return {
      ...p,
      positions: cat(p.positions, pos, [0, 0, 0]),
      ...(p.normals === undefined ? {} : { normals: cat(p.normals, nrm, [0, 1, 0]) }),
      ...(p.uvs === undefined ? {} : { uvs: cat(p.uvs, uv, [0, 0]) }),
      ...(p.colors === undefined ? {} : { colors: cat(p.colors, col, [1, 1, 1, 1]) }),
      indices,
    };
  });
  return {
    ...asset,
    mesh: { name: asset.mesh.name, primitives: prims },
    materials: { ...asset.materials, [slot]: material },
    provenance: {
      ...asset.provenance,
      edits: [
        `markings painted out: atlas tiles ${MARKING_TILES.map((t) => t.join(',')).join(' and ')} of base colour, normal and ORM replaced by tile ${DECK_TILE.join(',')}`,
        `footing added under the deck down to ${FOUNDATION_DEPTH} m below the ground, in tile ${FOOTING_TILE.join(',')}`,
      ],
    },
  };
}

/** The kit a recipe's world places: with water, the abutments grounded (see the header); without, the kit as it is. */
export function bridgeEndsKit(recipe: Pick<Recipe, 'water'>, kit: KitAsset[]): KitAsset[] {
  if (recipe.water === undefined) return kit;
  return kit.map((a) => (a.kind === 'bridge' && a.bridgeRole === 'abutment' ? groundedAbutment(a) : a));
}
