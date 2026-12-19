import { describe, expect, it } from 'vitest';
import { BATCH_MAGIC, LITTLE_ENDIAN_HOST, assertLittleEndianHost, decodeBatch, emptyBatch, encodeBatch, encodeFrame, encodeResources, identity, type WorldChangeBatch } from '../src/index.ts';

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
  };
  b.transform = { handles: Uint32Array.of(0x100001), transforms: m(50) };
  b.destroy = { handles: Uint32Array.of(0x300003) };
  return b;
};

describe('world-change batch codec (PWC2)', () => {
  it('round-trips a batch, parts included, through the binary codec', () => {
    const b = sample();
    const buf = encodeBatch(b);
    expect(buf.byteLength).toBe(24 + 2 * (6 * 4 + 64) + 1 * (4 + 64) + 1 * 4);
    const r = decodeBatch(buf);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual(b);
      expect(r.value.create.handles.buffer).toBe(buf);
    }
  });
  it('writes the documented little-endian header and puts create.parts after create.materials', () => {
    const dv = new DataView(encodeBatch(sample()));
    expect([0, 1, 2, 3, 4, 5].map((i) => dv.getUint32(i * 4, true))).toEqual([0x32435750, 7, 2, 1, 1, 0]);
    expect(BATCH_MAGIC).toBe(0x32435750); // bytes 'P','W','C','2'
    expect(dv.getUint32(24, true)).toBe(0x100001);
    const parts = 24 + 4 * 2 * 4; // after handles, entityIds, meshes, materials
    expect([dv.getUint32(parts, true), dv.getUint32(parts + 4, true)]).toEqual([0, 9]);
    expect(dv.getFloat32(parts + 8, true)).toBe(1.5); // then boundsRadii
  });
  it('encodes an empty batch as the bare header', () => {
    expect(encodeBatch(emptyBatch(1)).byteLength).toBe(24);
  });
  it('refuses bad magic, a truncated buffer and a length that disagrees with the counts', () => {
    expect(decodeBatch(new ArrayBuffer(8))).toEqual({ ok: false, reason: 'truncated' });
    const buf = encodeBatch(sample());
    const flipped = buf.slice(0);
    new Uint8Array(flipped)[0] ^= 0xff;
    expect(decodeBatch(flipped)).toEqual({ ok: false, reason: 'bad-magic' });
    const v1 = buf.slice(0);
    new DataView(v1).setUint32(0, 0x31435750, true); // a PWC1 buffer is not this layout
    expect(decodeBatch(v1)).toEqual({ ok: false, reason: 'bad-magic' });
    expect(decodeBatch(buf.slice(0, buf.byteLength - 4))).toEqual({ ok: false, reason: 'bad-length' });
  });
  it('refuses a non-zero reserved header word', () => {
    const buf = encodeBatch(sample());
    new DataView(buf).setUint32(20, 1, true);
    expect(decodeBatch(buf)).toEqual({ ok: false, reason: 'bad-reserved' });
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
  it('refuses to encode arrays that disagree with the entry count, parts included', () => {
    const b = sample();
    b.create.meshes = new Uint32Array(1);
    expect(() => encodeBatch(b)).toThrow(RangeError);
    const p = sample();
    p.create.parts = new Uint32Array(3);
    expect(() => encodeBatch(p)).toThrow(RangeError);
  });
});
