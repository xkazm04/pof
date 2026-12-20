import { describe, expect, it } from 'vitest';
import {
  BATCH_MAGIC, LITTLE_ENDIAN_HOST, assertLittleEndianHost, decodeBatch, defaultLights, defaultTints, emptyBatch, encodeBatch, encodeFrame, encodeResources,
  identity, type WorldChangeBatch,
} from '../src/index.ts';

const sample = (): WorldChangeBatch => {
  const b = emptyBatch(7);
  const m = (s: number) => Float32Array.from({ length: 16 }, (_, i) => s + i);
  b.create = {
    handles: Uint32Array.of(0x100001, 0x200002),
    entityIds: Uint32Array.of(11, 12),
    meshes: Uint32Array.of(3, 4),
    materials: Uint32Array.of(5, 6),
    parts: Uint32Array.of(0, 9),
    boundsRadii: Float32Array.of(1.5, 2.5),
    transforms: Float32Array.from([...m(0), ...m(100)]),
    tints: Uint8Array.of(255, 249, 238, 255, 1, 2, 3, 4),
    lights: Uint8Array.of(255, 200, 0, 7),
  };
  b.transform = { handles: Uint32Array.of(0x100001), transforms: m(50) };
  b.setAttributes = { handles: Uint32Array.of(0x100001, 0x200002, 0x400004), tints: Uint8Array.from({ length: 12 }, (_, i) => 10 + i), lights: Uint8Array.of(9, 8, 7, 6, 5, 4) };
  b.destroy = { handles: Uint32Array.of(0x300003) };
  return b;
};

/** Bytes of the sample: header, two creates (their lights padded from 4 to 4), one transform, three attribute entries (lights padded from 6 to 8), one destroy. */
const SAMPLE_BYTES = 24 + 2 * (6 * 4 + 64 + 4) + 4 + 1 * (4 + 64) + 3 * (4 + 4) + 8 + 1 * 4;

describe('world-change batch codec (PWC3)', () => {
  it('round-trips a batch through the binary codec: parts, tints, light samples and setAttributes included', () => {
    const b = sample();
    const buf = encodeBatch(b);
    expect(buf.byteLength).toBe(SAMPLE_BYTES);
    const r = decodeBatch(buf);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual(b);
      expect(r.value.create.handles.buffer).toBe(buf);
      expect(r.value.create.tints.buffer).toBe(buf);
      expect(r.value.setAttributes.lights.buffer).toBe(buf);
    }
  });
  it('writes the documented little-endian header and puts each section where the layout says', () => {
    const dv = new DataView(encodeBatch(sample()));
    // magic, revision, create count, transform count, setAttributes count, destroy count
    expect([0, 1, 2, 3, 4, 5].map((i) => dv.getUint32(i * 4, true))).toEqual([0x33435750, 7, 2, 1, 3, 1]);
    expect(BATCH_MAGIC).toBe(0x33435750); // bytes 'P','W','C','3'
    expect(dv.getUint32(24, true)).toBe(0x100001);
    const parts = 24 + 4 * 2 * 4; // after handles, entityIds, meshes, materials
    expect([dv.getUint32(parts, true), dv.getUint32(parts + 4, true)]).toEqual([0, 9]);
    expect(dv.getFloat32(parts + 8, true)).toBe(1.5); // then boundsRadii
    const tints = parts + 8 + 8 + 2 * 64; // then the transforms, then four tint bytes a row
    expect([0, 1, 2, 3, 4].map((i) => dv.getUint8(tints + i))).toEqual([255, 249, 238, 255, 1]);
    const lights = tints + 8; // then two light bytes a row: sun, sky
    expect([0, 1, 2, 3].map((i) => dv.getUint8(lights + i))).toEqual([255, 200, 0, 7]);
    const attributes = lights + 4 + 68; // after the transform section
    expect(dv.getUint32(attributes + 8, true)).toBe(0x400004);
    expect(dv.getUint8(attributes + 12)).toBe(10); // its tints
    expect(dv.getUint8(attributes + 24)).toBe(9); // its lights, six bytes padded to eight
    expect(dv.getUint32(attributes + 32, true)).toBe(0x300003); // the destroy section
  });
  it('encodes an empty batch as the bare header, and its attribute section is empty', () => {
    const b = emptyBatch(1);
    expect(encodeBatch(b).byteLength).toBe(24);
    expect([b.setAttributes.handles.length, b.setAttributes.tints.length, b.setAttributes.lights.length, b.create.tints.length, b.create.lights.length]).toEqual([0, 0, 0, 0, 0]);
  });
  it('gives the default attributes of n rows: white tints and light samples of 255', () => {
    expect(Array.from(defaultTints(2))).toEqual([255, 255, 255, 255, 255, 255, 255, 255]);
    expect(Array.from(defaultLights(3))).toEqual([255, 255, 255, 255, 255, 255]);
  });
  it('refuses bad magic, a version 2 buffer, a truncated buffer and a length that disagrees with the counts', () => {
    expect(decodeBatch(new ArrayBuffer(8))).toEqual({ ok: false, reason: 'truncated' });
    const buf = encodeBatch(sample());
    const flipped = buf.slice(0);
    new Uint8Array(flipped)[0] ^= 0xff;
    expect(decodeBatch(flipped)).toEqual({ ok: false, reason: 'bad-magic' });
    const v2 = buf.slice(0);
    new DataView(v2).setUint32(0, 0x32435750, true); // a PWC2 buffer is not this layout
    expect(decodeBatch(v2)).toEqual({ ok: false, reason: 'bad-version', detail: 'this buffer is PWC2 (boundary version 2); this decoder reads PWC3 (boundary version 3)' });
    const v1 = buf.slice(0);
    new DataView(v1).setUint32(0, 0x31435750, true);
    expect(decodeBatch(v1)).toMatchObject({ reason: 'bad-version', detail: expect.stringContaining('PWC1 (boundary version 1)') });
    // Another layout's magic, or a version that is no digit, is not this layout at any version.
    const other = buf.slice(0);
    new DataView(other).setUint32(0, 0x33524650, true); // 'PFR3'
    expect(decodeBatch(other)).toEqual({ ok: false, reason: 'bad-magic' });
    const letter = buf.slice(0);
    new DataView(letter).setUint32(0, 0x41435750, true); // 'PWCA'
    expect(decodeBatch(letter)).toEqual({ ok: false, reason: 'bad-magic' });
    expect(decodeBatch(buf.slice(0, buf.byteLength - 4))).toEqual({ ok: false, reason: 'bad-length' });
    const huge = buf.slice(0);
    new DataView(huge).setUint32(16, 0xffffffff, true); // a setAttributes count the buffer cannot hold
    expect(decodeBatch(huge)).toEqual({ ok: false, reason: 'bad-length' });
  });
  it('refuses a non-zero padding byte after either light section as bad-reserved', () => {
    const b = sample();
    b.create.handles = Uint32Array.of(1);
    for (const k of ['entityIds', 'meshes', 'materials', 'parts'] as const) b.create[k] = Uint32Array.of(1);
    b.create.boundsRadii = Float32Array.of(1);
    b.create.transforms = new Float32Array(16);
    b.create.tints = defaultTints(1);
    b.create.lights = defaultLights(1); // two bytes, padded to four
    const buf = encodeBatch(b);
    expect(decodeBatch(buf).ok).toBe(true);
    const createPad = 24 + 6 * 4 + 64 + 4 + 2;
    const dirty = buf.slice(0);
    new Uint8Array(dirty)[createPad] = 1;
    expect(decodeBatch(dirty)).toEqual({ ok: false, reason: 'bad-reserved' });
    const attributePad = buf.byteLength - 4 - 1; // the last padding byte of the six attribute lights, before the destroy handle
    const dirty2 = buf.slice(0);
    new Uint8Array(dirty2)[attributePad] = 1;
    expect(decodeBatch(dirty2)).toEqual({ ok: false, reason: 'bad-reserved' });
  });
  it('the host check fails on a big-endian host and passes on a little-endian one; every encoder takes the flag', () => {
    expect(() => assertLittleEndianHost(false)).toThrow(new RangeError('the render boundary encodings are little-endian; this host is big-endian'));
    expect(() => assertLittleEndianHost(true)).not.toThrow();
    expect(() => encodeBatch(sample(), false)).toThrow(/big-endian/);
    expect(() => encodeResources({ seq: 1, commands: [] }, false)).toThrow(/big-endian/);
    const f = { frame: 1, tick: 1, alpha: 0, view: identity(), projection: identity(), viewport: { width: 1, height: 1 }, resetHistory: false };
    expect(() => encodeFrame(f, false)).toThrow(/big-endian/);
    expect(encodeBatch(sample(), true).byteLength).toBeGreaterThan(24);
    // The machines this runs on are little-endian, and the default is the real host.
    expect(LITTLE_ENDIAN_HOST).toBe(true);
    expect(() => assertLittleEndianHost()).not.toThrow();
  });
  it('refuses to encode arrays that disagree with their entry count: every create column and both attribute columns', () => {
    const b = sample();
    b.create.meshes = new Uint32Array(1);
    expect(() => encodeBatch(b)).toThrow(RangeError);
    const p = sample();
    p.create.parts = new Uint32Array(3);
    expect(() => encodeBatch(p)).toThrow(RangeError);
    for (const edit of [
      (x: WorldChangeBatch) => { x.create.tints = new Uint8Array(7); },
      (x: WorldChangeBatch) => { x.create.lights = new Uint8Array(3); },
      (x: WorldChangeBatch) => { x.setAttributes.tints = new Uint8Array(8); },
      (x: WorldChangeBatch) => { x.setAttributes.lights = new Uint8Array(5); },
    ]) {
      const x = sample();
      edit(x);
      expect(() => encodeBatch(x)).toThrow(new RangeError('world-change batch arrays disagree with their entry counts'));
    }
  });
});
