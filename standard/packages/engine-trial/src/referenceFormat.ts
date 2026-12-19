/**
 * The byte layouts of a CPU reference (Task 11), pure and browser-safe so the world frame can read references and
 * hash draw lists itself (ruling 8 of Task 15: the comparison happens in the frame). `references.ts` writes with the
 * same functions, so a layout cannot drift between the writer in Node and the reader in a page.
 *
 *  - A reference `.bin`: the capture's entity ids (u32 little-endian, row 0 first) followed by its depth (f32
 *    little-endian).
 *  - A draw list: (entity id u32, LOD u32) little-endian pairs in list order; handles are not part of it. Its sha256
 *    is an entry's `drawHash`.
 */
import type { Capture, FrameRequest } from '@pof-std/engine-render3d';
import type { RuntimeTrace } from '@pof-std/engine-stream';

/** The `.bin` layout: entity ids as u32 then depth as f32, both little-endian, row 0 first. */
export function encodeReference(c: Pick<Capture, 'width' | 'height' | 'entityIds' | 'depth'>): Uint8Array {
  const n = c.width * c.height;
  const out = new Uint8Array(n * 8);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < n; i++) dv.setUint32(i * 4, c.entityIds[i], true);
  for (let i = 0; i < n; i++) dv.setFloat32(n * 4 + i * 4, c.depth[i], true);
  return out;
}

/** Reads a `.bin` back; throws when its length does not fit the size. */
export function readReference(bytes: Uint8Array, size: { width: number; height: number }): Pick<Capture, 'width' | 'height' | 'entityIds' | 'depth'> {
  const n = size.width * size.height;
  if (bytes.length !== n * 8) throw new RangeError(`a ${size.width}x${size.height} reference is ${n * 8} bytes, got ${bytes.length}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entityIds = new Uint32Array(n);
  const depth = new Float32Array(n);
  for (let i = 0; i < n; i++) entityIds[i] = dv.getUint32(i * 4, true);
  for (let i = 0; i < n; i++) depth[i] = dv.getFloat32(n * 4 + i * 4, true);
  return { width: size.width, height: size.height, entityIds, depth };
}

/** The draw list as (entity id, LOD) u32 little-endian pairs in list order, the bytes whose sha256 is `drawHash`. */
export function drawListBytes(frame: FrameRequest, trace: RuntimeTrace): Uint8Array {
  const draw = frame.draw;
  if (!draw) throw new Error('drawHash: the frame has no locked draw list');
  const entity = new Map(trace.instances.map((i) => [i.handle, i.entity]));
  const out = new Uint8Array(draw.handles.length * 8);
  const dv = new DataView(out.buffer);
  draw.handles.forEach((h, k) => {
    const e = entity.get(h);
    if (e === undefined) throw new Error(`drawHash: listed handle ${h} is not a live instance`);
    dv.setUint32(k * 8, e, true);
    dv.setUint32(k * 8 + 4, draw.lods[k], true);
  });
  return out;
}
