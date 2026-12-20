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

/** What is wrong with a mesh, one line per problem; empty when it is well formed. */
export function checkSkinnedMesh(m: SkinnedMesh): string[] {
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
  for (let v = 0; v < V && out.length < 20; v++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      sum += m.weights[v * 4 + k];
      if (m.joints[v * 4 + k] >= DEFORMING_JOINTS.length) out.push(`vertex ${v} names joint ${m.joints[v * 4 + k]} outside the palette`);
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
