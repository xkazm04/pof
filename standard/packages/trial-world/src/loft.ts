/**
 * The ring loft the mannequin's segments are built from (Task 11 ruling 2): a closed mesh through a sequence of
 * rounded-rectangle rings (superellipses) along one axis, closed at both ends by a pole (a ring of zero size), and
 * unwrapped into islands that read like a sewing pattern.
 *
 * - Ring point k of `sides` sits at angle 360 k / sides, measured from the ring's +z (axis y) or +y (axis z) toward
 *   its +x. Triangles are wound outward (the mesh's signed volume is positive).
 * - A band is a run of rings unwrapped into one or more islands, each a run of `count` ring steps from point `start`
 *   (`start + count` wraps). An island is cut flat by true lengths: across, each row is its ring's arc length, centred
 *   (`rows`), or the rows stand side by side as columns with the lowest point of every column on one line
 *   (`columns`, for a boot seen from its side); along, the mean distance between neighbouring rows. World up is
 *   toward the island's top (row 0) and no island is mirrored: seen from outside, its left is the island's left.
 * - Normals are smoothed across faces that meet at less than `SMOOTH_DEGREES` and creased where they meet more
 *   steeply (the cap's brim, a cuff's step); seams split vertices but not normals (smoothing goes by position).
 */

export interface LoftRing {
  /** Position along the axis (metres). */
  at: number;
  /** Width along x and depth (along z for axis y, along y for axis z); both 0 make the ring a pole. */
  w: number;
  d: number;
  /** Centre offset across the axis: x and z for axis y, x and y for axis z. */
  cx?: number;
  cz?: number;
  /** The superellipse's exponent (2 an ellipse, larger boxier); default 2.4. */
  round?: number;
}

export interface LoftIsland {
  name: string;
  part: string;
  start: number;
  count: number;
  /** Texel density relative to the rest of the figure (the face is painted finer); default 1. */
  density?: number;
}

export interface LoftBand {
  /** Ring indices, inclusive: neighbouring bands share their boundary ring (a seam). */
  from: number;
  to: number;
  islands: LoftIsland[];
  layout?: 'rows' | 'columns';
}

export interface LoftSpec {
  axis: 'y' | 'z';
  sides: number;
  rings: LoftRing[];
  bands: LoftBand[];
}

/** One island cut flat: metres, x right, y down; its bounds run from 0, 0 to width, height. */
export interface FlatIsland {
  name: string;
  part: string;
  density: number;
  width: number;
  height: number;
}

export interface LoftMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Per triangle, the index into `islands`. */
  triangleIsland: Uint16Array;
  /** Per vertex: its island and its place in the island cut flat (metres). */
  vertexIsland: Uint16Array;
  flat: Float64Array;
  islands: FlatIsland[];
}

export const SMOOTH_DEGREES = 55;
const DEFAULT_ROUND = 2.4;

const isPole = (r: LoftRing): boolean => r.w === 0 && r.d === 0;

function ringPoint(spec: LoftSpec, r: LoftRing, k: number): [number, number, number] {
  // Modulo the sides, so the point where a wrapped island closes is bit-identical to where it starts.
  const a = (2 * Math.PI * (k % spec.sides)) / spec.sides;
  const e = 2 / (r.round ?? DEFAULT_ROUND);
  const s = Math.sin(a), c = Math.cos(a);
  const u = Math.sign(s) * Math.abs(s) ** e * (r.w / 2) + (r.cx ?? 0);
  const v = Math.sign(c) * Math.abs(c) ** e * (r.d / 2) + (r.cz ?? 0);
  return spec.axis === 'y' ? [u, r.at, v] : [u, v, r.at];
}

const dist = (p: number[], q: number[]): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
/** World up of a point. */
const upOf = (p: number[]): number => p[1];

export function loft(spec: LoftSpec): LoftMesh {
  // A closed mesh: the bands run from the first ring to the last, each starting where the one before ended, between two poles.
  const last = spec.rings.length - 1;
  if (!isPole(spec.rings[0]) || !isPole(spec.rings[last])) throw new Error('loft: the first and the last ring must be poles');
  spec.bands.forEach((b, i) => {
    if (b.from !== (i === 0 ? 0 : spec.bands[i - 1].to) || b.to <= b.from) throw new Error(`loft: band ${i} runs ${b.from}..${b.to}, not on from the band before`);
    if (b.islands.reduce((n, isl) => n + isl.count, 0) !== spec.sides) throw new Error(`loft: band ${i}'s islands do not go once around the ${spec.sides} sides`);
  });
  if (spec.bands[spec.bands.length - 1].to !== last) throw new Error(`loft: the bands end at ring ${spec.bands[spec.bands.length - 1].to}, not at the last ring ${last}`);
  const positions: number[] = [];
  const tris: number[] = [];
  const triIsland: number[] = [];
  const vIsland: number[] = [];
  const flat: number[] = [];
  const islands: FlatIsland[] = [];

  for (const band of spec.bands) {
    for (const isl of band.islands) {
      const k = islands.length;
      // rows[r]: the island's vertex ids on ring band.from + r (one id for a pole); pts[r] their positions.
      const rows: number[][] = [];
      const pts: number[][][] = [];
      for (let ri = band.from; ri <= band.to; ri++) {
        const ring = spec.rings[ri];
        const row: number[] = [];
        const rp: number[][] = [];
        const n = isPole(ring) ? 1 : isl.count + 1;
        for (let j = 0; j < n; j++) {
          const p = ringPoint(spec, ring, isPole(ring) ? 0 : isl.start + j);
          row.push(positions.length / 3);
          positions.push(...p);
          vIsland.push(k);
          flat.push(0, 0);
          rp.push(p);
        }
        rows.push(row);
        pts.push(rp);
      }
      for (let r = 0; r + 1 < rows.length; r++) {
        const [a, b] = [rows[r], rows[r + 1]];
        for (let j = 0; j < isl.count; j++) {
          if (a.length === 1) { tris.push(a[0], b[j + 1], b[j]); triIsland.push(k); }
          else if (b.length === 1) { tris.push(a[j], a[j + 1], b[0]); triIsland.push(k); }
          else { tris.push(a[j], a[j + 1], b[j + 1], a[j], b[j + 1], b[j]); triIsland.push(k, k); }
        }
      }
      // Cut flat: across by arc length, along by the mean distance between neighbouring rows.
      const across = pts.map((rp) => {
        const cum = [0];
        for (let j = 1; j < rp.length; j++) cum.push(cum[j - 1] + dist(rp[j - 1], rp[j]));
        return cum;
      });
      const along = [0];
      for (let r = 1; r < pts.length; r++) {
        const [p, q] = [pts[r - 1], pts[r]];
        const n = Math.max(p.length, q.length);
        let s = 0;
        for (let j = 0; j < n; j++) s += dist(p[Math.min(j, p.length - 1)], q[Math.min(j, q.length - 1)]);
        along.push(along[r - 1] + s / n);
      }
      const layout = band.layout ?? 'rows';
      const maxAcross = Math.max(...across.map((c) => c[c.length - 1]));
      const total = along[along.length - 1];
      // Rows: the band's highest end goes to the island's top.
      const firstLow = upOf(pts[0][0]) <= upOf(pts[pts.length - 1][0]);
      rows.forEach((row, r) => {
        const L = across[r][across[r].length - 1];
        const rp = pts[r];
        const topFirst = upOf(rp[0]) >= upOf(rp[rp.length - 1]);
        row.forEach((id, j) => {
          const c = across[r][j];
          flat[id * 2] = layout === 'rows' ? c - L / 2 + maxAcross / 2 : along[r];
          // Columns: the lowest point of every column on the island's bottom edge, the column's top toward row 0.
          flat[id * 2 + 1] = layout === 'rows' ? (firstLow ? total - along[r] : along[r]) : topFirst ? maxAcross - L + c : maxAcross - c;
        });
      });
      islands.push({ name: isl.name, part: isl.part, density: isl.density ?? 1, width: layout === 'rows' ? maxAcross : total, height: layout === 'rows' ? total : maxAcross });
    }
  }

  // Wind outward: a negative signed volume flips every triangle.
  const P = positions;
  let volume = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    volume += P[i] * (P[j + 1] * P[k + 2] - P[j + 2] * P[k + 1]) - P[i + 1] * (P[j] * P[k + 2] - P[j + 2] * P[k]) + P[i + 2] * (P[j] * P[k + 1] - P[j + 1] * P[k]);
  }
  if (volume < 0) for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]];

  // No mirrored island: seen from outside, with y down, a triangle's flat signed area is negative.
  islands.forEach((isl, k) => {
    let s = 0;
    for (let t = 0; t < tris.length; t += 3) {
      if (triIsland[t / 3] !== k) continue;
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
      s += (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[c * 2] - flat[a * 2]) * (flat[b * 2 + 1] - flat[a * 2 + 1]);
    }
    if (s > 0) for (let v = 0; v < vIsland.length; v++) if (vIsland[v] === k) flat[v * 2] = isl.width - flat[v * 2];
  });

  const sm = smoothNormals(new Float32Array(positions), tris);
  const vertexIsland = new Uint16Array(sm.source.length);
  const flatOut = new Float64Array(sm.source.length * 2);
  sm.source.forEach((v, i) => {
    vertexIsland[i] = vIsland[v];
    flatOut[i * 2] = flat[v * 2];
    flatOut[i * 2 + 1] = flat[v * 2 + 1];
  });
  return { positions: sm.positions, normals: sm.normals, indices: sm.indices, triangleIsland: new Uint16Array(triIsland), vertexIsland, flat: flatOut, islands };
}

/**
 * Per-corner normals: the area-weighted normals of the faces at the same position that meet this face at less than
 * `SMOOTH_DEGREES`; a vertex whose corners disagree is split. `source` names each output vertex's input vertex.
 */
function smoothNormals(positions: Float32Array, tris: number[]): { positions: Float32Array; normals: Float32Array; indices: Uint32Array; source: number[] } {
  const n = positions.length / 3;
  const key = (v: number): string => `${Math.round(positions[v * 3] * 1e6)},${Math.round(positions[v * 3 + 1] * 1e6)},${Math.round(positions[v * 3 + 2] * 1e6)}`;
  const faceN: number[][] = [];
  const at = new Map<string, number[]>();
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const e1 = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
    const e2 = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
    faceN.push([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    for (let e = 0; e < 3; e++) {
      const k = key(tris[t + e]);
      const list = at.get(k) ?? [];
      if (!list.includes(t / 3)) list.push(t / 3);
      at.set(k, list);
    }
  }
  const unit = (v: number[]): number[] => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
  };
  const cosMax = Math.cos((SMOOTH_DEGREES * Math.PI) / 180);
  const outPos: number[] = Array.from(positions);
  const outNrm: number[] = new Array(n * 3).fill(NaN);
  const source: number[] = Array.from({ length: n }, (_, i) => i);
  const copies = new Map<string, number>();
  const indices: number[] = [];
  const same = (id: number, nn: number[]): boolean => Math.abs(outNrm[id * 3] - nn[0]) <= 1e-6 && Math.abs(outNrm[id * 3 + 1] - nn[1]) <= 1e-6 && Math.abs(outNrm[id * 3 + 2] - nn[2]) <= 1e-6;
  for (let t = 0; t < tris.length; t += 3) {
    const fu = unit(faceN[t / 3]);
    for (let e = 0; e < 3; e++) {
      const v = tris[t + e];
      const sum = [0, 0, 0];
      for (const f of at.get(key(v))!) {
        const g = faceN[f];
        const gu = unit(g);
        if (fu[0] * gu[0] + fu[1] * gu[1] + fu[2] * gu[2] < cosMax) continue;
        sum[0] += g[0]; sum[1] += g[1]; sum[2] += g[2];
      }
      const nn = unit(sum);
      let id = v;
      if (Number.isNaN(outNrm[v * 3])) {
        outNrm[v * 3] = nn[0]; outNrm[v * 3 + 1] = nn[1]; outNrm[v * 3 + 2] = nn[2];
      } else if (!same(v, nn)) {
        const ck = `${v}:${nn.map((x) => Math.round(x * 1e6)).join(',')}`;
        const known = copies.get(ck);
        if (known !== undefined) id = known;
        else {
          id = outPos.length / 3;
          outPos.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
          outNrm.push(...nn);
          source.push(v);
          copies.set(ck, id);
        }
      }
      indices.push(id);
    }
  }
  return { positions: new Float32Array(outPos), normals: new Float32Array(outNrm), indices: new Uint32Array(indices), source };
}
