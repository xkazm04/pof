import { describe, expect, it } from 'vitest';
import { LITTLE_ENDIAN_HOST, assertLittleEndianHost, decodeBatch, emptyBatch, encodeBatch, type WorldChangeBatch } from '../src/index.ts';

const sample = (): WorldChangeBatch => {
  const b = emptyBatch(7);
  const m = (s: number) => Float32Array.from({ length: 16 }, (_, i) => s + i);
  b.create = {
    handles: Uint32Array.of(0x100001, 0x200002),
    entityIds: Uint32Array.of(11, 12),
    meshes: Uint32Array.of(3, 4),
    materials: Uint32Array.of(5, 6),
    boundsRadii: Float32Array.of(1.5, 2.5),
    transforms: Float32Array.from([...m(0), ...m(100)]),
  };
  b.transform = { handles: Uint32Array.of(0x100001), transforms: m(50) };
  b.destroy = { handles: Uint32Array.of(0x300003) };
  return b;
};

describe('world-change batch codec', () => {
  it('round-trips a batch through the binary codec', () => {
    const b = sample();
    const buf = encodeBatch(b);
    expect(buf.byteLength).toBe(24 + 2 * (5 * 4 + 64) + 1 * (4 + 64) + 1 * 4);
    const r = decodeBatch(buf);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual(b);
      expect(r.value.create.handles.buffer).toBe(buf);
    }
  });
  it('writes the documented little-endian header', () => {
    const dv = new DataView(encodeBatch(sample()));
    expect([0, 1, 2, 3, 4, 5].map((i) => dv.getUint32(i * 4, true))).toEqual([0x31435750, 7, 2, 1, 1, 0]);
    expect(dv.getUint32(24, true)).toBe(0x100001);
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
    expect(decodeBatch(buf.slice(0, buf.byteLength - 4))).toEqual({ ok: false, reason: 'bad-length' });
  });
  it('refuses a non-zero reserved header word', () => {
    const buf = encodeBatch(sample());
    new DataView(buf).setUint32(20, 1, true);
    expect(decodeBatch(buf)).toEqual({ ok: false, reason: 'bad-reserved' });
  });
  it('runs on a little-endian host, which every encoder requires', () => {
    expect(LITTLE_ENDIAN_HOST).toBe(true);
    expect(() => assertLittleEndianHost()).not.toThrow();
  });
  it('refuses to encode arrays that disagree with the entry count', () => {
    const b = sample();
    b.create.meshes = new Uint32Array(1);
    expect(() => encodeBatch(b)).toThrow(RangeError);
  });
});
