import { describe, expect, it } from 'vitest';
import { FRAME_MAGIC, TEXTURE_ROLES, decodeFrame, encodeFrame, identity, ortho, type FrameRequest, type TextureRole } from '../src/index.ts';

const base = (): FrameRequest => ({
  frame: 12, tick: 34, alpha: 0.5,
  view: identity(), projection: ortho(-8, 8, -8, 8, 0, 16),
  viewport: { width: 256, height: 128 }, resetHistory: true,
});

describe('frame codec (PFR2)', () => {
  it('round-trips a frame without a draw list in 156 bytes', () => {
    const buf = encodeFrame(base());
    expect(buf.byteLength).toBe(156);
    const r = decodeFrame(buf);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.frame).toBe(12);
    expect(r.value.tick).toBe(34);
    expect(r.value.alpha).toBe(0.5);
    expect(r.value.viewport).toEqual({ width: 256, height: 128 });
    expect(r.value.resetHistory).toBe(true);
    expect(Array.from(r.value.view)).toEqual(Array.from(identity()));
    expect(Array.from(r.value.projection)).toEqual(Array.from(ortho(-8, 8, -8, 8, 0, 16)));
    expect('draw' in r.value).toBe(false);
    expect('debugRole' in r.value).toBe(false);
  });

  it('round-trips a draw list with a length that needs padding', () => {
    const f: FrameRequest = { ...base(), resetHistory: false, draw: { handles: new Uint32Array([5, 6, 7]), lods: new Uint8Array([0, 1, 2]) } };
    const buf = encodeFrame(f);
    expect(buf.byteLength).toBe(156 + 4 + 12 + 4);
    const r = decodeFrame(buf);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.resetHistory).toBe(false);
    expect(Array.from(r.value.draw?.handles ?? [])).toEqual([5, 6, 7]);
    expect(Array.from(r.value.draw?.lods ?? [])).toEqual([0, 1, 2]);
  });

  it('round-trips an empty draw list as present', () => {
    const f: FrameRequest = { ...base(), draw: { handles: new Uint32Array(0), lods: new Uint8Array(0) } };
    const r = decodeFrame(encodeFrame(f));
    expect(r.ok && r.value.draw?.handles.length).toBe(0);
  });

  it('carries every debug role in flag bits 2..4 as 1 + its index, beside the other flags', () => {
    TEXTURE_ROLES.forEach((role, i) => {
      const f: FrameRequest = { ...base(), debugRole: role, draw: { handles: Uint32Array.of(1), lods: Uint8Array.of(0) } };
      const buf = encodeFrame(f);
      expect(new DataView(buf).getUint32(16, true)).toBe(1 | 2 | ((i + 1) << 2));
      const r = decodeFrame(buf);
      expect(r.ok && r.value.debugRole).toBe(role);
      expect(r.ok && r.value.resetHistory && r.value.draw?.handles[0]).toBe(1);
    });
  });

  it('refuses to encode a debug role that is not one of TEXTURE_ROLES', () => {
    expect(() => encodeFrame({ ...base(), debugRole: 'albedo' as TextureRole })).toThrow(RangeError);
  });

  it('refuses to encode a viewport side that is not a u32: a fraction would be truncated and 2^32 + 64 would arrive as 64', () => {
    for (const bad of [64.5, 2 ** 32 + 64, 2 ** 32, -1, Number.NaN, Infinity]) {
      for (const viewport of [{ width: bad, height: 128 }, { width: 256, height: bad }]) {
        expect(() => encodeFrame({ ...base(), viewport }), `${viewport.width}x${viewport.height}`).toThrow(RangeError);
        // The message contains `viewport`, as the contract asks of a capture that is refused for its viewport.
        expect(() => encodeFrame({ ...base(), viewport })).toThrow(/^viewport .*each side must be an integer in 0\.\.4294967295/);
      }
    }
    // Before, DataView.setUint32 took them without a word: 64.5 arrived as 64, and 2^32 + 64 as 64 too.
    const dv = new DataView(new ArrayBuffer(4));
    dv.setUint32(0, 2 ** 32 + 64, true);
    expect(dv.getUint32(0, true)).toBe(64);
  });

  it('carries a side of 0 and one above any texture limit: the executor, which knows its limit, refuses those', () => {
    for (const viewport of [{ width: 0, height: 128 }, { width: 256, height: 2 ** 32 - 1 }, { width: 16_385, height: 1 }]) {
      const r = decodeFrame(encodeFrame({ ...base(), viewport }));
      expect(r.ok && r.value.viewport).toEqual(viewport);
    }
  });

  it('writes the PFR2 magic', () => {
    expect(Array.from(new Uint8Array(encodeFrame(base())).slice(0, 4))).toEqual([0x50, 0x46, 0x52, 0x32]);
    expect(FRAME_MAGIC).toBe(0x32524650);
  });

  it('refuses bad magic, truncation and wrong lengths', () => {
    const buf = encodeFrame({ ...base(), draw: { handles: new Uint32Array([1, 2]), lods: new Uint8Array(2) } });
    const bad = buf.slice(0);
    new DataView(bad).setUint32(0, 1, true);
    expect(decodeFrame(bad)).toEqual({ ok: false, reason: 'bad-magic' });
    expect(decodeFrame(buf.slice(0, 100))).toEqual({ ok: false, reason: 'truncated' });
    expect(decodeFrame(buf.slice(0, buf.byteLength - 4))).toEqual({ ok: false, reason: 'truncated' });
    const longer = new Uint8Array(buf.byteLength + 4);
    longer.set(new Uint8Array(buf));
    expect(decodeFrame(longer.buffer)).toEqual({ ok: false, reason: 'bad-length' });
    expect(decodeFrame(new Uint8Array(160).buffer).ok).toBe(false);
  });

  it('refuses a non-zero padding byte after the lods as bad-reserved', () => {
    const buf = encodeFrame({ ...base(), draw: { handles: Uint32Array.of(5, 6, 7), lods: Uint8Array.of(0, 1, 2) } });
    expect(decodeFrame(buf).ok).toBe(true);
    new Uint8Array(buf)[buf.byteLength - 1] = 0xab; // three lods pad to four bytes
    expect(decodeFrame(buf)).toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses an unknown flag bit or a role value above 5, whatever else the frame says', () => {
    for (const bits of [1 << 5, 1 << 8, 0x80000000, 6 << 2, 7 << 2]) {
      const buf = encodeFrame(base());
      const dv = new DataView(buf);
      dv.setUint32(16, dv.getUint32(16, true) | bits, true);
      expect(decodeFrame(buf)).toEqual({ ok: false, reason: 'bad-flags' });
    }
  });
});
