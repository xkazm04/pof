import { heightAt, heightfieldTriangles, type Heightfield } from './phf1.ts';

export const TERRAIN_STRIDE = 20; // f32 x, y, z, u, v

export interface TerrainMesh {
  vertices: Float32Array;
  indices: Uint16Array | Uint32Array; // u16 when the vertex count allows
  parts: Uint32Array; // first, count pairs
  surfaceTriangles: number;
  skirtTriangles: number;
  /** Radius of a sphere about the local origin that holds every vertex. */
  radius: number;
}

/**
 * A terrain cell as a triangle mesh in local metres: position (ix * spacing, height, iz * spacing), uv across the whole field.
 * `stride` keeps every stride-th sample. A skirt hangs a wall `skirtMetres` below the border so neighbours of
 * different detail leave no crack. `partCells` cuts the surface into square pieces of that many strided cells
 * (row-major, no skirt allowed); without it there is one part holding every index. A skirted mesh has two parts:
 * part 0 is every index, surface first, then the skirt (the colour and id passes draw it), and part 1 is the surface
 * alone, the leading `surfaceTriangles * 3` indices (a shadow pass draws it, because a skirt must cast no shadow). The
 * two ranges overlap.
 */
export function buildTerrainMesh(h: Heightfield, o: { stride: number; skirtMetres: number; partCells?: number }): TerrainMesh {
  const full = heightfieldTriangles(h.samples, o.stride); // validates samples and stride
  const n = (h.samples - 1) / o.stride; // strided cells per side
  const side = n + 1;
  if (!(o.skirtMetres >= 0) || !Number.isFinite(o.skirtMetres)) throw new RangeError(`skirtMetres ${o.skirtMetres} must be a finite number >= 0`);
  if (o.partCells !== undefined) {
    if (o.skirtMetres !== 0) throw new RangeError('partCells requires skirtMetres 0');
    if (!Number.isInteger(o.partCells) || o.partCells < 1 || n % o.partCells !== 0) throw new RangeError(`partCells ${o.partCells} must divide the ${n} strided cells per side`);
  }
  const partCells = o.partCells ?? n;
  const gridVertices = side * side;

  // Surface vertices, then one lowered copy per border vertex.
  const ring: number[] = []; // strided grid vertex ids, walked so each wall faces away from the cell
  if (o.skirtMetres > 0) {
    for (let i = 0; i < n; i++) ring.push(n * side + i); // z max, +x
    for (let j = n; j > 0; j--) ring.push(j * side + n); // x max, -z
    for (let i = n; i > 0; i--) ring.push(i); // z 0, -x
    for (let j = 0; j < n; j++) ring.push(j * side); // x 0, +z
  }
  const total = gridVertices + ring.length;
  const vertices = new Float32Array(total * 5);
  const inv = 1 / (h.samples - 1);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const ix = i * o.stride;
      const iz = j * o.stride;
      vertices.set([ix * h.spacing, heightAt(h, ix, iz), iz * h.spacing, ix * inv, iz * inv], (j * side + i) * 5);
    }
  }
  ring.forEach((src, k) => {
    const at = (gridVertices + k) * 5;
    vertices.set(vertices.subarray(src * 5, src * 5 + 5), at);
    vertices[at + 1] -= o.skirtMetres;
  });

  // Surface indices, reordered into parts: the strided vertex ids are those of heightfieldTriangles, remapped.
  const surfaceIndices = full.length;
  const remap = (id: number): number => (Math.floor(id / h.samples) / o.stride) * side + (id % h.samples) / o.stride;
  const skirtCount = ring.length * 6;
  const indexTotal = surfaceIndices + skirtCount;
  const idx = total <= 65535 ? new Uint16Array(indexTotal) : new Uint32Array(indexTotal);
  const partsPerSide = n / partCells;
  // A skirted mesh has one surface part (partCells is refused with a skirt), so its second pair is free for the surface.
  const parts = new Uint32Array(ring.length > 0 ? 4 : partsPerSide * partsPerSide * 2);
  let w = 0;
  for (let pz = 0; pz < partsPerSide; pz++) {
    for (let px = 0; px < partsPerSide; px++) {
      const first = w;
      for (let cz = pz * partCells; cz < (pz + 1) * partCells; cz++) {
        for (let cx = px * partCells; cx < (px + 1) * partCells; cx++) {
          const src = (cz * n + cx) * 6;
          for (let t = 0; t < 6; t++) idx[w++] = remap(full[src + t]);
        }
      }
      const p = (pz * partsPerSide + px) * 2;
      parts[p] = first;
      parts[p + 1] = w - first;
    }
  }
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % ring.length];
    const pLow = gridVertices + k;
    const qLow = gridVertices + ((k + 1) % ring.length);
    idx[w++] = p; idx[w++] = pLow; idx[w++] = q;
    idx[w++] = q; idx[w++] = pLow; idx[w++] = qLow;
  });
  if (ring.length > 0) {
    parts[0] = 0;
    parts[1] = indexTotal;
    parts[2] = 0;
    parts[3] = surfaceIndices;
  }

  let r2 = 0;
  for (let v = 0; v < total; v++) {
    const x = vertices[v * 5];
    const y = vertices[v * 5 + 1];
    const z = vertices[v * 5 + 2];
    r2 = Math.max(r2, x * x + y * y + z * z);
  }
  return { vertices, indices: idx, parts, surfaceTriangles: surfaceIndices / 3, skirtTriangles: skirtCount / 3, radius: Math.sqrt(r2) };
}
