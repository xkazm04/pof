/**
 * Skinning at the render boundary, additive to version 3: the `skin1` vertex layout's joints and weights, the pose batch
 * (`PoseBatch`) and its PPP1 codec, the pose rules every executor applies alike (`createPoseTable`), the effective bounds
 * of a posed row, and the CPU skinning arithmetic the CPU reference, the GPU executors' tests and the conformance steps
 * share. No graphics API here.
 *
 * The palette. A pose gives each joint of a row's mesh one 3 x 4 affine matrix: the joint's transform in the row's
 * object space times the joint's inverse bind. It is 12 floats, column-major, the rotation's three columns then the
 * translation: a row transform's packing without its last row (`paletteOf`). The row's own transform then places the
 * actor in the world, so a skinned position is `model x sum_i (w_i / 255) (P[j_i] x p)` and its normal uses the same
 * matrices. Palettes are rigid or uniformly scaled, as row transforms are, so a normal needs no inverse transpose.
 *
 * The arithmetic, stated so that every executor computes the same sum the same way (`skinPositions`, `skinDirections`):
 * `p' = p + sum_i (w_i / 255) (P[j_i] x p - p)` and `n' = n + sum_i (w_i / 255) (R[j_i] x n - n)`, over the four
 * influences of the vertex. Since the weights total 255 this is the weighted sum above; written this way a vertex whose
 * joints all have the identity palette stays exactly where it is, in float32 as in float64, so a `skin1` mesh under the
 * identity palette draws byte-identically to the same mesh as `pms1`.
 */
import { LITTLE_ENDIAN_HOST, assertLittleEndianHost } from './changes.ts';
import type { DecodeResult } from './changes.ts';
import { pad4 } from './checks.ts';
import { LAYOUT_STRIDE, SKIN1_LAYOUT_OFFSETS } from './resources.ts';
import type { MeshCommand } from './resources.ts';

/** Floats of one joint's palette entry: a 3 x 4 affine, column-major. */
export const PALETTE_FLOATS = 12;
/** Influences per `skin1` vertex. */
export const SKIN_INFLUENCES = 4;
/** What every `skin1` vertex's four weights total. */
export const SKIN_WEIGHT_TOTAL = 255;
/** The palette entry that leaves a joint where its bind pose put it. */
export const IDENTITY_PALETTE: readonly number[] = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);

/**
 * One tick's poses: per entry a row's handle, its mesh's joint count, and its palette (`jointCounts[i]` entries of 12
 * floats, the entries one after another in handle order), with the radius, in world metres, of a sphere about the row's
 * translation that holds the posed geometry. `seq` must be the previous pose batch's seq + 1, starting at 1, as a resource batch's.
 */
export interface PoseBatch {
  seq: number;
  handles: Uint32Array;
  jointCounts: Uint16Array;
  /** 12 floats per joint: the palette, the joint's transform in the row's object space times its inverse bind. */
  matrices: Float32Array;
  boundsRadii: Float32Array;
}

/** The 12 palette floats of a column-major 4 x 4 affine transform: its rotation's columns, then its translation. */
export function paletteOf(m: ArrayLike<number>): number[] {
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14]];
}

/** The four joint indices of every `skin1` vertex (4 per vertex). */
export function jointsOf(c: MeshCommand): Uint8Array {
  return influences(c, SKIN1_LAYOUT_OFFSETS.joints);
}

/** The four weights of every `skin1` vertex as stored bytes (4 per vertex); they total 255. */
export function weightsOf(c: MeshCommand): Uint8Array {
  return influences(c, SKIN1_LAYOUT_OFFSETS.weights);
}

function influences(c: MeshCommand, offset: number): Uint8Array {
  if (c.layout !== 'skin1') throw new RangeError(`mesh ${c.id} is ${c.layout}, not skin1`);
  const stride = LAYOUT_STRIDE.skin1;
  const n = Math.floor(c.vertices.length / stride);
  const out = new Uint8Array(n * SKIN_INFLUENCES);
  for (let v = 0; v < n; v++) out.set(c.vertices.subarray(v * stride + offset, v * stride + offset + SKIN_INFLUENCES), v * SKIN_INFLUENCES);
  return out;
}

/**
 * The joint count a pose for this mesh must carry: its largest joint index + 1, over all four slots of every vertex,
 * a slot of weight 0 included (a GPU reads the palette entry of every slot, so every index must be inside the palette).
 */
export function skinJointCount(c: MeshCommand): number {
  const joints = jointsOf(c);
  let most = -1;
  for (let i = 0; i < joints.length; i++) if (joints[i] > most) most = joints[i];
  return most + 1;
}

/**
 * The `skin1` twin of a `pms1` mesh: the same 24 bytes a vertex, then `joints` and `weights` (four each per vertex), the
 * same decode and LODs. For scenes and tests: the identity-palette step compares the two.
 */
export function skin1From(c: MeshCommand, joints: readonly number[], weights: readonly number[]): MeshCommand {
  if (c.layout !== 'pms1') throw new RangeError(`skin1From needs a pms1 mesh, not ${c.layout}`);
  const n = c.vertices.length / LAYOUT_STRIDE.pms1;
  if (joints.length !== n * SKIN_INFLUENCES || weights.length !== n * SKIN_INFLUENCES) throw new RangeError(`skin1From needs ${n * SKIN_INFLUENCES} joints and weights`);
  const vertices = new Uint8Array(n * LAYOUT_STRIDE.skin1);
  for (let v = 0; v < n; v++) {
    const o = v * LAYOUT_STRIDE.skin1;
    vertices.set(c.vertices.subarray(v * LAYOUT_STRIDE.pms1, (v + 1) * LAYOUT_STRIDE.pms1), o);
    vertices.set(joints.slice(v * 4, v * 4 + 4), o + SKIN1_LAYOUT_OFFSETS.joints);
    vertices.set(weights.slice(v * 4, v * 4 + 4), o + SKIN1_LAYOUT_OFFSETS.weights);
  }
  return { ...c, layout: 'skin1', vertices };
}

/**
 * Skins positions (xyz per vertex) under `palette` (12 floats per joint) into `out`: `p + sum_i (w_i / 255) (P[j_i] x p
 * - p)` in float64, each coordinate then rounded to float32 (`Math.fround`), as a GPU holds a position. A vertex whose
 * joints all have the identity palette comes out as it went in.
 */
export function skinPositions(positions: ArrayLike<number>, joints: ArrayLike<number>, weights: ArrayLike<number>, palette: ArrayLike<number>, out: Float32Array | Float64Array): void {
  const n = Math.floor(positions.length / 3);
  for (let v = 0; v < n; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < SKIN_INFLUENCES; i++) {
      const w = weights[v * 4 + i];
      if (w === 0) continue;
      const m = joints[v * 4 + i] * PALETTE_FLOATS;
      const k = w / SKIN_WEIGHT_TOTAL;
      sx += k * (palette[m] * x + palette[m + 3] * y + palette[m + 6] * z + palette[m + 9] - x);
      sy += k * (palette[m + 1] * x + palette[m + 4] * y + palette[m + 7] * z + palette[m + 10] - y);
      sz += k * (palette[m + 2] * x + palette[m + 5] * y + palette[m + 8] * z + palette[m + 11] - z);
    }
    out[v * 3] = Math.fround(x + sx);
    out[v * 3 + 1] = Math.fround(y + sy);
    out[v * 3 + 2] = Math.fround(z + sz);
  }
}

/**
 * Skins directions (a normal or a tangent's xyz, 3 per vertex) under the palette's rotations into `out`, in float64 and
 * not normalised: `n + sum_i (w_i / 255) (R[j_i] x n - n)`. The world direction is then `normalize(mat3(model) x n')`.
 */
export function skinDirections(directions: ArrayLike<number>, joints: ArrayLike<number>, weights: ArrayLike<number>, palette: ArrayLike<number>, out: Float64Array): void {
  const n = Math.floor(directions.length / 3);
  for (let v = 0; v < n; v++) {
    const x = directions[v * 3], y = directions[v * 3 + 1], z = directions[v * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (let i = 0; i < SKIN_INFLUENCES; i++) {
      const w = weights[v * 4 + i];
      if (w === 0) continue;
      const m = joints[v * 4 + i] * PALETTE_FLOATS;
      const k = w / SKIN_WEIGHT_TOTAL;
      sx += k * (palette[m] * x + palette[m + 3] * y + palette[m + 6] * z - x);
      sy += k * (palette[m + 1] * x + palette[m + 4] * y + palette[m + 7] * z - y);
      sz += k * (palette[m + 2] * x + palette[m + 5] * y + palette[m + 8] * z - z);
    }
    out[v * 3] = x + sx;
    out[v * 3 + 1] = y + sy;
    out[v * 3 + 2] = z + sz;
  }
}

/**
 * A row's effective bounds radius: the larger of its create-time radius and its latest pose's, so a raised limb or a
 * carried sack that leaves the rest-pose sphere is neither culled nor dropped from the casters. A row without a pose
 * has its create-time radius.
 */
export function effectiveBoundsRadius(createRadius: number, poseRadius?: number): number {
  return poseRadius === undefined ? createRadius : Math.max(createRadius, poseRadius);
}

/* ------------------------------------------------------------------------------------------------ PPP1 */

/** Bytes 'P','P','P','1': the pose layout, version 1. The digit is this layout's own version, not the boundary's. */
export const POSES_MAGIC = 0x31505050;
const POSE_HEADER_BYTES = 16;

const sumOf = (counts: ArrayLike<number>): number => {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  return total;
};

/** true when every array of `b` has the length its entry count and joint counts say. One rule, for the encoder and the table. */
export function poseBatchWellFormed(b: PoseBatch): boolean {
  const n = b.handles.length;
  return b.jointCounts.length === n && b.boundsRadii.length === n && b.matrices.length === sumOf(b.jointCounts) * PALETTE_FLOATS;
}

const poseBytes = (entries: number, joints: number): number => POSE_HEADER_BYTES + entries * 4 + pad4(entries * 2) + entries * 4 + joints * PALETTE_FLOATS * 4;

/**
 * Layout PPP1, little-endian, every section 4-byte aligned (padding is zero): header of four u32 (magic, seq, entry
 * count n, joint total J); then the handles (u32 x n), the joint counts (u16 x n, padded), the bounds radii (f32 x n)
 * and the palettes (f32 x 12 J). J must equal the sum of the joint counts. Arrays are copied in host byte order and every
 * supported host is little-endian (a big-endian host throws). Arrays that disagree with their counts throw a RangeError:
 * the layout cannot carry them. Every other broken rule (a non-finite number, a joint count the mesh does not have) is
 * carried, so a decoder side must refuse it itself (`createPoseTable`).
 */
export function encodePoses(b: PoseBatch, host: boolean = LITTLE_ENDIAN_HOST): ArrayBuffer {
  assertLittleEndianHost(host);
  if (!poseBatchWellFormed(b)) throw new RangeError('pose batch arrays disagree with their entry and joint counts');
  const n = b.handles.length;
  const joints = sumOf(b.jointCounts);
  const buf = new ArrayBuffer(poseBytes(n, joints));
  const dv = new DataView(buf);
  [POSES_MAGIC, b.seq, n, joints].forEach((v, i) => dv.setUint32(i * 4, v, true));
  const bytes = new Uint8Array(buf);
  let at = POSE_HEADER_BYTES;
  for (const section of [b.handles, b.jointCounts, b.boundsRadii, b.matrices]) {
    bytes.set(new Uint8Array(section.buffer, section.byteOffset, section.byteLength), at);
    at += pad4(section.byteLength);
  }
  return buf;
}

/**
 * Decodes PPP1, failing closed as the other layouts do: shorter than the header `truncated`; a magic that is not PPP
 * `bad-magic`, PPP with another digit `bad-version` (naming both versions); a length that disagrees with the counts, or a
 * joint total that is not the sum of the joint counts, `bad-length`; a non-zero padding byte `bad-reserved`. The arrays
 * in the result are views into `buf`, not copies.
 */
export function decodePoses(buf: ArrayBuffer): DecodeResult<PoseBatch> {
  if (buf.byteLength < POSE_HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true);
  if (magic !== POSES_MAGIC) {
    const digit = magic >>> 24;
    if ((magic & 0xffffff) !== (POSES_MAGIC & 0xffffff) || digit < 0x30 || digit > 0x39) return { ok: false, reason: 'bad-magic' };
    const v = String.fromCharCode(digit);
    return { ok: false, reason: 'bad-version', detail: `this buffer is PPP${v} (pose layout version ${v}); this decoder reads PPP1 (pose layout version 1)` };
  }
  const seq = dv.getUint32(4, true);
  const n = dv.getUint32(8, true);
  const joints = dv.getUint32(12, true);
  if (poseBytes(n, joints) !== buf.byteLength) return { ok: false, reason: 'bad-length' };
  let at = POSE_HEADER_BYTES;
  const handles = new Uint32Array(buf, at, n);
  at += n * 4;
  const jointCounts = new Uint16Array(buf, at, n);
  const all = new Uint8Array(buf);
  for (let i = at + n * 2; i < at + pad4(n * 2); i++) if (all[i] !== 0) return { ok: false, reason: 'bad-reserved' };
  at += pad4(n * 2);
  const boundsRadii = new Float32Array(buf, at, n);
  at += n * 4;
  if (sumOf(jointCounts) !== joints) return { ok: false, reason: 'bad-length' };
  const matrices = new Float32Array(buf, at, joints * PALETTE_FLOATS);
  return { ok: true, value: { seq, handles, jointCounts, matrices, boundsRadii } };
}

/* ------------------------------------------------------------------------------------------------ the rules */

/**
 * Why a pose batch is refused, with `index` the entry the rule broke at (0 for the batch-wide rules): `malformed`, its
 * arrays disagree with its counts; `seq-gap`, its seq is not the applied seq + 1; `stale-handle`, the handle is not live;
 * `duplicate-handle`, the handle has an entry earlier in the batch; `not-skinned`, the row's mesh is absent or not
 * `skin1`; `joint-count`, the entry's joint count is not the mesh's (`skinJointCount`); `non-finite`, a palette float or
 * the bounds radius is NaN or infinite; `negative-bounds`, the bounds radius is below 0.
 */
export type PoseRefusalReason = 'malformed' | 'seq-gap' | 'stale-handle' | 'duplicate-handle' | 'not-skinned' | 'joint-count' | 'non-finite' | 'negative-bounds';
export type PoseRefusal = { reason: PoseRefusalReason; index: number };
export type PoseResult = { ok: true } | { ok: false; refusal: PoseRefusal };

/** What the table needs to know of a handle: the joint count of its row's `skin1` mesh, or why it cannot be posed. */
export type PoseTarget = number | 'not-live' | 'not-skinned';

/** A row's latest accepted pose. */
export interface RowPose {
  jointCount: number;
  /** 12 floats per joint, a copy owned by the table. */
  matrices: Float32Array;
  boundsRadius: number;
}

export interface PoseTable {
  /** The last applied seq; 0 before the first batch. */
  seq(): number;
  /**
   * Validates the whole batch, then applies it: a refused batch changes nothing (no pose and not the seq). `target`
   * answers each handle's row as the executor holds it now. The checks, in this order: `malformed`, `seq-gap`, then each
   * entry in order: `stale-handle`, `duplicate-handle`, `not-skinned`, `joint-count`, `non-finite`, `negative-bounds`.
   * The first broken rule wins.
   */
  apply(b: PoseBatch, target: (handle: number) => PoseTarget): PoseResult;
  /** The handle's latest pose, or undefined: a row with no pose draws its bind pose. */
  get(handle: number): RowPose | undefined;
  /** Drops the poses of destroyed rows, so a handle created again starts in its bind pose. */
  forget(handles: ArrayLike<number>): void;
  /** Bytes of the palettes held. */
  byteLength(): number;
}

/** The pose rules every executor with the skinning capability applies, and the poses it holds per row. */
export function createPoseTable(): PoseTable {
  let applied = 0;
  const poses = new Map<number, RowPose>();
  const refuse = (reason: PoseRefusalReason, index: number): PoseResult => ({ ok: false, refusal: { reason, index } });
  return {
    seq: () => applied,
    apply(b, target) {
      // A batch a JavaScript caller shaped wrongly answers malformed; it never throws.
      let wellFormed = false;
      try {
        wellFormed = poseBatchWellFormed(b);
      } catch {
        wellFormed = false;
      }
      if (!wellFormed) return refuse('malformed', 0);
      if (b.seq !== applied + 1) return refuse('seq-gap', 0);
      const seen = new Set<number>();
      let base = 0;
      for (let i = 0; i < b.handles.length; i++) {
        const h = b.handles[i];
        const count = b.jointCounts[i];
        const t = target(h);
        if (t === 'not-live') return refuse('stale-handle', i);
        if (seen.has(h)) return refuse('duplicate-handle', i);
        seen.add(h);
        if (t === 'not-skinned') return refuse('not-skinned', i);
        if (count !== t) return refuse('joint-count', i);
        const radius = b.boundsRadii[i];
        if (!Number.isFinite(radius)) return refuse('non-finite', i);
        for (let k = base * PALETTE_FLOATS; k < (base + count) * PALETTE_FLOATS; k++) if (!Number.isFinite(b.matrices[k])) return refuse('non-finite', i);
        if (radius < 0) return refuse('negative-bounds', i);
        base += count;
      }
      base = 0;
      for (let i = 0; i < b.handles.length; i++) {
        const count = b.jointCounts[i];
        // Copied element by element: the caller may reuse its arrays, or pass views into a decoded buffer.
        const matrices = new Float32Array(count * PALETTE_FLOATS);
        for (let k = 0; k < matrices.length; k++) matrices[k] = b.matrices[base * PALETTE_FLOATS + k];
        poses.set(b.handles[i], { jointCount: count, matrices, boundsRadius: b.boundsRadii[i] });
        base += count;
      }
      applied = b.seq;
      return { ok: true };
    },
    get: (handle) => poses.get(handle),
    forget(handles) {
      for (let i = 0; i < handles.length; i++) poses.delete(handles[i]);
    },
    byteLength() {
      let n = 0;
      for (const p of poses.values()) n += p.matrices.byteLength;
      return n;
    },
  };
}
