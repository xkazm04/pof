/**
 * One level of Catmull-Clark subdivision of a quad mesh, carrying per-vertex data with the same stencils.
 *
 * Catmull and Clark, "Recursively generated B-spline surfaces on arbitrary topological meshes", Computer-Aided Design
 * 10(6), 1978: a face point is the average of the face's corners; an edge point the average of the edge's two ends and
 * the two adjacent face points; a vertex moves to (F + 2R + (n - 3)P) / n, with F the average of the adjacent face
 * points, R of the adjacent edge midpoints and n its valence. On an open border (none on the body, whose placeholders
 * close it, but a garment has them) an edge point is the midpoint and a border vertex (P_prev + 6 P + P_next) / 8, so a
 * border stays a cubic B-spline curve. Every stencil is a convex combination, so carried weights stay non-negative and
 * keep their total.
 *
 * The fine mesh lists the vertex points first (the cage's vertex `i` is fine vertex `i`), then one point per edge, then
 * one per face; each quad becomes four, in order, wound as it was. A fine vertex's label is the cage vertex's for a
 * vertex point, the face's for a face point, and for an edge point the ends' label when they share one, otherwise the
 * label of the edge's first quad.
 */

export interface QuadMesh {
  /** xyz per vertex. */
  positions: Float64Array;
  /** Four vertex ids per quad. */
  quads: Uint32Array;
  vertexLabels: Uint8Array;
  quadLabels: Uint8Array;
  /** Per-vertex data subdivided with the position stencils (weights), `stride` values a vertex. */
  smooth?: { data: Float64Array; stride: number };
}

export interface Subdivided {
  positions: Float64Array;
  quads: Uint32Array;
  vertexLabels: Uint8Array;
  quadLabels: Uint8Array;
  smooth?: Float64Array;
  /** Every fine vertex's neighbours along the fine edges, as offsets into `neighbours`. */
  neighbourStart: Uint32Array;
  neighbours: Uint32Array;
}

/** The edges of a quad mesh: their ends and the (one or two) quads on each side. */
interface Edges {
  ends: Uint32Array;
  /** Two quads per edge; -1 for a border edge's missing side. */
  quads: Int32Array;
  /** Per quad, its four edges in corner order (edge k from corner k to corner k+1). */
  ofQuad: Uint32Array;
}

function edgesOf(quads: Uint32Array, vertexCount: number): Edges {
  const index = new Map<number, number>();
  const ends: number[] = [];
  const sides: number[] = [];
  const nq = quads.length / 4;
  const ofQuad = new Uint32Array(nq * 4);
  for (let f = 0; f < nq; f++) {
    for (let k = 0; k < 4; k++) {
      const a = quads[f * 4 + k];
      const b = quads[f * 4 + ((k + 1) % 4)];
      const key = Math.min(a, b) * vertexCount + Math.max(a, b);
      let e = index.get(key);
      if (e === undefined) {
        e = ends.length / 2;
        index.set(key, e);
        ends.push(Math.min(a, b), Math.max(a, b));
        sides.push(f, -1);
      } else if (sides[e * 2 + 1] === -1) sides[e * 2 + 1] = f;
      else throw new RangeError(`subdivide: edge ${a}-${b} has more than two quads`);
      ofQuad[f * 4 + k] = e;
    }
  }
  return { ends: Uint32Array.from(ends), quads: Int32Array.from(sides), ofQuad };
}

export function subdivide(mesh: QuadMesh): Subdivided {
  const V = mesh.positions.length / 3;
  const F = mesh.quads.length / 4;
  const { ends, quads: sides, ofQuad } = edgesOf(mesh.quads, V);
  const E = ends.length / 2;
  const S = mesh.smooth?.stride ?? 0;
  const srcSmooth = mesh.smooth?.data;
  // Every channel at once: xyz then the smooth data.
  const C = 3 + S;
  const src = new Float64Array(V * C);
  for (let v = 0; v < V; v++) {
    src.set(mesh.positions.subarray(v * 3, v * 3 + 3), v * C);
    if (srcSmooth) src.set(srcSmooth.subarray(v * S, v * S + S), v * C + 3);
  }
  const N = V + E + F;
  const out = new Float64Array(N * C);
  const face = (f: number): number => V + E + f;
  // Face points.
  for (let f = 0; f < F; f++) {
    const o = face(f) * C;
    for (let k = 0; k < 4; k++) {
      const s = mesh.quads[f * 4 + k] * C;
      for (let c = 0; c < C; c++) out[o + c] += src[s + c] / 4;
    }
  }
  // Edge points; border edges are midpoints.
  const border = new Uint8Array(V);
  for (let e = 0; e < E; e++) {
    const o = (V + e) * C;
    const a = ends[e * 2] * C;
    const b = ends[e * 2 + 1] * C;
    const [f0, f1] = [sides[e * 2], sides[e * 2 + 1]];
    if (f1 < 0) {
      border[ends[e * 2]] = 1;
      border[ends[e * 2 + 1]] = 1;
      for (let c = 0; c < C; c++) out[o + c] = (src[a + c] + src[b + c]) / 2;
    } else {
      for (let c = 0; c < C; c++) out[o + c] = (src[a + c] + src[b + c] + out[face(f0) * C + c] + out[face(f1) * C + c]) / 4;
    }
  }
  // Vertex points: gather each vertex's faces and edges.
  const faceSum = new Float64Array(V * C);
  const faceCount = new Uint32Array(V);
  const edgeSum = new Float64Array(V * C);
  const edgeCount = new Uint32Array(V);
  const borderSum = new Float64Array(V * C);
  for (let f = 0; f < F; f++) {
    for (let k = 0; k < 4; k++) {
      const v = mesh.quads[f * 4 + k];
      faceCount[v]++;
      for (let c = 0; c < C; c++) faceSum[v * C + c] += out[face(f) * C + c];
    }
  }
  for (let e = 0; e < E; e++) {
    const a = ends[e * 2];
    const b = ends[e * 2 + 1];
    const isBorder = sides[e * 2 + 1] < 0;
    for (const [v, w] of [[a, b], [b, a]]) {
      edgeCount[v]++;
      for (let c = 0; c < C; c++) {
        edgeSum[v * C + c] += (src[v * C + c] + src[w * C + c]) / 2;
        if (isBorder) borderSum[v * C + c] += src[w * C + c];
      }
    }
  }
  for (let v = 0; v < V; v++) {
    const o = v * C;
    if (border[v]) {
      for (let c = 0; c < C; c++) out[o + c] = (borderSum[o + c] + 6 * src[o + c]) / 8;
      continue;
    }
    const n = edgeCount[v];
    for (let c = 0; c < C; c++) {
      const Fv = faceSum[o + c] / faceCount[v];
      const Rv = edgeSum[o + c] / n;
      out[o + c] = (Fv + 2 * Rv + (n - 3) * src[o + c]) / n;
    }
  }

  const quads = new Uint32Array(F * 16);
  for (let f = 0; f < F; f++) {
    for (let k = 0; k < 4; k++) {
      const corner = mesh.quads[f * 4 + k];
      const next = V + ofQuad[f * 4 + k];
      const prev = V + ofQuad[f * 4 + ((k + 3) % 4)];
      quads.set([corner, next, face(f), prev], f * 16 + k * 4);
    }
  }
  const vertexLabels = new Uint8Array(N);
  vertexLabels.set(mesh.vertexLabels);
  for (let e = 0; e < E; e++) {
    const [a, b] = [ends[e * 2], ends[e * 2 + 1]];
    vertexLabels[V + e] = mesh.vertexLabels[a] === mesh.vertexLabels[b] ? mesh.vertexLabels[a] : mesh.quadLabels[sides[e * 2]];
  }
  for (let f = 0; f < F; f++) vertexLabels[face(f)] = mesh.quadLabels[f];
  const quadLabels = new Uint8Array(F * 4);
  for (let f = 0; f < F; f++) quadLabels.fill(mesh.quadLabels[f], f * 4, f * 4 + 4);

  const positions = new Float64Array(N * 3);
  const smooth = S > 0 ? new Float64Array(N * S) : undefined;
  for (let v = 0; v < N; v++) {
    positions.set(out.subarray(v * C, v * C + 3), v * 3);
    if (smooth) smooth.set(out.subarray(v * C + 3, v * C + C), v * S);
  }
  const { neighbourStart, neighbours } = neighboursOf(quads, N);
  return { positions, quads, vertexLabels, quadLabels, ...(smooth ? { smooth } : {}), neighbourStart, neighbours };
}

/** Each vertex's neighbours along the quads' edges, in a compressed list. */
export function neighboursOf(quads: Uint32Array, vertexCount: number): { neighbourStart: Uint32Array; neighbours: Uint32Array } {
  const sets: number[][] = Array.from({ length: vertexCount }, () => []);
  for (let f = 0; f < quads.length / 4; f++) {
    for (let k = 0; k < 4; k++) {
      const a = quads[f * 4 + k];
      const b = quads[f * 4 + ((k + 1) % 4)];
      if (!sets[a].includes(b)) sets[a].push(b);
      if (!sets[b].includes(a)) sets[b].push(a);
    }
  }
  const neighbourStart = new Uint32Array(vertexCount + 1);
  for (let v = 0; v < vertexCount; v++) neighbourStart[v + 1] = neighbourStart[v] + sets[v].length;
  const neighbours = new Uint32Array(neighbourStart[vertexCount]);
  for (let v = 0; v < vertexCount; v++) neighbours.set(sets[v], neighbourStart[v]);
  return { neighbourStart, neighbours };
}
