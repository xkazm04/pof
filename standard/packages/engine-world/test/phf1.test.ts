import { describe, expect, it } from 'vitest';
import { decodePhf1, encodePhf1, heightAt, heightfieldTriangles, PHF1_MAGIC } from '../src/index.ts';

function field(samples = 5) {
  const heights = new Uint16Array(samples * samples);
  [0, 1, 32767, 65535].forEach((v, i) => { heights[i] = v; });
  return { samples, spacing: 2, heightMin: -10, heightMax: 90, heights };
}

describe('PHF1', () => {
  it('round trips exactly and pads to 4 bytes', () => {
    const f = field();
    const bytes = encodePhf1(f);
    expect(bytes.length).toBe(24 + 52);
    const r = decodePhf1(bytes);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual(f);
      expect(heightAt(r.value, 3, 0)).toBe(90);
      expect(heightAt(r.value, 0, 0)).toBe(-10);
    }
  });

  const reason = (b: Uint8Array) => { const r = decodePhf1(b); return r.ok ? 'ok' : r.reason; };
  it('refuses bad blobs with a named reason', () => {
    const good = encodePhf1(field());
    const mut = (f: (dv: DataView) => void) => { const b = good.slice(); f(new DataView(b.buffer)); return b; };
    expect(reason(mut((dv) => dv.setUint32(0, 0, true)))).toBe('bad-magic');
    expect(reason(good.subarray(0, good.length - 1))).toBe('truncated');
    expect(reason(good.subarray(0, 10))).toBe('truncated');
    expect(reason(mut((dv) => dv.setUint32(20, 1, true)))).toBe('bad-reserved');
    expect(reason(mut((dv) => dv.setUint32(4, 1026, true)))).toBe('too-large');
    expect(reason(new Uint8Array([...good, 0, 0, 0, 0]))).toBe('bad-length');
    expect(reason(mut((dv) => dv.setUint32(4, 1, true)))).toBe('bad-value');
    expect(reason(mut((dv) => dv.setFloat32(8, 0, true)))).toBe('bad-value');
    expect(reason(mut((dv) => dv.setFloat32(12, 90, true)))).toBe('bad-value');
    expect(reason(mut((dv) => dv.setFloat32(16, NaN, true)))).toBe('bad-value');
    expect(reason(mut((dv) => { dv.setUint32(0, PHF1_MAGIC, true); dv.setUint8(good.length - 1, 1); }))).toBe('bad-reserved');
  });

  it('orders triangles the one way', () => {
    expect([...heightfieldTriangles(3, 1)]).toEqual([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 7, 4, 7, 5, 5, 7, 8]);
    expect([...heightfieldTriangles(5, 2)]).toEqual([0, 10, 2, 2, 10, 12, 2, 12, 4, 4, 12, 14, 10, 20, 12, 12, 20, 22, 12, 22, 14, 14, 22, 24]);
    expect(() => heightfieldTriangles(5, 3)).toThrow(RangeError);
  });
});

describe('PHF1 with a large maxSamples', () => {
  it('does not wrap the padded size at 32 bits', () => {
    const b = encodePhf1(field()).slice(0, 24);
    new DataView(b.buffer).setUint32(4, 46341, true); // 46341^2 * 2 wraps a 32-bit pad
    const r = decodePhf1(b, { maxVertices: 1, maxIndices: 1, maxSamples: 100000, maxBytes: 1e12 });
    expect(r.ok ? 'ok' : r.reason).toBe('truncated');
  });
});
