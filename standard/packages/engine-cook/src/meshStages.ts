import { PMS1_FLAGS } from '@pof-std/engine-world';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { GateLog } from './gates.ts';
import type { SourceMesh, SourcePrimitive } from './glb.ts';
import { sourceDigest } from './cache.ts';
import { computeTangents } from './meshTangents.ts';

/** The code that decides a cooked mesh's bytes from its source and recipe; a mesh cache key holds its digest. */
export const MESH_CODE_FILES: readonly URL[] = ['./meshStages.ts', './meshTangents.ts', './pms1Encode.ts'].map((f) => new URL(f, import.meta.url));

/** `sourceDigest(MESH_CODE_FILES)`. */
export const meshCodeDigest = (): string => sourceDigest(MESH_CODE_FILES);

let libraryVersion: string | undefined;

/** The version of the installed meshoptimizer: its simplifier and encoder decide a mesh's bytes as much as this code does. */
export function meshLibraryVersion(): string {
  if (libraryVersion === undefined) {
    // The package exports no package.json, so it is read beside a module it does export.
    const encoder = createRequire(import.meta.url).resolve('meshoptimizer/encoder');
    libraryVersion = (JSON.parse(readFileSync(join(dirname(encoder), 'package.json'), 'utf8')) as { version: string }).version;
  }
  return libraryVersion;
}

export interface MeshRecipe {
  /** e.g. [0, 0.05, 0.25]: the first must be 0, the rest strictly increasing. Each is the simplifier's target error bound. */
  lodErrorsMetres: number[];
  /** Scale gate: refuse a mesh whose longest bounding edge is above this (or below 1 mm). */
  maxEdgeMetres: number;
  wantTangents: boolean;
  keepColor: boolean;
}

export interface MeshRange {
  first: number;
  count: number;
}

export interface PreparedLod {
  /** The target error bound given to the simplifier, not the achieved error. */
  errorMetres: number;
  indices: Uint32Array;
  /** One range per slot, in slot order, covering `indices` exactly. */
  ranges: MeshRange[];
}

export interface PreparedMesh {
  name: string;
  slots: string[];
  flags: number;
  vertexCount: number;
  positions: Float32Array;
  normals?: Float32Array;
  /** xyzw, w is +1 or -1 */
  tangents?: Float32Array;
  uvs?: Float32Array;
  /** rgba u8 */
  colors?: Uint8Array;
  lods: PreparedLod[];
  min: [number, number, number];
  max: [number, number, number];
}

const MIN_EDGE_METRES = 0.001;
const MAX_VERTICES = 16_777_216;
const UNSET = 0xffffffff;

interface Part {
  slot: string;
  positions: Float32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  colors?: Float32Array;
  indices: Uint32Array;
}

function lengthProblem(p: SourcePrimitive): string | undefined {
  const n = p.positions.length / 3;
  if (!Number.isInteger(n)) return `positions length ${p.positions.length} is not a multiple of 3`;
  if (p.normals !== undefined && p.normals.length !== n * 3) return `normals length ${p.normals.length}, expected ${n * 3}`;
  if (p.uvs !== undefined && p.uvs.length !== n * 2) return `uvs length ${p.uvs.length}, expected ${n * 2}`;
  if (p.colors !== undefined && p.colors.length !== n * 4) return `colors length ${p.colors.length}, expected ${n * 4}`;
  if (p.indices.length % 3 !== 0) return `index count ${p.indices.length} is not a multiple of 3`;
  for (const i of p.indices) if (i >= n) return `index ${i} points past the last of ${n} vertices`;
  return undefined;
}

const ATTRIBUTES = [['positions', 3], ['normals', 3], ['uvs', 2], ['colors', 4]] as const;

/** The first number a triangle uses that is not finite: it would pass the bounds unseen and be stored as 0 or as a scale no reader opens. */
function finiteProblem(p: SourcePrimitive): string | undefined {
  for (const [name, comps] of ATTRIBUTES) {
    const a = p[name];
    if (a === undefined || a.every(Number.isFinite)) continue;
    for (const v of p.indices) {
      for (let k = v * comps; k < (v + 1) * comps; k++) if (!Number.isFinite(a[k])) return `${name} of vertex ${v} is ${a[k]}`;
    }
  }
  return undefined;
}

function compactAttr<T extends Float32Array>(a: T | undefined, keep: number[], comps: number): T | undefined {
  if (a === undefined) return undefined;
  const out = new (a.constructor as new (n: number) => T)(keep.length * comps);
  keep.forEach((v, i) => { for (let k = 0; k < comps; k++) out[i * comps + k] = a[v * comps + k]; });
  return out;
}

/** Drops triangles with two equal indices or zero area, then vertices nothing references (vertex order kept). */
function clean(p: SourcePrimitive): { part: Part; triangles: number; vertices: number } {
  const pos = p.positions;
  const tris: number[] = [];
  for (let i = 0; i < p.indices.length; i += 3) {
    const a = p.indices[i], b = p.indices[i + 1], c = p.indices[i + 2];
    if (a === b || b === c || a === c) continue;
    const e1 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]];
    const e2 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx === 0 && cy === 0 && cz === 0) continue;
    tris.push(a, b, c);
  }
  const n = pos.length / 3;
  const remap = new Uint32Array(n).fill(UNSET);
  for (const v of tris) remap[v] = 0;
  const keep: number[] = [];
  for (let v = 0; v < n; v++) if (remap[v] !== UNSET) { remap[v] = keep.length; keep.push(v); }
  const part: Part = {
    slot: p.slot,
    positions: compactAttr(pos, keep, 3)!,
    indices: new Uint32Array(tris.map((v) => remap[v])),
  };
  const normals = compactAttr(p.normals, keep, 3);
  const uvs = compactAttr(p.uvs, keep, 2);
  const colors = compactAttr(p.colors, keep, 4);
  if (normals) part.normals = normals;
  if (uvs) part.uvs = uvs;
  if (colors) part.colors = colors;
  return { part, triangles: (p.indices.length - tris.length) / 3, vertices: n - keep.length };
}

/** Area-weighted face normals summed per vertex and normalised; a vertex whose sum vanishes gets +Y. */
function faceNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const acc = new Float64Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const e1x = positions[b * 3] - positions[a * 3], e1y = positions[b * 3 + 1] - positions[a * 3 + 1], e1z = positions[b * 3 + 2] - positions[a * 3 + 2];
    const e2x = positions[c * 3] - positions[a * 3], e2y = positions[c * 3 + 1] - positions[a * 3 + 1], e2z = positions[c * 3 + 2] - positions[a * 3 + 2];
    const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x; // |cross| = 2 * area
    for (const v of [a, b, c]) { acc[v * 3] += cx; acc[v * 3 + 1] += cy; acc[v * 3 + 2] += cz; }
  }
  const out = new Float32Array(positions.length);
  for (let v = 0; v < out.length; v += 3) {
    const len = Math.hypot(acc[v], acc[v + 1], acc[v + 2]);
    if (len > 0 && Number.isFinite(len)) { out[v] = acc[v] / len; out[v + 1] = acc[v + 1] / len; out[v + 2] = acc[v + 2] / len; }
    else out[v + 1] = 1;
  }
  return out;
}

function checkRecipe(r: MeshRecipe): void {
  const e = r.lodErrorsMetres;
  if (e.length === 0 || e[0] !== 0) throw new RangeError('lodErrorsMetres must start with 0');
  for (let i = 1; i < e.length; i++) {
    if (!Number.isFinite(e[i]) || !(e[i] > e[i - 1])) throw new RangeError(`lodErrorsMetres must be finite and strictly increasing, got ${e.join(', ')}`);
  }
  if (!Number.isFinite(r.maxEdgeMetres) || !(r.maxEdgeMetres > 0)) throw new RangeError(`maxEdgeMetres ${r.maxEdgeMetres} must be a positive finite number`);
}

/** Gates, merge, tangents, LODs and GPU order. Returns undefined when a gate refused (the findings are in `log`). */
export async function prepareMesh(src: SourceMesh, recipe: MeshRecipe, log: GateLog): Promise<PreparedMesh | undefined> {
  checkRecipe(recipe);
  const subject = src.name;
  const finding = (gate: string, state: 'refuse' | 'repair' | 'warn', detail: string): void => log.add({ gate, state, subject, detail });

  // (1) gates
  let refused = false;
  src.primitives.forEach((p, i) => {
    const wrongLength = lengthProblem(p);
    const problem = wrongLength ?? finiteProblem(p);
    if (problem === undefined) return;
    refused = true;
    finding(wrongLength === undefined ? 'attribute-finite' : 'attribute-length', 'refuse', `primitive ${i} (${p.slot}): ${problem}`);
  });
  if (refused) return undefined;
  let droppedTris = 0, droppedVerts = 0;
  const parts: Part[] = [];
  for (const p of src.primitives) {
    const c = clean(p);
    droppedTris += c.triangles;
    droppedVerts += c.vertices;
    if (c.part.indices.length > 0) parts.push(c.part);
  }
  if (droppedTris + droppedVerts > 0) {
    finding('degenerate', 'repair', `dropped ${droppedTris} degenerate triangle(s) and ${droppedVerts} unreferenced vertex(es)`);
  }
  if (parts.length === 0) { finding('empty', 'refuse', 'no triangle is left'); return undefined; }
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let vertexCount = 0;
  for (const p of parts) {
    vertexCount += p.positions.length / 3;
    p.positions.forEach((v, i) => { const a = i % 3; if (v < min[a]) min[a] = v; if (v > max[a]) max[a] = v; });
  }
  const edge = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (!(edge <= recipe.maxEdgeMetres) || !(edge >= MIN_EDGE_METRES)) {
    finding('scale', 'refuse', `longest bounding edge ${edge} m is outside ${MIN_EDGE_METRES}..${recipe.maxEdgeMetres} m`);
    refused = true;
  }
  if (vertexCount > MAX_VERTICES) {
    finding('vertex-count', 'refuse', `${vertexCount} vertices exceed ${MAX_VERTICES}`);
    refused = true;
  }
  if (refused) return undefined;
  const missingNormals = parts.filter((p) => p.normals === undefined);
  for (const p of missingNormals) p.normals = faceNormals(p.positions, p.indices);
  if (missingNormals.length > 0) finding('normals', 'repair', `computed area-weighted normals for ${missingNormals.length} primitive(s)`);
  const withUvs = parts.filter((p) => p.uvs !== undefined).length;
  if (withUvs > 0 && withUvs < parts.length) finding('uv-partial', 'warn', `${parts.length - withUvs} of ${parts.length} primitive(s) have no UVs; they get (0, 0)`);
  if (recipe.wantTangents && withUvs === 0) finding('tangent-skipped', 'warn', 'tangents were wanted but the mesh has no UVs');

  // (2) merge
  const merged = merge(parts, vertexCount, recipe.keepColor);
  let flags = PMS1_FLAGS.normal;
  if (merged.uvs) flags |= PMS1_FLAGS.uv0;
  if (merged.colors) flags |= PMS1_FLAGS.color0;
  if (vertexCount > 65535) flags |= PMS1_FLAGS.index32;

  // (3) tangents
  let tangents: Float32Array | undefined;
  if (recipe.wantTangents && merged.uvs) {
    tangents = computeTangents(merged.positions, merged.normals, merged.uvs, merged.lod0.indices);
    flags |= PMS1_FLAGS.tangent;
  }

  // (4) LODs
  const lods = await buildLods(merged.lod0, merged.positions, recipe.lodErrorsMetres, (d) => finding('lod-chain', 'warn', d));

  const mesh: PreparedMesh = { name: src.name, slots: merged.slots, flags, vertexCount, positions: merged.positions, normals: merged.normals, lods, min, max };
  if (tangents) mesh.tangents = tangents;
  if (merged.uvs) mesh.uvs = merged.uvs;
  if (merged.colors) mesh.colors = merged.colors;
  // (5) vertex cache and fetch order
  return orderForGpu(mesh);
}

function merge(parts: Part[], vertexCount: number, keepColor: boolean) {
  const slots: string[] = [];
  for (const p of parts) if (!slots.includes(p.slot)) slots.push(p.slot);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = parts.some((p) => p.uvs) ? new Float32Array(vertexCount * 2) : undefined;
  const colors = keepColor && parts.some((p) => p.colors) ? new Uint8Array(vertexCount * 4).fill(255) : undefined;
  const bases: number[] = [];
  let base = 0;
  for (const p of parts) {
    bases.push(base);
    positions.set(p.positions, base * 3);
    normals.set(p.normals!, base * 3);
    if (uvs && p.uvs) uvs.set(p.uvs, base * 2);
    if (colors && p.colors) p.colors.forEach((c, i) => { colors[base * 4 + i] = Math.min(255, Math.max(0, Math.round(c * 255))); });
    base += p.positions.length / 3;
  }
  const total = parts.reduce((n, p) => n + p.indices.length, 0);
  const indices = new Uint32Array(total);
  const ranges: MeshRange[] = [];
  let at = 0;
  for (const slot of slots) {
    const first = at;
    parts.forEach((p, k) => {
      if (p.slot !== slot) return;
      for (const v of p.indices) indices[at++] = v + bases[k];
    });
    ranges.push({ first, count: at - first });
  }
  return { slots, positions, normals, uvs, colors, lod0: { errorMetres: 0, indices, ranges } as PreparedLod };
}

/** LOD 0 is the merged mesh; each further LOD simplifies LOD 0 per slot range until one fails to cut 10 % of the previous kept LOD. */
async function buildLods(lod0: PreparedLod, positions: Float32Array, errors: number[], warn: (detail: string) => void): Promise<PreparedLod[]> {
  await MeshoptSimplifier.ready;
  const lods = [lod0];
  for (let k = 1; k < errors.length; k++) {
    const pieces = lod0.ranges.map((r) => MeshoptSimplifier.simplify(lod0.indices.subarray(r.first, r.first + r.count), positions, 3, 0, errors[k], ['LockBorder', 'ErrorAbsolute'])[0]);
    const total = pieces.reduce((n, p) => n + p.length, 0);
    const prev = lods[lods.length - 1].indices.length;
    if (total === 0 || total * 10 > prev * 9) {
      warn(`LOD ${k} at ${errors[k]} m keeps ${total} of ${prev} indices, less than a 10 % cut; the chain ends at LOD ${lods.length - 1}`);
      break;
    }
    const indices = new Uint32Array(total);
    const ranges: MeshRange[] = [];
    let at = 0;
    for (const p of pieces) { ranges.push({ first: at, count: p.length }); indices.set(p, at); at += p.length; }
    lods.push({ errorMetres: errors[k], indices, ranges });
  }
  return lods;
}

/** Vertex-cache order of one slot range, in the original vertex ids. */
function cacheOrder(range: Uint32Array): Uint32Array {
  if (range.length === 0) return range.slice();
  const work = range.slice();
  const [remap] = MeshoptEncoder.reorderMesh(work, true, false); // work now holds fetch-remapped ids
  const inverse = new Uint32Array(remap.length);
  for (let v = 0; v < remap.length; v++) if (remap[v] !== UNSET) inverse[remap[v]] = v;
  return work.map((i) => inverse[i]);
}

function remapAttr<T extends Float32Array | Uint8Array>(a: T | undefined, remap: Uint32Array, comps: number): T | undefined {
  if (a === undefined) return undefined;
  const out = new (a.constructor as new (n: number) => T)(a.length);
  for (let v = 0; v < remap.length; v++) for (let k = 0; k < comps; k++) out[remap[v] * comps + k] = a[v * comps + k];
  return out;
}

/**
 * Orders triangles for the vertex cache within each slot range of each LOD (never across ranges), then
 * renumbers vertices in order of first use across LOD 0 and applies that one remap to every attribute
 * and every LOD's indices.
 */
export async function orderForGpu(m: PreparedMesh): Promise<PreparedMesh> {
  await MeshoptEncoder.ready;
  const lods = m.lods.map((l) => {
    const indices = new Uint32Array(l.indices.length);
    for (const r of l.ranges) indices.set(cacheOrder(l.indices.subarray(r.first, r.first + r.count)), r.first);
    return { errorMetres: l.errorMetres, indices, ranges: l.ranges.map((r) => ({ ...r })) };
  });
  const remap = new Uint32Array(m.vertexCount).fill(UNSET);
  let next = 0;
  for (const i of lods[0].indices) if (remap[i] === UNSET) remap[i] = next++;
  for (let v = 0; v < m.vertexCount; v++) if (remap[v] === UNSET) remap[v] = next++;
  for (const l of lods) for (let i = 0; i < l.indices.length; i++) l.indices[i] = remap[l.indices[i]];
  const out: PreparedMesh = { ...m, positions: remapAttr(m.positions, remap, 3)!, lods, min: [...m.min], max: [...m.max], slots: [...m.slots] };
  const normals = remapAttr(m.normals, remap, 3);
  const tangents = remapAttr(m.tangents, remap, 4);
  const uvs = remapAttr(m.uvs, remap, 2);
  const colors = remapAttr(m.colors, remap, 4);
  if (normals) out.normals = normals;
  if (tangents) out.tangents = tangents;
  if (uvs) out.uvs = uvs;
  if (colors) out.colors = colors;
  return out;
}
