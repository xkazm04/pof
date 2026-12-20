import { MATERIAL_FAMILIES } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import { FAMILY_ORDER, FAMILY_SLOTS, familyIndex, LOOK_IDS, lookHash, LOOKS, SHADING_RULES_REVISION, shadeSideAxis, type LookId } from '../src/index.ts';

type Params = Readonly<Record<string, number | readonly number[]>>;
/** The shape the plan gives a look: an id and a flat record of numbers and lists of numbers. */
const generic = (id: LookId): { readonly id: LookId; readonly params: Params } => LOOKS[id];

/** The next float32 above `v`: the smallest change a shader uniform can see. */
function nudge(v: number): number {
  const f = new Float32Array([v]);
  const bits = new Uint32Array(f.buffer);
  bits[0] += v < 0 ? -1 : 1;
  return f[0];
}

describe('the looks', () => {
  it('are two, and each id carries its version', () => {
    expect(LOOK_IDS).toEqual(['realistic-v1', 'stylised-v1']);
    for (const id of LOOK_IDS) expect(id).toMatch(/-v\d+$/);
  });

  it('are data: an id and a record of finite numbers and lists of finite numbers', () => {
    for (const id of LOOK_IDS) {
      const look = generic(id);
      expect(look.id).toBe(id);
      expect(Object.keys(look.params).length).toBeGreaterThan(10);
      for (const [key, value] of Object.entries(look.params)) {
        const numbers = typeof value === 'number' ? [value] : value;
        expect(numbers.length, key).toBeGreaterThan(0);
        for (const n of numbers) expect(Number.isFinite(n), key).toBe(true);
      }
    }
  });

  it('are frozen all the way down', () => {
    expect(Object.isFrozen(LOOKS)).toBe(true);
    for (const id of LOOK_IDS) {
      const look = generic(id);
      expect(Object.isFrozen(look)).toBe(true);
      expect(Object.isFrozen(look.params)).toBe(true);
      for (const value of Object.values(look.params)) expect(Object.isFrozen(value)).toBe(true);
      expect(() => {
        (look.params as Record<string, unknown>).exposure = 9;
      }).toThrow(TypeError);
    }
  });

  it('give every family table one slot for "no family" and one per material family', () => {
    expect(FAMILY_SLOTS).toBe(MATERIAL_FAMILIES.length + 1);
    const s = LOOKS['stylised-v1'].params;
    expect(s.colourSuppression).toHaveLength(FAMILY_SLOTS);
    expect(s.paletteSaturation).toHaveLength(FAMILY_SLOTS);
    expect(s.accentStrength).toHaveLength(FAMILY_SLOTS);
    expect(s.paletteTint).toHaveLength(FAMILY_SLOTS * 3);
  });

  it('keep every softness above zero, so no smoothstep divides by zero, and the plane softness within its step', () => {
    const s = LOOKS['stylised-v1'].params;
    for (const w of [s.bandSoftness, s.shadowSoftness, s.shadeFormSoftness, s.accentSoftness, s.waterAccentSoftness, s.fogPlaneSoftness]) expect(w).toBeGreaterThan(0);
    // Shade form: the upper tone is the lighter one, and the step sits above the horizontal so walls take the lower tone.
    expect(s.shadeFormLevels[0]).toBeLessThan(s.shadeFormLevels[1]);
    expect(s.shadeFormThreshold - s.shadeFormSoftness).toBeGreaterThan(0);
    expect(s.fogPlaneSoftness).toBeLessThanOrEqual(0.5);
    expect(s.fogPlanes).toBeGreaterThanOrEqual(1);
    expect(s.bandThresholds[0]).toBeLessThan(s.bandThresholds[1]);
    expect(s.bandLevels[0]).toBeGreaterThan(0); // the accent gate divides by it
    expect(s.bandLevels[0]).toBeLessThan(s.bandLevels[1]);
    for (const id of LOOK_IDS) {
      const p = LOOKS[id].params;
      expect(p.horizonSoftness).toBeGreaterThan(0);
      expect(p.sunFade[0]).toBeLessThan(p.sunFade[1]);
      expect(p.displayCurve[4]).toBeGreaterThan(0); // the curve's denominator at 0
    }
  });

  it('keeps its own table of the family slots, equal to the contracts\' families in their order: the package imports no contracts value', () => {
    expect([...FAMILY_ORDER]).toEqual([...MATERIAL_FAMILIES]);
    expect(FAMILY_SLOTS).toBe(MATERIAL_FAMILIES.length + 1);
    expect(familyIndex(undefined)).toBe(0);
    MATERIAL_FAMILIES.forEach((family, i) => expect(familyIndex(family)).toBe(i + 1));
  });

  it('carry the two sampling parameters every look has: a mip bias for the coarse base colour and an anisotropy', () => {
    for (const id of LOOK_IDS) {
      const p = LOOKS[id].params;
      expect(p.colourMipBias, id).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(p.anisotropy) && p.anisotropy >= 1 && p.anisotropy <= 16, id).toBe(true);
    }
    // The stylised look's coarse colour starts at the bias of its normal sample; the realistic look reads no coarse colour.
    expect(LOOKS['stylised-v1'].params.colourMipBias).toBe(LOOKS['stylised-v1'].params.normalMipBias);
    expect(LOOKS['realistic-v1'].params.colourMipBias).toBe(0);
    expect([LOOKS['realistic-v1'].params.anisotropy, LOOKS['stylised-v1'].params.anisotropy]).toEqual([4, 4]);
    // Both are part of the definition: changing either changes the hash.
    for (const id of LOOK_IDS) {
      const def = LOOKS[id];
      expect(lookHash({ id: def.id, params: { ...def.params, anisotropy: def.params.anisotropy * 2 } })).not.toBe(lookHash(def));
      expect(lookHash({ id: def.id, params: { ...def.params, colourMipBias: def.params.colourMipBias + 1 } })).not.toBe(lookHash(def));
    }
  });

  it('carry the correction round\'s values (R48, Astra round 10): sky, fog, exposure, water and the stylised table', () => {
    const r = LOOKS['realistic-v1'].params;
    const s = LOOKS['stylised-v1'].params;
    expect([r.skyZenith, r.skyHorizon, r.ground, r.skyExponent, r.fogDensity, r.fogTint, r.exposure]).toEqual([[0.26, 0.68, 1.65], [1.34, 1.57, 1.8], [0.6, 0.55, 0.44], 0.46, 0.001, [1, 1, 1], 0.22]);
    expect([s.skyZenith, s.skyHorizon, s.ground, s.skyExponent, s.fogDensity, s.fogTint, s.exposure]).toEqual([[0.14, 0.55, 1.5], [0.86, 1.32, 1.54], [0.46, 0.42, 0.34], 0.48, 0.0011, [0.78, 0.96, 1], 0.3]);
    expect(r.waterRoughness).toBe(0.18);
    expect([s.normalDetail, s.normalMipBias, s.bandThresholds, s.bandLevels, s.bandSoftness, s.shadeTint, s.shadeTintAmount, s.shadeFormLevels, s.fogPlanes, s.fogPlaneSoftness, s.shadowSoftness])
      .toEqual([0.2, 2, [0.12, 0.5], [0.38, 0.92], 0.045, [0.88, 1.02, 1.3], 0.75, [0.9, 1.12], 5, 0.35, 0.25]);
    // Slots: 1 ground, 5 fabric, 8 painted. Ground keeps less saturation and loses its yellow tint.
    expect([s.colourSuppression[5], s.colourSuppression[8], s.paletteSaturation[1]]).toEqual([0.2, 0.7, 0.92]);
    expect(s.paletteTint.slice(3, 6)).toEqual([1, 1, 1]);
    // Both looks keep the baked sun and its radiance.
    for (const p of [r, s]) expect([p.sunDirection, p.sunRadiance]).toEqual([[0.45, 0.7, 0.55], [3, 2.82, 2.5]]);
  });

  it('derive the stylised side axis from the baked sun, and keep the side term inside its stated range', () => {
    const s = LOOKS['stylised-v1'].params;
    expect([...s.shadeSideAxis]).toEqual([...shadeSideAxis(s.sunDirection)]);
    expect(s.shadeSideLevels).toEqual([0.85, 1.15]);
    expect(s.shadeSideSoftness).toBeGreaterThan(0);
    expect(s.shadeSideFade[0]).toBeGreaterThanOrEqual(0);
    expect(s.shadeSideFade[0]).toBeLessThan(s.shadeSideFade[1]);
    expect(s.shadeSideFade[1]).toBeLessThanOrEqual(1);
  });

  it('carry the three controls an executor needs for sampling', () => {
    const s = LOOKS['stylised-v1'].params;
    expect(s.normalDetail).toBeGreaterThanOrEqual(0);
    expect(s.normalDetail).toBeLessThanOrEqual(1);
    expect(s.normalMipBias).toBeGreaterThanOrEqual(0);
    for (const v of s.colourSuppression) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('lookHash', () => {
  it('is FNV-1a over the canonical encoding: a pinned value, the same on every run', () => {
    // Worked out outside this package: the id and each key as UTF-16 code units (low byte first) with a zero
    // terminator, keys in ascending order, each followed by a tag byte (0 a number, 1 a list), the count as a
    // little-endian u32 and the numbers as little-endian float32; 40 bytes for this definition.
    const def = { id: 'x-v1', params: { b: 1, a: [0.5, 2] } };
    expect(lookHash(def, 1)).toBe(0xce467ea8);
    expect(lookHash(def)).toBe(lookHash(def));
  });

  it('carries the shading rules revision: revision 1 is the encoding above, a later one is the same bytes after the revision as a u32', () => {
    // An independent FNV-1a over the bytes, to check the prefix without the package's own encoder.
    const fnv = (bytes: number[]): number => bytes.reduce((h, b) => Math.imul(h ^ b, 0x01000193) >>> 0, 0x811c9dc5);
    const u32 = (v: number): number[] => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
    const f32 = (v: number): number[] => u32(new Uint32Array(new Float32Array([v]).buffer)[0]);
    const text = (s: string): number[] => [...s].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >>> 8]).concat([0, 0]);
    const body = [...text('x-v1'), ...text('a'), 1, ...u32(2), ...f32(0.5), ...f32(2), ...text('b'), 0, ...u32(1), ...f32(1)];
    const def = { id: 'x-v1', params: { b: 1, a: [0.5, 2] } };
    expect(fnv(body)).toBe(0xce467ea8);
    expect(lookHash(def, 1)).toBe(0xce467ea8);
    expect(lookHash(def, 2)).toBe(fnv([...u32(2), ...body]));
    expect(lookHash(def, 3)).toBe(fnv([...u32(3), ...body]));
    // The default is this build's revision, and the corrected arithmetic of Task 12 is revision 2.
    expect(SHADING_RULES_REVISION).toBe(2);
    expect(lookHash(def)).toBe(lookHash(def, SHADING_RULES_REVISION));
    // A change of the rules alone changes every look's hash: a frame, capture or trace made under other rules names another.
    for (const id of LOOK_IDS) expect(lookHash(LOOKS[id], 1)).not.toBe(lookHash(LOOKS[id]));
    expect(() => lookHash(def, 0)).toThrow(RangeError);
    expect(() => lookHash(def, 1.5)).toThrow(RangeError);
  });

  it('is an unsigned 32-bit integer for both looks, and the looks differ', () => {
    for (const id of LOOK_IDS) {
      const h = lookHash(LOOKS[id]);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0xffffffff);
    }
    expect(lookHash(LOOKS['realistic-v1'])).not.toBe(lookHash(LOOKS['stylised-v1']));
  });

  it('does not depend on the order the keys were written in', () => {
    for (const id of LOOK_IDS) {
      const look = generic(id);
      const reversed = Object.fromEntries(Object.entries(look.params).reverse());
      expect(Object.keys(reversed)[0]).not.toBe(Object.keys(look.params)[0]);
      expect(lookHash({ id, params: reversed })).toBe(lookHash(look));
    }
  });

  it('changes when any single number changes by the smallest float32 step', () => {
    for (const id of LOOK_IDS) {
      const look = generic(id);
      const base = lookHash(look);
      let changed = 0;
      for (const [key, value] of Object.entries(look.params)) {
        const numbers = typeof value === 'number' ? [value] : value;
        for (let i = 0; i < numbers.length; i++) {
          const moved = typeof value === 'number' ? nudge(value) : numbers.map((n, j) => (j === i ? nudge(n) : n));
          expect(lookHash({ id, params: { ...look.params, [key]: moved } }), `${id} ${key}[${i}]`).not.toBe(base);
          changed++;
        }
      }
      expect(changed).toBeGreaterThan(30);
    }
  });

  it('changes with the id, with a renamed key, and tells a number from a list of one', () => {
    const params = { a: 1, b: [2, 3] };
    const base = lookHash({ id: 'x-v1', params });
    expect(lookHash({ id: 'x-v2', params })).not.toBe(base);
    expect(lookHash({ id: 'x-v1', params: { a: 1, c: [2, 3] } })).not.toBe(base);
    expect(lookHash({ id: 'x-v1', params: { a: [1], b: [2, 3] } })).not.toBe(base);
    // A number that moves from one list to the next key is a different look.
    expect(lookHash({ id: 'x-v1', params: { a: [1, 2], b: [3] } })).not.toBe(lookHash({ id: 'x-v1', params: { a: [1], b: [2, 3] } }));
  });
});
