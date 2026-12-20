import { describe, expect, it } from 'vitest';
import { LOOKS, lookHash } from '@pof-std/engine-materials';
import {
  DEBUG_KINDS, FRAME_MAGIC, MATERIAL_TIME_PERIOD_TICKS, ROW_PART, TEXTURE_ROLES, decodeFrame, encodeFrame, identity, materialTime, ortho,
  type DebugOutput, type FrameLighting, type FrameRequest, type FrameShadow, type TextureRole,
} from '../src/index.ts';

const base = (): FrameRequest => ({
  frame: 12, tick: 34, alpha: 0.5,
  view: identity(), projection: ortho(-8, 8, -8, 8, 0, 16),
  viewport: { width: 256, height: 128 }, resetHistory: true,
});

/** Values a float32 holds exactly, so a round trip compares with toEqual. */
const lighting = (): FrameLighting => ({
  look: 'stylised-v1', lookHash: lookHash(LOOKS['stylised-v1']),
  sunDirection: [0, 0.6, 0.8], sunRadiance: [3, 2.5, 2], skyZenith: [0.25, 0.5, 1], skyHorizon: [0.75, 1, 1.25], ground: [0.5, 0.25, 0.125],
  fogDensity: 0.0078125, fogHeightFalloff: 0.00390625, exposure: 0.25,
});

const shadow = (): FrameShadow => ({
  viewProjection: ortho(-32, 32, -32, 32, 1, 200), mapSize: 1024, texelWorld: 0.0625, depthBias: 0.125, normalBias: 0.03125, fadeStart: 0.75,
  draw: { handles: Uint32Array.of(9, 8, 7), lods: Uint8Array.of(0, 1, 2), parts: Uint16Array.of(ROW_PART, 1, 0) },
});

const FIXED = 160;
const LIGHTING = 92;
const SHADOW_FIXED = 88;

describe('frame codec (PFR3)', () => {
  it('round-trips a frame with no optional part in 160 bytes', () => {
    const buf = encodeFrame(base());
    expect(buf.byteLength).toBe(FIXED);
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
    for (const key of ['draw', 'lighting', 'shadow', 'debugOutput']) expect(key in r.value, key).toBe(false);
  });

  it('writes the PFR3 magic, and puts the view at byte 32 and the projection at byte 96', () => {
    const buf = encodeFrame(base());
    expect(Array.from(new Uint8Array(buf).slice(0, 4))).toEqual([0x50, 0x46, 0x52, 0x33]);
    expect(FRAME_MAGIC).toBe(0x33524650);
    const dv = new DataView(buf);
    expect([dv.getUint32(4, true), dv.getUint32(8, true), dv.getFloat32(12, true), dv.getUint32(20, true), dv.getUint32(24, true), dv.getFloat32(28, true)]).toEqual([12, 34, 0.5, 256, 128, 0]);
    expect(dv.getFloat32(32, true)).toBe(1); // view[0]
    expect(dv.getFloat32(96, true)).toBe(0.125); // projection[0] = 2 / 16
  });

  it('round-trips a draw list with a length that needs padding', () => {
    const f: FrameRequest = { ...base(), resetHistory: false, draw: { handles: new Uint32Array([5, 6, 7]), lods: new Uint8Array([0, 1, 2]) } };
    const buf = encodeFrame(f);
    expect(buf.byteLength).toBe(FIXED + 4 + 12 + 4);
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

  it('round-trips the lighting block in 92 bytes: the look id as 16 ASCII bytes, its hash, then eighteen floats', () => {
    const f: FrameRequest = { ...base(), lighting: lighting() };
    const buf = encodeFrame(f);
    expect(buf.byteLength).toBe(FIXED + LIGHTING);
    const dv = new DataView(buf);
    expect(dv.getUint32(16, true)).toBe(1 | 4); // resetHistory, has lighting
    expect(new TextDecoder().decode(new Uint8Array(buf, FIXED, 16))).toBe('stylised-v1\0\0\0\0\0');
    expect(dv.getUint32(FIXED + 16, true)).toBe(lookHash(LOOKS['stylised-v1']));
    expect(dv.getFloat32(FIXED + 20 + 4, true)).toBeCloseTo(0.6, 6); // sunDirection.y
    expect(dv.getFloat32(FIXED + 20 + 17 * 4, true)).toBe(0.25); // exposure, the last float
    const r = decodeFrame(buf);
    expect(r.ok && r.value.lighting).toEqual({ ...lighting(), sunDirection: [0, Math.fround(0.6), Math.fround(0.8)] });
  });

  it('carries a look id it does not know, and a hash that is any u32: the rule refuses them, not the codec', () => {
    const f: FrameRequest = { ...base(), lighting: { ...lighting(), look: 'no-such-look-v9' as FrameLighting['look'], lookHash: 0xffffffff } };
    const r = decodeFrame(encodeFrame(f));
    expect(r.ok && [r.value.lighting?.look, r.value.lighting?.lookHash]).toEqual(['no-such-look-v9', 0xffffffff]);
    const sixteen = decodeFrame(encodeFrame({ ...base(), lighting: { ...lighting(), look: 'abcdefghijklmnop' as FrameLighting['look'] } }));
    expect(sixteen.ok && sixteen.value.lighting?.look).toBe('abcdefghijklmnop');
  });

  it('refuses to encode a look id the 16-byte field cannot carry, or a hash that is not a u32', () => {
    for (const look of ['', 'seventeen-letters!', 'caf\u00e9', 'two words', 'tab\tbed']) {
      expect(() => encodeFrame({ ...base(), lighting: { ...lighting(), look: look as FrameLighting['look'] } }), look).toThrow(/^lighting\.look must be 1 to 16 printable ASCII characters/);
    }
    for (const hash of [-1, 2 ** 32, 1.5, Number.NaN]) {
      expect(() => encodeFrame({ ...base(), lighting: { ...lighting(), lookHash: hash } }), String(hash)).toThrow(/^lighting\.lookHash must be an integer in 0\.\.4294967295/);
    }
    expect(() => encodeFrame({ ...base(), lighting: { ...lighting(), ground: [1, 2] as unknown as FrameLighting['ground'] } })).toThrow(/^lighting\.ground must have 3 numbers/);
  });

  it('round-trips the shadow block: projection, map size, four floats, then the caster list with its parts and lods padded', () => {
    const f: FrameRequest = { ...base(), lighting: lighting(), shadow: shadow() };
    const buf = encodeFrame(f);
    // three casters: handles 12 bytes, parts 6 padded to 8, lods 3 padded to 4
    expect(buf.byteLength).toBe(FIXED + LIGHTING + SHADOW_FIXED + 12 + 8 + 4);
    const at = FIXED + LIGHTING;
    const dv = new DataView(buf);
    expect(dv.getUint32(16, true)).toBe(1 | 4 | 8);
    expect(dv.getFloat32(at, true)).toBe(0.03125); // viewProjection[0] = 2 / 64
    expect(dv.getUint32(at + 64, true)).toBe(1024);
    expect([0, 1, 2, 3].map((i) => dv.getFloat32(at + 68 + i * 4, true))).toEqual([0.0625, 0.125, 0.03125, 0.75]); // texelWorld, depthBias, normalBias, fadeStart
    expect(dv.getUint32(at + 84, true)).toBe(3);
    expect(dv.getUint32(at + 88, true)).toBe(9);
    expect(dv.getUint16(at + 88 + 12, true)).toBe(0xffff); // the row's own part
    const r = decodeFrame(buf);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.shadow).toEqual(shadow());
    expect(r.value.shadow!.draw.handles.buffer).toBe(buf);
    expect(ROW_PART).toBe(0xffff);
  });

  it('round-trips every part together, the sections in the order draw list, lighting, shadow', () => {
    const f: FrameRequest = { ...base(), draw: { handles: Uint32Array.of(1, 2), lods: Uint8Array.of(3, 4) }, lighting: lighting(), shadow: shadow(), debugOutput: { kind: 'radiance', max: 4 } };
    const buf = encodeFrame(f);
    expect(buf.byteLength).toBe(FIXED + (4 + 8 + 4) + LIGHTING + SHADOW_FIXED + 24);
    expect(new TextDecoder().decode(new Uint8Array(buf, FIXED + 16, 11))).toBe('stylised-v1');
    const r = decodeFrame(buf);
    expect(r.ok && r.value.debugOutput).toEqual({ kind: 'radiance', max: 4 });
    expect(r.ok && Array.from(r.value.draw!.lods)).toEqual([3, 4]);
    expect(r.ok && r.value.shadow!.mapSize).toBe(1024);
  });

  it('carries a shadow block without a lighting block: the rule refuses it, not the codec', () => {
    const r = decodeFrame(encodeFrame({ ...base(), shadow: shadow() }));
    expect(r.ok && r.value.lighting).toBeUndefined();
    expect(r.ok && r.value.shadow?.fadeStart).toBe(0.75);
  });

  it('carries every debug output in flag bits 4..7: 1 to 5 a texture role, then normal, visibility, ambient, roughness, radiance', () => {
    const outputs: DebugOutput[] = [
      ...TEXTURE_ROLES.map((role): DebugOutput => ({ kind: 'role', role })),
      { kind: 'normal' }, { kind: 'visibility' }, { kind: 'ambient' }, { kind: 'roughness' }, { kind: 'radiance', max: 2.5 },
    ];
    outputs.forEach((debugOutput, i) => {
      const f: FrameRequest = { ...base(), debugOutput, draw: { handles: Uint32Array.of(1), lods: Uint8Array.of(0) } };
      const buf = encodeFrame(f);
      const dv = new DataView(buf);
      expect(dv.getUint32(16, true)).toBe(1 | 2 | ((i + 1) << 4));
      expect(dv.getFloat32(28, true)).toBe(debugOutput.kind === 'radiance' ? 2.5 : 0);
      const r = decodeFrame(buf);
      expect(r.ok && r.value.debugOutput).toEqual(debugOutput);
      expect(r.ok && r.value.resetHistory && r.value.draw?.handles[0]).toBe(1);
    });
    expect(DEBUG_KINDS).toEqual(['role', 'normal', 'visibility', 'ambient', 'roughness', 'radiance']);
  });

  it('refuses to encode a debug output it has no code for', () => {
    expect(() => encodeFrame({ ...base(), debugOutput: { kind: 'role', role: 'albedo' as TextureRole } })).toThrow(RangeError);
    expect(() => encodeFrame({ ...base(), debugOutput: { kind: 'depth' } as unknown as DebugOutput })).toThrow(/^debugOutput\.kind must be one of role, normal/);
  });

  it('refuses to encode a viewport side that is not a u32: a fraction would be truncated and 2^32 + 64 would arrive as 64', () => {
    for (const bad of [64.5, 2 ** 32 + 64, 2 ** 32, -1, Number.NaN, Infinity]) {
      for (const viewport of [{ width: bad, height: 128 }, { width: 256, height: bad }]) {
        expect(() => encodeFrame({ ...base(), viewport }), `${viewport.width}x${viewport.height}`).toThrow(RangeError);
        // The message contains `viewport`, as the contract asks of a capture that is refused for its viewport.
        expect(() => encodeFrame({ ...base(), viewport })).toThrow(/^viewport .*each side must be an integer in 0\.\.4294967295/);
      }
    }
  });

  it('refuses to encode a frame number or a tick that is not a u32, or an alpha outside 0..1: the binary would carry another value than a TypeScript executor reads', () => {
    for (const bad of [-1, 1.5, 2 ** 32, Number.NaN, Infinity]) {
      expect(() => encodeFrame({ ...base(), frame: bad }), String(bad)).toThrow(new RangeError('frame must be an integer in 0..4294967295'));
      expect(() => encodeFrame({ ...base(), tick: bad }), String(bad)).toThrow(new RangeError('tick must be an integer in 0..4294967295'));
    }
    for (const bad of [-0.01, 1.01, Number.NaN, Infinity]) {
      expect(() => encodeFrame({ ...base(), alpha: bad }), String(bad)).toThrow(new RangeError('alpha must be a finite number in 0..1'));
    }
    for (const fine of [0, 1, 0.5]) expect(decodeFrame(encodeFrame({ ...base(), alpha: fine, frame: 2 ** 32 - 1, tick: 0 })).ok).toBe(true);
  });

  it('refuses to encode a shadow the layout cannot carry: a map size that is not a u32, a projection of another length, caster arrays that disagree', () => {
    for (const mapSize of [-1, 2 ** 32, 512.5]) {
      expect(() => encodeFrame({ ...base(), lighting: lighting(), shadow: { ...shadow(), mapSize } })).toThrow(/^shadow\.mapSize must be an integer in 0\.\.4294967295/);
    }
    expect(() => encodeFrame({ ...base(), lighting: lighting(), shadow: { ...shadow(), viewProjection: new Float32Array(15) } })).toThrow(/^shadow\.viewProjection must have 16 entries/);
    const s = shadow();
    for (const draw of [
      { ...s.draw, lods: new Uint8Array(2) },
      { ...s.draw, parts: new Uint16Array(4) },
    ]) {
      expect(() => encodeFrame({ ...base(), lighting: lighting(), shadow: { ...s, draw } })).toThrow(new RangeError('shadow caster list handles, lods and parts disagree'));
    }
    expect(() => encodeFrame({ ...base(), draw: { handles: new Uint32Array(2), lods: new Uint8Array(1) } })).toThrow(new RangeError('draw list handles and lods disagree'));
  });

  it('carries a side of 0 and one above any texture limit: the executor, which knows its limit, refuses those', () => {
    for (const viewport of [{ width: 0, height: 128 }, { width: 256, height: 2 ** 32 - 1 }, { width: 16_385, height: 1 }]) {
      const r = decodeFrame(encodeFrame({ ...base(), viewport }));
      expect(r.ok && r.value.viewport).toEqual(viewport);
    }
  });

  it('refuses a version 2 frame, bad magic, truncation at every length and trailing bytes', () => {
    const buf = encodeFrame({ ...base(), draw: { handles: new Uint32Array([1, 2]), lods: new Uint8Array(2) }, lighting: lighting(), shadow: shadow() });
    const bad = buf.slice(0);
    new DataView(bad).setUint32(0, 1, true);
    expect(decodeFrame(bad)).toEqual({ ok: false, reason: 'bad-magic' });
    const v2 = buf.slice(0);
    new DataView(v2).setUint32(0, 0x32524650, true); // 'PFR2'
    expect(decodeFrame(v2)).toEqual({ ok: false, reason: 'bad-version', detail: 'this buffer is PFR2 (boundary version 2); this decoder reads PFR3 (boundary version 3)' });
    for (let n = 0; n < buf.byteLength; n++) expect(decodeFrame(buf.slice(0, n)), `cut at ${n}`).toEqual({ ok: false, reason: 'truncated' });
    const longer = new Uint8Array(buf.byteLength + 4);
    longer.set(new Uint8Array(buf));
    expect(decodeFrame(longer.buffer)).toEqual({ ok: false, reason: 'bad-length' });
    const plain = new Uint8Array(FIXED + 4);
    plain.set(new Uint8Array(encodeFrame(base())));
    expect(decodeFrame(plain.buffer)).toEqual({ ok: false, reason: 'bad-length' });
  });

  it('refuses a caster or draw count the buffer cannot hold as truncated, before any loop', () => {
    const drawn = encodeFrame({ ...base(), draw: { handles: Uint32Array.of(1), lods: Uint8Array.of(0) } });
    new DataView(drawn).setUint32(FIXED, 0xffffffff, true);
    expect(decodeFrame(drawn)).toEqual({ ok: false, reason: 'truncated' });
    const cast = encodeFrame({ ...base(), lighting: lighting(), shadow: shadow() });
    new DataView(cast).setUint32(FIXED + LIGHTING + 84, 0xffffffff, true);
    expect(decodeFrame(cast)).toEqual({ ok: false, reason: 'truncated' });
  });

  it('refuses a non-zero padding byte after the lods, the caster parts or the caster lods as bad-reserved', () => {
    const drawn = encodeFrame({ ...base(), draw: { handles: Uint32Array.of(5, 6, 7), lods: Uint8Array.of(0, 1, 2) } });
    expect(decodeFrame(drawn).ok).toBe(true);
    new Uint8Array(drawn)[drawn.byteLength - 1] = 0xab; // three lods pad to four bytes
    expect(decodeFrame(drawn)).toEqual({ ok: false, reason: 'bad-reserved' });
    const cast = (): ArrayBuffer => encodeFrame({ ...base(), lighting: lighting(), shadow: shadow() });
    const lods = cast();
    new Uint8Array(lods)[lods.byteLength - 1] = 1; // three caster lods pad to four bytes
    expect(decodeFrame(lods)).toEqual({ ok: false, reason: 'bad-reserved' });
    const parts = cast();
    new Uint8Array(parts)[parts.byteLength - 4 - 1] = 1; // three caster parts (six bytes) pad to eight
    expect(decodeFrame(parts)).toEqual({ ok: false, reason: 'bad-reserved' });
  });

  it('refuses an unknown flag bit or a debug code above 10, whatever else the frame says', () => {
    for (const bits of [1 << 8, 1 << 20, 0x80000000, 11 << 4, 15 << 4]) {
      const buf = encodeFrame(base());
      const dv = new DataView(buf);
      dv.setUint32(16, dv.getUint32(16, true) | bits, true);
      expect(decodeFrame(buf), String(bits)).toEqual({ ok: false, reason: 'bad-flags' });
    }
  });

  it('refuses a radiance range on a frame whose debug output is not radiance as bad-reserved', () => {
    for (const debugOutput of [undefined, { kind: 'normal' } as DebugOutput]) {
      const buf = encodeFrame({ ...base(), ...(debugOutput ? { debugOutput } : {}) });
      new DataView(buf).setFloat32(28, 2, true);
      expect(decodeFrame(buf)).toEqual({ ok: false, reason: 'bad-reserved' });
    }
  });

  it('refuses a look id field that is empty, holds a byte outside printable ASCII, or goes on after its first zero, as bad-look', () => {
    const lit = (): ArrayBuffer => encodeFrame({ ...base(), lighting: lighting() });
    const empty = lit();
    new Uint8Array(empty).fill(0, FIXED, FIXED + 16);
    expect(decodeFrame(empty)).toEqual({ ok: false, reason: 'bad-look' });
    for (const byte of [0x20, 0x7f, 0x09, 0xe9]) {
      const buf = lit();
      new Uint8Array(buf)[FIXED + 2] = byte;
      expect(decodeFrame(buf), String(byte)).toEqual({ ok: false, reason: 'bad-look' });
    }
    const tail = lit();
    new Uint8Array(tail)[FIXED + 15] = 0x61; // 'stylised-v1', zeros, then a letter
    expect(decodeFrame(tail)).toEqual({ ok: false, reason: 'bad-look' });
  });
});

describe('material time', () => {
  it('is seconds of a 3,600-tick period at 60 ticks a second: ((tick mod 3600) + alpha) mod 3600, over 60', () => {
    expect(MATERIAL_TIME_PERIOD_TICKS).toBe(3600);
    expect(materialTime(0, 0)).toBe(0);
    expect(materialTime(90, 0)).toBe(1.5);
    expect(materialTime(59, 0.5)).toBeCloseTo(59.5 / 60, 12);
    expect(materialTime(3599, 0.5)).toBeCloseTo(3599.5 / 60, 12);
  });

  it('wraps at the period: tick 3600 is tick 0, and no tick a u32 can hold loses the interpolation factor', () => {
    expect(materialTime(3600, 0)).toBe(0);
    expect(materialTime(3600 * 7 + 30, 0.25)).toBe(materialTime(30, 0.25));
    // 4294967295 = 3600 x 1193046 + 1695: the tick is reduced as an integer first, so alpha keeps its digits.
    expect(materialTime(0xffffffff, 0.125)).toBe((1695 + 0.125) / 60);
    for (const [tick, alpha] of [[3599, 0.999], [0, 0], [123456789, 0.5]] as const) {
      const t = materialTime(tick, alpha);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(60);
    }
  });
});
