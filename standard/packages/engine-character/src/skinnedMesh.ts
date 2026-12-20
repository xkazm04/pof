/**
 * The skinned mesh the character generators produce, and its checks.
 *
 * Joint indices are palette indices: entry `i` names `DEFORMING_JOINTS[i]` of engine-motion (rig joint `i + 1`; the
 * root deforms nothing), so `palette(pose, rig)` skins the mesh as it stands. Four influences a vertex, weights as
 * bytes totalling 255, an unused slot has weight 0 and joint 0, as the render boundary's `skin1` layout stores them.
 * Encoding into `skin1` bytes (quantised position and uv, tangent frame, decode box) belongs to the boundary and is
 * done where a mesh enters it, not here.
 */
import { DEFORMING_JOINTS } from '@pof-std/engine-motion';

/** A run of triangles, `first` and `count` counted in indices (three per triangle). */
export interface MeshGroup {
  readonly name: string;
  readonly first: number;
  readonly count: number;
}

export interface SkinnedMesh {
  /** xyz per vertex, metres, in the character's object space at rest (the bind pose). */
  readonly positions: Float32Array;
  /** Unit normal per vertex. */
  readonly normals: Float32Array;
  /** uv per vertex. */
  readonly uvs: Float32Array;
  /** Four palette indices per vertex. */
  readonly joints: Uint8Array;
  /** Four weights per vertex, totalling 255. */
  readonly weights: Uint8Array;
  /** Triangles, wound outward (counter-clockwise seen from outside). */
  readonly indices: Uint32Array;
  /** The triangles by part, in order, covering `indices` exactly. */
  readonly groups: readonly MeshGroup[];
  /** Per vertex, an index into the generator's label table (engine-character's `LABELS` for a body). */
  readonly labels: Uint8Array;
}

/**
 * The skinning arithmetic a check runs with, injected so this package stays free of the boundary: engine-render3d's
 * `skinPositions` and `skinDirections` (or any implementation of the same sums).
 */
export interface SkinArithmetic {
  positions(positions: ArrayLike<number>, joints: ArrayLike<number>, weights: ArrayLike<number>, palette: ArrayLike<number>, out: Float64Array): void;
  directions(directions: ArrayLike<number>, joints: ArrayLike<number>, weights: ArrayLike<number>, palette: ArrayLike<number>, out: Float64Array): void;
}

/**
 * The triangles (indices into the triangle list) a palette folds over: a triangle is folded when its skinned normal
 * points against its reference normal, the rest face normal carried by the blended rotations of its three vertices
 * and summed. A triangle the blend only stretches or shears keeps a positive dot; one turned inside out in a
 * collapsing crease does not. `triangles` defaults to all of them.
 */
export function foldedTriangles(m: SkinnedMesh, palette: ArrayLike<number>, skin: SkinArithmetic, triangles?: Iterable<number>): number[] {
  const P = m.positions;
  const I = m.indices;
  const posed = new Float64Array(P.length);
  skin.positions(P, m.joints, m.weights, palette, posed);
  const out: number[] = [];
  const one = new Float64Array(3);
  const normal = (A: ArrayLike<number>, a: number, b: number, c: number): [number, number, number] => {
    const e1 = [A[b * 3] - A[a * 3], A[b * 3 + 1] - A[a * 3 + 1], A[b * 3 + 2] - A[a * 3 + 2]];
    const e2 = [A[c * 3] - A[a * 3], A[c * 3 + 1] - A[a * 3 + 1], A[c * 3 + 2] - A[a * 3 + 2]];
    return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  };
  for (const t of triangles ?? Array.from({ length: I.length / 3 }, (_, i) => i)) {
    const [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    const rest = normal(P, a, b, c);
    const ref = [0, 0, 0];
    for (const v of [a, b, c]) {
      skin.directions(rest, m.joints.subarray(v * 4, v * 4 + 4), m.weights.subarray(v * 4, v * 4 + 4), palette, one);
      ref[0] += one[0];
      ref[1] += one[1];
      ref[2] += one[2];
    }
    const n = normal(posed, a, b, c);
    if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] <= 0) out.push(t);
  }
  return out;
}

/** The smallest triangle area this generator accepts (square metres): below it a triangle has no direction. */
export const MIN_TRIANGLE_AREA = 1e-10;

/** What is wrong with a mesh, one line per problem; empty when it is well formed. */
export function checkSkinnedMesh(m: SkinnedMesh, paletteSize: number = DEFORMING_JOINTS.length): string[] {
  const out: string[] = [];
  const V = m.positions.length / 3;
  if (!Number.isInteger(V)) out.push(`positions hold ${m.positions.length} floats, not 3 per vertex`);
  const expect = (what: string, got: number, want: number): void => {
    if (got !== want) out.push(`${what} hold ${got}, not ${want}`);
  };
  expect('normals', m.normals.length, V * 3);
  expect('uvs', m.uvs.length, V * 2);
  expect('joints', m.joints.length, V * 4);
  expect('weights', m.weights.length, V * 4);
  expect('labels', m.labels.length, V);
  if (m.indices.length % 3 !== 0) out.push(`indices hold ${m.indices.length}, not 3 per triangle`);
  for (const [name, a] of [['positions', m.positions], ['normals', m.normals], ['uvs', m.uvs]] as const) {
    if (!a.every(Number.isFinite)) out.push(`${name} hold a value that is not finite`);
  }
  for (let i = 0; i < m.indices.length; i++) {
    if (m.indices[i] >= V) {
      out.push(`index ${i} names vertex ${m.indices[i]} of ${V}`);
      break;
    }
  }
  // Degenerate triangles: a repeated corner or an area under MIN_TRIANGLE_AREA.
  const P = m.positions;
  for (let t = 0; t < m.indices.length / 3 && out.length < 20; t++) {
    const [a, b, c] = [m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]];
    if (a >= V || b >= V || c >= V) continue;
    if (a === b || b === c || a === c) {
      out.push(`triangle ${t} repeats a corner (${a}, ${b}, ${c})`);
      continue;
    }
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const area = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    if (!(area >= MIN_TRIANGLE_AREA)) out.push(`triangle ${t} is degenerate (area ${area} m2)`);
  }
  for (let v = 0; v < V && out.length < 20; v++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      sum += m.weights[v * 4 + k];
      if (m.joints[v * 4 + k] >= paletteSize) out.push(`vertex ${v} names joint ${m.joints[v * 4 + k]} outside the palette`);
    }
    if (sum !== 255) out.push(`vertex ${v}'s weights total ${sum}, not 255`);
  }
  let at = 0;
  for (const g of m.groups) {
    if (g.first !== at || g.count % 3 !== 0) out.push(`group ${g.name} starts at ${g.first} with ${g.count} indices, not at ${at} in whole triangles`);
    at = g.first + g.count;
  }
  if (at !== m.indices.length) out.push(`the groups cover ${at} of ${m.indices.length} indices`);
  return out;
}
