import { assertLittleEndianHost } from './changes.ts';
import type { DecodeResult } from './changes.ts';

export type ResourceCommand =
  | { op: 'createMesh'; id: number; positions: Float32Array /* xyz */; indices: Uint32Array }
  | { op: 'createMaterial'; id: number; baseColor: [number, number, number, number] /* 0..255 */ }
  | { op: 'release'; kind: 'mesh' | 'material'; id: number };

/** `seq` must be the previous batch's seq + 1, starting at 1. */
export interface ResourceBatch {
  seq: number;
  commands: ResourceCommand[];
}

export const RESOURCES_MAGIC = 0x31535250; // bytes 'P','R','S','1'
const HEADER_BYTES = 12;
const OP_MESH = 1;
const OP_MATERIAL = 2;
const OP_RELEASE = 3;

const isByte = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 255;

/**
 * The rules every resource command must meet, the same in every executor and in the kernel: a material's
 * `baseColor` is four integers 0..255; a mesh's `positions.length` is a non-zero multiple of 3, its
 * `indices.length` a multiple of 3, and every index is below its vertex count. Answers the broken rule as
 * `command <i>: <rule>`, or undefined when the command is valid. A release has no rule here (see the ledger).
 */
export function commandViolation(c: ResourceCommand, i: number): string | undefined {
  if (c.op === 'createMaterial') {
    const ok = Array.isArray(c.baseColor) && c.baseColor.length === 4 && c.baseColor.every(isByte);
    return ok ? undefined : `command ${i}: baseColor must be four integers in 0..255`;
  }
  if (c.op === 'createMesh') {
    if (c.positions.length === 0 || c.positions.length % 3 !== 0) return `command ${i}: positions must be a non-empty multiple of 3`;
    if (c.indices.length % 3 !== 0) return `command ${i}: indices must be a multiple of 3`;
    const vertices = c.positions.length / 3;
    for (let k = 0; k < c.indices.length; k++) {
      if (c.indices[k] >= vertices) return `command ${i}: index ${c.indices[k]} at ${k} is not below the vertex count ${vertices}`;
    }
  }
  return undefined;
}

const commandBytes = (c: ResourceCommand): number =>
  c.op === 'createMesh' ? 16 + c.positions.byteLength + c.indices.byteLength : 12;

/**
 * Layout, little-endian: header of three u32 (magic, seq, command count); then per command u32 op
 * (1 createMesh, 2 createMaterial, 3 release) and u32 id, followed by
 * createMesh: u32 vertex count, u32 index count, positions (f32 x3 each), indices (u32);
 * createMaterial: four u8 (r, g, b, a); release: u32 kind (1 mesh, 2 material). Every section is 4-byte aligned.
 * The mesh arrays are copied in host byte order, and every supported host is little-endian (a big-endian host
 * throws). A colour channel that is not an integer 0..255 throws a RangeError naming the command, never wraps.
 */
export function encodeResources(b: ResourceBatch): ArrayBuffer {
  assertLittleEndianHost();
  let size = HEADER_BYTES;
  b.commands.forEach((c, i) => {
    if (c.op === 'createMesh' && c.positions.length % 3 !== 0) throw new RangeError(`command ${i}: positions must be a non-empty multiple of 3`);
    if (c.op === 'createMaterial') {
      const broken = commandViolation(c, i);
      if (broken !== undefined) throw new RangeError(broken);
    }
    size += commandBytes(c);
  });
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  dv.setUint32(0, RESOURCES_MAGIC, true);
  dv.setUint32(4, b.seq, true);
  dv.setUint32(8, b.commands.length, true);
  let at = HEADER_BYTES;
  for (const c of b.commands) {
    dv.setUint32(at + 4, c.id, true);
    if (c.op === 'createMesh') {
      dv.setUint32(at, OP_MESH, true);
      dv.setUint32(at + 8, c.positions.length / 3, true);
      dv.setUint32(at + 12, c.indices.length, true);
      at += 16;
      bytes.set(new Uint8Array(c.positions.buffer, c.positions.byteOffset, c.positions.byteLength), at);
      at += c.positions.byteLength;
      bytes.set(new Uint8Array(c.indices.buffer, c.indices.byteOffset, c.indices.byteLength), at);
      at += c.indices.byteLength;
    } else if (c.op === 'createMaterial') {
      dv.setUint32(at, OP_MATERIAL, true);
      for (let i = 0; i < 4; i++) bytes[at + 8 + i] = c.baseColor[i];
      at += 12;
    } else {
      dv.setUint32(at, OP_RELEASE, true);
      dv.setUint32(at + 8, c.kind === 'mesh' ? 1 : 2, true);
      at += 12;
    }
  }
  return buf;
}

/** Mesh arrays in the result are views into `buf` (host byte order, little-endian on every supported host), not copies. */
export function decodeResources(buf: ArrayBuffer): DecodeResult<ResourceBatch> {
  if (buf.byteLength < HEADER_BYTES) return { ok: false, reason: 'truncated' };
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== RESOURCES_MAGIC) return { ok: false, reason: 'bad-magic' };
  const seq = dv.getUint32(4, true);
  const count = dv.getUint32(8, true);
  const commands: ResourceCommand[] = [];
  let at = HEADER_BYTES;
  const fail = { ok: false as const, reason: 'truncated' as const };
  for (let n = 0; n < count; n++) {
    if (at + 12 > buf.byteLength) return fail;
    const op = dv.getUint32(at, true);
    const id = dv.getUint32(at + 4, true);
    if (op === OP_MESH) {
      if (at + 16 > buf.byteLength) return fail;
      const v = dv.getUint32(at + 8, true);
      const i = dv.getUint32(at + 12, true);
      at += 16;
      const posBytes = v * 12;
      const idxBytes = i * 4;
      if (at + posBytes + idxBytes > buf.byteLength) return fail;
      const positions = new Float32Array(buf, at, v * 3);
      at += posBytes;
      const indices = new Uint32Array(buf, at, i);
      at += idxBytes;
      commands.push({ op: 'createMesh', id, positions, indices });
    } else if (op === OP_MATERIAL) {
      commands.push({
        op: 'createMaterial',
        id,
        baseColor: [dv.getUint8(at + 8), dv.getUint8(at + 9), dv.getUint8(at + 10), dv.getUint8(at + 11)],
      });
      at += 12;
    } else if (op === OP_RELEASE) {
      const kind = dv.getUint32(at + 8, true);
      if (kind !== 1 && kind !== 2) return { ok: false, reason: 'bad-kind' };
      commands.push({ op: 'release', kind: kind === 1 ? 'mesh' : 'material', id });
      at += 12;
    } else {
      return { ok: false, reason: 'bad-op' };
    }
  }
  if (at !== buf.byteLength) return { ok: false, reason: 'bad-length' };
  return { ok: true, value: { seq, commands } };
}
