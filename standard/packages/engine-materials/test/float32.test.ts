/**
 * The arithmetic does not lean on double precision: the same source evaluated step by step in float32 (see
 * `float32Build.ts`) agrees with the normal build, term by term and in the displayed bytes. A shader computes in
 * float32, and the conformance fixtures allow it 6 in 255; this test shows the arithmetic itself uses at most 1.
 */
import { describe, expect, it } from 'vitest';
import * as f64 from '../src/index.ts';
import { LOOK_IDS, REFERENCE_MATERIALS, type LightInputs, type LookDefinition, type SurfaceInputs, type Vec3 } from '../src/index.ts';
import { loadFloat32Build } from './float32Build.ts';

const f32 = loadFloat32Build();
const FAMILIES = [undefined, 'ground', 'stone', 'timber', 'plaster', 'fabric', 'metal', 'vegetation', 'painted'] as const;

/** A small deterministic generator (mulberry32), so a failure names the same case on every run. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r32 = (v: number): number => Math.fround(v);
const v32 = (v: readonly number[]): Vec3 => [r32(v[0]), r32(v[1]), r32(v[2])];
const unit = (rand: () => number): Vec3 => {
  for (;;) {
    const v = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1];
    const len = Math.hypot(...v);
    if (len > 0.2 && len <= 1) return v32(v.map((c) => c / len));
  }
};
const colour = (rand: () => number, max = 1): Vec3 => v32([rand() * max, rand() * max, rand() * max]);

/** A random surface and light with every input already a float32, as a shader would receive them. */
function randomCase(rand: () => number, look: LookDefinition): { s: SurfaceInputs; l: LightInputs } {
  const geometric = unit(rand);
  const bend = unit(rand);
  const normal = v32(geometric.map((c, i) => c + 0.4 * bend[i]));
  const reference = f64.referenceLight(look);
  const s: SurfaceInputs = {
    baseColor: colour(rand, 0.9),
    baseColorCoarse: colour(rand, 0.9),
    normal,
    geometricNormal: geometric,
    roughness: r32(rand()),
    metallic: rand() < 0.3 ? r32(rand()) : 0,
    occlusion: r32(0.3 + 0.7 * rand()),
    emissive: rand() < 0.1 ? colour(rand, 2) : [0, 0, 0],
    family: FAMILIES[Math.floor(rand() * FAMILIES.length)],
  };
  const sunUp = unit(rand);
  const l: LightInputs = {
    sunDirection: rand() < 0.5 ? v32(reference.sunDirection) : v32([sunUp[0], Math.abs(sunUp[1]), sunUp[2]]),
    sunRadiance: v32(reference.sunRadiance),
    skyZenith: v32(reference.skyZenith),
    skyHorizon: v32(reference.skyHorizon),
    ground: v32(reference.ground),
    sunVisibility: rand() < 0.4 ? 1 : r32(rand()),
    view: unit(rand),
    distance: r32(rand() < 0.3 ? 0 : rand() * 1500),
    height: r32(rand() * 200),
    cameraHeight: r32(rand() * 200),
    fogDensity: r32(reference.fogDensity),
    fogHeightFalloff: r32(reference.fogHeightFalloff),
    exposure: r32(reference.exposure),
  };
  return { s, l };
}

/** How far apart two results may be: `relative` of the larger magnitude, or `absolute`, whichever is more. */
const near = (a: number, b: number, relative: number, absolute: number): boolean => Math.abs(a - b) <= Math.max(absolute, relative * Math.max(Math.abs(a), Math.abs(b)));

describe('the float32 build', () => {
  it('is the same package, computing in float32', () => {
    expect(Object.keys(f32).sort()).toEqual(Object.keys(f64).sort());
    // 0.1 x 0.7 + 0.2 x 0.3 is not exact in either precision, and the two precisions round it differently.
    const single = f32.mix(0.1, 0.2, 0.3);
    expect(Math.fround(single)).toBe(single);
    expect(single).not.toBe(f64.mix(0.1, 0.2, 0.3));
    expect(single).toBeCloseTo(0.13, 6);
    // Its look parameters are float32 values, as uniforms are.
    for (const id of LOOK_IDS) {
      for (const value of Object.values(f32.LOOKS[id].params)) {
        for (const n of typeof value === 'number' ? [value] : value) expect(Math.fround(n)).toBe(n);
      }
    }
  });
});

describe.each(LOOK_IDS)('float32 agrees with double in %s', (id) => {
  const look = f64.LOOKS[id];
  const look32 = f32.LOOKS[id];

  it('shadeLit: every term within 1e-3 of its size, the displayed bytes within 1', () => {
    const rand = generator(id === 'realistic-v1' ? 11 : 12);
    let worstByte = 0;
    for (let n = 0; n < 2000; n++) {
      const { s, l } = randomCase(rand, look);
      const a = f64.shadeLit(look, s, l);
      const b = f32.shadeLit(look32, s, l);
      const where = `case ${n}: ${JSON.stringify({ s, l })}`;
      for (let i = 0; i < 3; i++) {
        expect(near(a.terms.direct[i], b.terms.direct[i], 1e-3, 1e-4), `direct ${a.terms.direct[i]} vs ${b.terms.direct[i]}, ${where}`).toBe(true);
        expect(near(a.terms.ambient[i], b.terms.ambient[i], 1e-3, 1e-4), `ambient ${a.terms.ambient[i]} vs ${b.terms.ambient[i]}, ${where}`).toBe(true);
        expect(near(a.terms.specular[i], b.terms.specular[i], 1e-3, 1e-4), `specular ${a.terms.specular[i]} vs ${b.terms.specular[i]}, ${where}`).toBe(true);
        expect(near(a.linear[i], b.linear[i], 1e-3, 1e-4), `linear ${a.linear[i]} vs ${b.linear[i]}, ${where}`).toBe(true);
        const bytes = Math.abs(f64.toByte(a.display[i]) - f64.toByte(b.display[i]));
        worstByte = Math.max(worstByte, bytes);
        expect(bytes, `display ${a.display[i]} vs ${b.display[i]}, ${where}`).toBeLessThanOrEqual(1);
      }
      expect(near(a.terms.fog, b.terms.fog, 1e-3, 1e-4), `fog ${a.terms.fog} vs ${b.terms.fog}, ${where}`).toBe(true);
    }
    expect(worstByte).toBeLessThanOrEqual(1);
  });

  it('the six reference materials over a sphere, in sun and in shade: the displayed bytes within 1', () => {
    const light = f64.referenceLight(look);
    const l: LightInputs = { ...light, sunDirection: v32(light.sunDirection), fogDensity: r32(light.fogDensity), fogHeightFalloff: r32(light.fogHeightFalloff), exposure: r32(light.exposure) };
    for (const { id: material, surface } of REFERENCE_MATERIALS) {
      for (const sunVisibility of [1, 0]) {
        for (let iy = -16; iy <= 16; iy++) {
          for (let ix = -16; ix <= 16; ix++) {
            const x = ix / 16.5;
            const y = iy / 16.5;
            if (x * x + y * y >= 1) continue;
            const n = v32([x, y, Math.sqrt(1 - x * x - y * y)]);
            const s = { ...surface, baseColor: v32(surface.baseColor), baseColorCoarse: v32(surface.baseColorCoarse), roughness: r32(surface.roughness), normal: n, geometricNormal: n };
            const a = f64.shadeLit(look, s, { ...l, sunVisibility }).display;
            const b = f32.shadeLit(look32, s, { ...l, sunVisibility }).display;
            for (let i = 0; i < 3; i++) expect(Math.abs(f64.toByte(a[i]) - f64.toByte(b[i])), `${material} at ${ix}, ${iy}`).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('the sharpest highlight: roughness at the floor, the view swept through the mirror direction', () => {
    // The lobe peaks at 1 / alpha^2 and its denominator falls to alpha^2 = 4e-5 there, the place float32 has least
    // room. The linear value may differ by 1 percent at the peak; the displayed byte still agrees.
    const light = f64.referenceLight(look);
    const sun = v32(light.sunDirection);
    const surface: SurfaceInputs = { ...REFERENCE_MATERIALS[5].surface, baseColor: v32(REFERENCE_MATERIALS[5].surface.baseColor), baseColorCoarse: v32(REFERENCE_MATERIALS[5].surface.baseColorCoarse), roughness: 0, normal: [0, 1, 0], geometricNormal: [0, 1, 0] };
    for (let k = -200; k <= 200; k++) {
      const tilt = k * 0.0005;
      const mirror = [-sun[0] + tilt, sun[1], -sun[2] - tilt];
      const len = Math.hypot(...mirror);
      const l: LightInputs = { ...light, sunDirection: sun, view: v32(mirror.map((c) => c / len)), fogDensity: 0, fogHeightFalloff: 0, exposure: r32(light.exposure) };
      const a = f64.shadeLit(look, surface, l);
      const b = f32.shadeLit(look32, surface, l);
      for (let i = 0; i < 3; i++) {
        expect(near(a.linear[i], b.linear[i], 2e-2, 2e-5), `tilt ${tilt}: ${a.linear[i]} vs ${b.linear[i]}`).toBe(true);
        expect(Math.abs(f64.toByte(a.display[i]) - f64.toByte(b.display[i])), `tilt ${tilt}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('the water terms and the shade form on their own: within 1e-3 of their size', () => {
    const rand = generator(id === 'realistic-v1' ? 31 : 32);
    for (let n = 0; n < 1000; n++) {
      const { l } = randomCase(rand, look);
      const up = unit(rand);
      const length = Math.hypot(up[0] * 0.2, 1, up[2] * 0.2);
      const normal = v32([(up[0] * 0.2) / length, 1 / length, (up[2] * 0.2) / length]);
      const view = unit(rand);
      const body = [f64.waterBodyLight(look, l, normal), f32.waterBodyLight(look32, l, normal)];
      const glint = [f64.waterGlint(look, l, normal, view), f32.waterGlint(look32, l, normal, view)];
      for (let i = 0; i < 3; i++) {
        expect(near(body[0][i], body[1][i], 1e-3, 1e-4), `body light case ${n}: ${body[0][i]} vs ${body[1][i]}`).toBe(true);
        expect(near(glint[0][i], glint[1][i], 1e-3, 1e-4), `glint case ${n}: ${glint[0][i]} vs ${glint[1][i]} ${JSON.stringify({ normal, view, l })}`).toBe(true);
      }
    }
    if (look.id === 'stylised-v1' && look32.id === 'stylised-v1') {
      for (let k = -1000; k <= 1000; k++) {
        const y = r32(k / 1000);
        const form = [f64.shadeForm(look, y), f32.shadeForm(look32, y)];
        for (let i = 0; i < 3; i++) expect(near(form[0][i], form[1][i], 1e-3, 1e-4), `shade form at ${y}: ${form[0][i]} vs ${form[1][i]}`).toBe(true);
      }
    }
  });

  it('sky and water: within 1e-3 of their size', () => {
    const rand = generator(id === 'realistic-v1' ? 21 : 22);
    for (let n = 0; n < 2000; n++) {
      const { l } = randomCase(rand, look);
      const direction = unit(rand);
      const sky = [f64.skyColor(look, l, direction), f32.skyColor(look32, l, direction)];
      const depth = r32(rand() < 0.2 ? 0 : rand() * 8);
      const up = unit(rand);
      const normal = v32([up[0] * 0.2, 1, up[2] * 0.2]);
      const water = [f64.waterColor(look, depth, normal, l), f32.waterColor(look32, depth, normal, l)];
      for (let i = 0; i < 3; i++) {
        expect(near(sky[0][i], sky[1][i], 1e-3, 1e-4), `sky case ${n}: ${sky[0][i]} vs ${sky[1][i]}`).toBe(true);
        expect(near(water[0][i], water[1][i], 1e-3, 1e-4), `water case ${n}: ${water[0][i]} vs ${water[1][i]} ${JSON.stringify({ depth, normal, l })}`).toBe(true);
      }
    }
  });
});
