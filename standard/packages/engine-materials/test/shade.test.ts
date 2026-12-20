/**
 * The composition: `shadeLit` and its two paths, first on the round fixtures with every number worked out by hand,
 * then the real looks against the calibration ranges and the properties that make them two looks.
 */
import { describe, expect, it } from 'vitest';
import {
  applyFog,
  fogColor,
  LOOK_IDS,
  LOOKS,
  REFERENCE_MATERIALS,
  referenceLight,
  shadeForm,
  shadeLit,
  shadeRealistic,
  shadeStylised,
  toByte,
  toDisplay,
  type LightInputs,
  type LookDefinition,
  type SurfaceInputs,
  type Vec3,
} from '../src/index.ts';
import { closeTo, lumaOf, PLAIN_LIGHT, PLAIN_REALISTIC, PLAIN_STYLISED, PLAIN_SURFACE } from './fixtures.ts';

const material = (id: string): SurfaceInputs => {
  const found = REFERENCE_MATERIALS.find((m) => m.id === id);
  if (!found) throw new Error(`no reference material ${id}`);
  return found.surface;
};

/** The surface turned to face the reference sun, seen by the reference camera. */
const facingSun = (look: LookDefinition, s: SurfaceInputs): SurfaceInputs => {
  const n = referenceLight(look).sunDirection;
  return { ...s, normal: n, geometricNormal: n };
};

/** Hue angle in degrees of a colour, from its red-green-blue opponent axes. */
const hueOf = (c: Vec3): number => (Math.atan2(Math.sqrt(3) * (c[1] - c[2]), 2 * c[0] - c[1] - c[2]) * 180) / Math.PI;
const hueDistance = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

describe('shadeLit on the round fixtures', () => {
  it('realistic: every term by hand', () => {
    // Sun, camera and normal aligned; grey 0.5, fully rough, emissive (0.1, 0, 0).
    // direct = 0.5 x 2 x 1 = 1. ambient = 0.5 x the hemisphere facing up (0.3, 0.3, 1).
    // sun specular: alpha 1, D = 1, visibility 0.5 / 2 = 0.25, Fresnel 0.04, sun 2: 0.02.
    // environment specular: fully rough, so the hemisphere (0.3, 0.3, 1) x (0.04 x 0.4524 - 0.0024 = 0.015696).
    const r = shadeLit(PLAIN_REALISTIC, { ...PLAIN_SURFACE, emissive: [0.1, 0, 0] }, PLAIN_LIGHT);
    closeTo(r.terms.direct, [1, 1, 1], 12);
    closeTo(r.terms.ambient, [0.15, 0.15, 0.5], 12);
    closeTo(r.terms.specular, [0.0247088, 0.0247088, 0.035696], 9);
    expect(r.terms.fog).toBe(0);
    closeTo(r.linear, [1.2747088, 1.1747088, 1.535696], 9); // 1 + 0.15 + 0.0247088 + 0.1, the same without the emissive, 1 + 0.5 + 0.035696
    closeTo(r.display, toDisplay(PLAIN_REALISTIC, r.linear, 1), 12);
  });

  it('realistic: occlusion darkens the indirect terms and never the sun; visibility scales the sun terms only', () => {
    const open = shadeRealistic(PLAIN_REALISTIC, PLAIN_SURFACE, PLAIN_LIGHT);
    const occluded = shadeRealistic(PLAIN_REALISTIC, { ...PLAIN_SURFACE, occlusion: 0.5 }, PLAIN_LIGHT);
    closeTo(occluded.terms.direct, open.terms.direct, 12);
    closeTo(occluded.terms.ambient, [0.075, 0.075, 0.25], 12);
    // The sun specular 0.02 is untouched; the environment part (0.0047088, 0.0047088, 0.015696) keeps 0.75 at
    // specular occlusion 0.5.
    closeTo(occluded.terms.specular, [0.02 + 0.0047088 * 0.75, 0.02 + 0.0047088 * 0.75, 0.02 + 0.015696 * 0.75], 9);

    const shadowed = shadeRealistic(PLAIN_REALISTIC, PLAIN_SURFACE, { ...PLAIN_LIGHT, sunVisibility: 0.25 });
    closeTo(shadowed.terms.direct, [0.25, 0.25, 0.25], 12);
    closeTo(shadowed.terms.ambient, open.terms.ambient, 12);
    closeTo(shadowed.terms.specular, [0.005 + 0.0047088, 0.005 + 0.0047088, 0.005 + 0.015696], 9);
  });

  it('stylised: every term by hand', () => {
    // The metal family (accent strength 1 in the plain look), not metallic, everything aligned.
    // Band: N.L = 1 is the top level 1. direct = 0.5 x 2 x 1 = 1.
    // Shade light: the hemisphere facing up (0.3, 0.3, 1) has luma 0.35054; halfway to 0.35054 x (0.5, 1, 2) is
    // (0.237635, 0.32527, 0.85054); ambient = 0.5 x that. Accent: N.H = 1 is inside the disc: sun 2 x strength 1.
    const r = shadeLit(PLAIN_STYLISED, { ...PLAIN_SURFACE, family: 'metal', emissive: [0, 0.2, 0] }, PLAIN_LIGHT);
    closeTo(r.terms.direct, [1, 1, 1], 12);
    closeTo(r.terms.ambient, [0.1188175, 0.162635, 0.42527], 9);
    closeTo(r.terms.specular, [2, 2, 2], 12);
    closeTo(r.linear, [3.1188175, 3.362635, 3.42527], 9);
    closeTo(r.display, toDisplay(PLAIN_STYLISED, r.linear, 1), 12);
  });

  it('stylised: the mid band, the shadow band, partial occlusion and the metal body', () => {
    // N.L = 0.25 sits on the mid level 0.5: direct = 0.5 x 2 x 0.5.
    const tilted: Vec3 = [Math.sqrt(1 - 0.0625), 0.25, 0];
    const mid = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, normal: tilted, geometricNormal: tilted }, PLAIN_LIGHT);
    closeTo(mid.terms.direct, [0.5, 0.5, 0.5], 12);
    // Visibility 0.3 is below the shadow edge: no sun at all, the same shade as before.
    const open = shadeStylised(PLAIN_STYLISED, PLAIN_SURFACE, PLAIN_LIGHT);
    const shadowed = shadeStylised(PLAIN_STYLISED, PLAIN_SURFACE, { ...PLAIN_LIGHT, sunVisibility: 0.3 });
    closeTo(shadowed.terms.direct, [0, 0, 0], 12);
    closeTo(shadowed.terms.ambient, open.terms.ambient, 12);
    // Occlusion 0.5 at strength 0.5 leaves 0.75 of the shade and all of the sun.
    const occluded = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, occlusion: 0.5 }, PLAIN_LIGHT);
    closeTo(occluded.terms.ambient, [0.1188175 * 0.75, 0.162635 * 0.75, 0.42527 * 0.75], 9);
    closeTo(occluded.terms.direct, open.terms.direct, 12);
    // A full metal keeps half its body (metalBody 0.5) and tints its accent with its base colour.
    const metal = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, family: 'metal', metallic: 1, baseColor: [1, 0.5, 0.25], baseColorCoarse: [1, 0.5, 0.25] }, PLAIN_LIGHT);
    closeTo(metal.terms.direct, [1, 0.5, 0.25], 12); // base x 0.5 x sun 2
    closeTo(metal.terms.specular, [2, 1, 0.5], 12);
  });

  it('stylised: form in shade: a wall and an underside take the ground tone, darker and tinted', () => {
    // A wall facing sideways (y = 0), in the middle of the plain look's step: the form is (0.75, 0.625, 0.5625).
    // The hemisphere there is (0.35, 0.3, 0.5), luma 0.32507; halfway to luma x (0.5, 1, 2) is
    // (0.2562675, 0.312535, 0.57507); x grey 0.5 x the form.
    const wall = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, normal: [1, 0, 0], geometricNormal: [1, 0, 0] }, PLAIN_LIGHT);
    closeTo(wall.terms.ambient, [0.2562675 * 0.5 * 0.75, 0.312535 * 0.5 * 0.625, 0.57507 * 0.5 * 0.5625], 9);
    closeTo(wall.terms.ambient, [0.0961003125, 0.0976671875, 0.1617384375], 9);
    closeTo(wall.terms.direct, [0.25, 0.25, 0.25], 12); // N.L = 0 is the middle of the first band step: 0.5 x 2 x 0.25
    // An underside (y = -1): the hemisphere is the ground (0.2, 0.1, 0), luma 0.11404; halfway to luma x (0.5, 1, 2)
    // is (0.12851, 0.10702, 0.11404); x grey 0.5 x the ground tone 0.5 x (1, 0.5, 0.25).
    const under = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, normal: [0, -1, 0], geometricNormal: [0, -1, 0] }, PLAIN_LIGHT);
    closeTo(under.terms.ambient, [0.0321275, 0.0133775, 0.0071275], 9);
    closeTo(under.terms.direct, [0, 0, 0], 12);
    // The form is decided on the band normal: a bumpy mapped normal on an up-facing surface does not flip the tone.
    const bumpy = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, normal: [0.8, -0.6, 0] }, { ...PLAIN_LIGHT, sunVisibility: 0 });
    const smooth = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, normal: [0.8, 0.6, 0] }, { ...PLAIN_LIGHT, sunVisibility: 0 });
    // Band normals: normalize((0.4, 0.2, 0)) and normalize((0.4, 0.8, 0)); both have y above the step, so both
    // take the sky tone 1 and differ only by the hemisphere.
    expect(bumpy.terms.ambient[2] / smooth.terms.ambient[2]).toBeGreaterThan(0.5); // the ground tone would leave an eighth
  });

  it('stylised: the colour comes from the coarse sample by the family amount, then the palette response', () => {
    // Stone in the plain look: suppression 0.25, saturation 0.5, tint (2, 1, 0.5).
    // Colour mix((1, 0, 0), (0, 1, 0), 0.25) = (0.75, 0.25, 0): luma 0.33825; half saturation (0.544125, 0.294125, 0.169125);
    // tinted (1.08825, 0.294125, 0.0845625). direct = that x sun 2 x top band 1.
    const r = shadeStylised(PLAIN_STYLISED, { ...PLAIN_SURFACE, family: 'stone', baseColor: [1, 0, 0], baseColorCoarse: [0, 1, 0] }, PLAIN_LIGHT);
    closeTo(r.terms.direct, [2.1765, 0.58825, 0.169125], 9);
  });

  it('stylised: bands follow the smoothed normal, not the mapped one alone', () => {
    // Geometric normal up (N.L = 1), mapped normal sideways (N.L = 0): at detail 0.5 the band normal is 45 degrees,
    // N.L = 0.7071, still the top band. The realistic look uses the mapped normal and gets no sun at all.
    const bumpy = { ...PLAIN_SURFACE, normal: [1, 0, 0] as const };
    closeTo(shadeStylised(PLAIN_STYLISED, bumpy, PLAIN_LIGHT).terms.direct, [1, 1, 1], 12);
    closeTo(shadeRealistic(PLAIN_REALISTIC, bumpy, PLAIN_LIGHT).terms.direct, [0, 0, 0], 12);
  });

  it('both: linear is the sum of the terms and the emissive, mixed toward the fog colour by the fog term', () => {
    const light: LightInputs = { ...PLAIN_LIGHT, fogDensity: 0.01, distance: 60, fogHeightFalloff: 0.05, height: 4, cameraHeight: 9, view: [0.6, 0.8, 0] };
    const surface: SurfaceInputs = { ...PLAIN_SURFACE, family: 'metal', roughness: 0.4, metallic: 0.5, emissive: [0.05, 0.1, 0.2], normal: [0.28, 0.96, 0] };
    for (const look of [PLAIN_REALISTIC, PLAIN_STYLISED]) {
      const r = shadeLit(look, surface, light);
      const lit = [0, 1, 2].map((i) => r.terms.direct[i] + r.terms.ambient[i] + r.terms.specular[i] + surface.emissive[i]) as unknown as Vec3;
      expect(r.terms.fog).toBeGreaterThan(0.1);
      expect(r.terms.fog).toBeLessThan(0.9);
      closeTo(r.linear, applyFog(lit, fogColor(look, light), r.terms.fog), 12);
      closeTo(r.display, toDisplay(look, r.linear, light.exposure), 12);
    }
  });

  it('shadeLit takes the path the look id names', () => {
    expect(shadeLit(PLAIN_REALISTIC, PLAIN_SURFACE, PLAIN_LIGHT)).toEqual(shadeRealistic(PLAIN_REALISTIC, PLAIN_SURFACE, PLAIN_LIGHT));
    expect(shadeLit(PLAIN_STYLISED, PLAIN_SURFACE, PLAIN_LIGHT)).toEqual(shadeStylised(PLAIN_STYLISED, PLAIN_SURFACE, PLAIN_LIGHT));
  });
});

describe('the reference materials', () => {
  it('are plaster, timber, grass, sandstone, granite and metal, with plausible values and a family', () => {
    expect(REFERENCE_MATERIALS.map((m) => m.id)).toEqual(['plaster', 'timber', 'grass', 'sandstone', 'granite', 'metal']);
    expect(REFERENCE_MATERIALS.map((m) => m.surface.family)).toEqual(['plaster', 'timber', 'vegetation', 'stone', 'stone', 'metal']);
    for (const { id, surface } of REFERENCE_MATERIALS) {
      for (const c of surface.baseColor) {
        expect(c, id).toBeGreaterThan(0.02); // nothing real is blacker than soot
        expect(c, id).toBeLessThan(0.9); // or whiter than fresh snow
      }
      expect(surface.baseColorCoarse, id).toEqual(surface.baseColor);
      expect(surface.metallic, id).toBe(id === 'metal' ? 1 : 0);
      expect(surface.roughness, id).toBeGreaterThanOrEqual(0.2);
      expect(surface.roughness, id).toBeLessThanOrEqual(1);
      expect(surface.occlusion, id).toBe(1);
      expect(Object.isFrozen(surface), id).toBe(true);
    }
    expect(Object.isFrozen(REFERENCE_MATERIALS)).toBe(true);
  });
});

describe.each(LOOK_IDS)('calibration of %s under its reference light', (id) => {
  const look = LOOKS[id];
  const light = referenceLight(look);
  const sun = (m: string) => shadeLit(look, facingSun(look, material(m)), light).display;
  const shade = (m: string) => shadeLit(look, facingSun(look, material(m)), { ...light, sunVisibility: 0 }).display;

  it('the reference light is the look defaults: the baked sun direction as a unit vector, no fog at distance 0', () => {
    expect(Math.hypot(...light.sunDirection)).toBeCloseTo(1, 12);
    expect(light.sunDirection[0] / light.sunDirection[1]).toBeCloseTo(0.45 / 0.7, 12);
    expect(light.sunDirection[2] / light.sunDirection[1]).toBeCloseTo(0.55 / 0.7, 12);
    expect(light.sunVisibility).toBe(1);
    expect(light.exposure).toBe(look.params.exposure);
    expect(shadeLit(look, material('plaster'), light).terms.fog).toBe(0);
  });

  it('white plaster in full sun lands at 0.80 to 0.90 of display white and no channel clips', () => {
    const d = sun('plaster');
    expect(lumaOf(d)).toBeGreaterThanOrEqual(0.8);
    expect(lumaOf(d)).toBeLessThanOrEqual(0.9);
    expect(Math.max(...d)).toBeLessThan(0.97);
  });

  // Raised from 0.35 to 0.50 in the correction round (R48): the brighter daylight sky lights walls in shade more, so
  // shaded storefronts read, without raising the exposure that would clip the sunlit paving.
  it('the same plaster in shade lands at 0.45 to 0.58', () => {
    const d = shade('plaster');
    expect(lumaOf(d)).toBeGreaterThanOrEqual(0.45);
    expect(lumaOf(d)).toBeLessThanOrEqual(0.58);
  });

  it('grass in sun sits visibly below plaster, and above its own shade', () => {
    expect(lumaOf(sun('grass'))).toBeLessThan(lumaOf(sun('plaster')) - 0.2);
    expect(lumaOf(sun('grass'))).toBeGreaterThan(lumaOf(shade('grass')) + 0.1);
    // It still reads as green.
    const g = sun('grass');
    expect(g[1]).toBeGreaterThan(g[0]);
    expect(g[1]).toBeGreaterThan(g[2]);
  });

  it('every reference material in sun and in shade stays inside the display range without clipping or crushing', () => {
    for (const { id: m } of REFERENCE_MATERIALS) {
      for (const d of [sun(m), shade(m)]) {
        expect(lumaOf(d), m).toBeGreaterThan(0.1); // not crushed to black
        for (const c of d) expect(toByte(c), m).toBeLessThanOrEqual(247); // no channel clipped
      }
    }
  });

  it('metal shows a readable highlight on a sphere: its brightest point stands well above its body', () => {
    // A sphere seen along the camera axis: normals (x, y, sqrt(1 - x^2 - y^2)).
    const lumas: number[] = [];
    for (let iy = -20; iy <= 20; iy++) {
      for (let ix = -20; ix <= 20; ix++) {
        const x = ix / 20.5;
        const y = iy / 20.5;
        if (x * x + y * y >= 1) continue;
        const n: Vec3 = [x, y, Math.sqrt(1 - x * x - y * y)];
        lumas.push(lumaOf(shadeLit(look, { ...material('metal'), normal: n, geometricNormal: n }, light).display));
      }
    }
    const sorted = [...lumas].sort((a, b) => a - b);
    const body = sorted[Math.floor(sorted.length / 2)];
    const peak = sorted[sorted.length - 1];
    expect(peak).toBeGreaterThan(0.8);
    expect(peak - body).toBeGreaterThan(0.25);
    // The highlight is a highlight, not the whole ball: less than a fifth of it is near the peak.
    expect(lumas.filter((v) => v > peak - 0.1).length / lumas.length).toBeLessThan(0.2);
  });

  it('energy sanity: a white diffuse surface facing the sun stays below the display white point', () => {
    const white: SurfaceInputs = { baseColor: [1, 1, 1], baseColorCoarse: [1, 1, 1], normal: [0, 1, 0], geometricNormal: [0, 1, 0], roughness: 1, metallic: 0, occlusion: 1, emissive: [0, 0, 0] };
    const r = shadeLit(look, facingSun(look, white), light);
    for (const c of r.display) {
      expect(c).toBeLessThan(1);
      expect(toByte(c)).toBeLessThan(255);
    }
    // Facing straight up, and from every camera direction around it, the same holds.
    for (const view of [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-0.6, 0.8, 0], light.sunDirection] as Vec3[]) {
      for (const c of shadeLit(look, white, { ...light, view }).display) expect(toByte(c)).toBeLessThan(255);
    }
  });
});

describe('what makes the stylised look a different interpretation', () => {
  const stylised = LOOKS['stylised-v1'];
  const realistic = LOOKS['realistic-v1'];
  const light = referenceLight(stylised);
  const grey: SurfaceInputs = { baseColor: [0.5, 0.5, 0.5], baseColorCoarse: [0.5, 0.5, 0.5], normal: [0, 1, 0], geometricNormal: [0, 1, 0], roughness: 0.9, metallic: 0, occlusion: 1, emissive: [0, 0, 0] };

  /** The sun diffuse of a grey surface as its normal sweeps a half circle through the sun direction. */
  const sweep = (look: LookDefinition): number[] => {
    const l = referenceLight(look);
    const sun = l.sunDirection;
    // A unit vector at right angles to the sun, to rotate toward.
    const side: Vec3 = [sun[2] / Math.hypot(sun[0], sun[2]), 0, -sun[0] / Math.hypot(sun[0], sun[2])];
    const out: number[] = [];
    for (let i = 0; i <= 2000; i++) {
      const a = (i / 2000 - 0.5) * Math.PI * 2;
      const n: Vec3 = [sun[0] * Math.cos(a) + side[0] * Math.sin(a), sun[1] * Math.cos(a), sun[2] * Math.cos(a) + side[2] * Math.sin(a)];
      out.push(lumaOf(shadeLit(look, { ...grey, normal: n, geometricNormal: n }, l).terms.direct));
    }
    return out;
  };

  /** The flat stretches of a sweep: runs of at least 20 samples that do not change. */
  const plateaus = (values: number[]): { levels: number[]; share: number } => {
    const levels: number[] = [];
    let flat = 0;
    let start = 0;
    for (let i = 1; i <= values.length; i++) {
      if (i < values.length && Math.abs(values[i] - values[start]) < 1e-9) continue;
      if (i - start >= 20) {
        flat += i - start;
        if (!levels.some((v) => Math.abs(v - values[start]) < 1e-6)) levels.push(values[start]);
      }
      start = i;
    }
    return { levels: levels.sort((a, b) => a - b), share: flat / values.length };
  };

  it('diffuse is at most three bands across a normal sweep, and most of the sweep sits on a band', () => {
    const { levels, share } = plateaus(sweep(stylised));
    expect(levels.length).toBeGreaterThanOrEqual(2);
    expect(levels.length).toBeLessThanOrEqual(3);
    expect(levels[0]).toBe(0);
    expect(share).toBeGreaterThan(0.7);
    // The realistic look is continuous: only the unlit half is flat.
    const smooth = plateaus(sweep(realistic));
    expect(smooth.levels).toEqual([0]);
    expect(smooth.share).toBeLessThan(0.55);
  });

  it('the steps between bands are softened: no neighbouring pair of normals jumps', () => {
    const values = sweep(stylised);
    const top = Math.max(...values);
    for (let i = 1; i < values.length; i++) expect(Math.abs(values[i] - values[i - 1])).toBeLessThan(top * 0.05);
  });

  it('shade shifts hue toward the shade tint instead of darkening to grey', () => {
    const n = light.sunDirection;
    const lit = shadeLit(stylised, { ...grey, normal: n, geometricNormal: n }, light).linear;
    const shade = shadeLit(stylised, { ...grey, normal: n, geometricNormal: n }, { ...light, sunVisibility: 0 }).linear;
    // A grey that only darkened would keep the hue of the lit colour and gain no saturation.
    const saturation = (c: Vec3): number => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
    expect(saturation(shade)).toBeGreaterThan(0.2);
    expect(saturation(shade)).toBeGreaterThan(saturation(lit) + 0.1);
    // Since the correction round's daylight sky (R48) the sun and the sky nearly balance on a grey facing the sun: the lit
    // grey is close to neutral, so its hue is no reference, and the shade's colour is judged by its saturation and its hue.
    expect(saturation(lit)).toBeLessThan(0.08);
    // The hue it moved to is the look's shade tint.
    expect(hueDistance(hueOf(shade), hueOf(stylised.params.shadeTint))).toBeLessThan(20);
    // Since the correction round (R48) the tint is a sky blue, close to the hue of the plain ambient (what the realistic
    // look shades with), and the realistic sky is the more saturated of the two: the looks are no longer told apart by
    // the hue of their shade but by its structure (bands, form and side tones, suppressed detail).
  });

  it('shade has form: tops are lighter and cooler than walls and undersides, in two softened tones', () => {
    const shade = { ...light, sunVisibility: 0 };
    const at = (n: Vec3) => shadeLit(stylised, { ...grey, normal: n, geometricNormal: n }, shade).linear;
    const top = at([0, 1, 0]);
    const wall = at([1, 0, 0]);
    const under = at([0, -1, 0]);
    // Lighter on top, by a margin a person sees, and no more than a tone: this is form inside shade, not a second light.
    expect(lumaOf(top)).toBeGreaterThan(lumaOf(wall) * 1.25);
    expect(lumaOf(top)).toBeLessThan(lumaOf(wall) * 2.2);
    expect(lumaOf(wall)).toBeGreaterThan(lumaOf(under));
    // Cooler on top, warmer below: blue over red falls from the top to the wall.
    expect(top[2] / top[0]).toBeGreaterThan((wall[2] / wall[0]) * 1.05);
    // The wall still has the shade tint's hue character.
    expect(hueDistance(hueOf(wall), hueOf(stylised.params.shadeTint))).toBeLessThan(35);
    // And it still reads as shade: clearly darker than the same wall's sun band, and than a sunlit top.
    const wallTowardSun: Vec3 = [light.sunDirection[0] / Math.hypot(light.sunDirection[0], light.sunDirection[2]), 0, light.sunDirection[2] / Math.hypot(light.sunDirection[0], light.sunDirection[2])];
    const litWall = shadeLit(stylised, { ...grey, normal: wallTowardSun, geometricNormal: wallTowardSun }, light).linear;
    const shadedWall = shadeLit(stylised, { ...grey, normal: wallTowardSun, geometricNormal: wallTowardSun }, shade).linear;
    expect(lumaOf(shadedWall)).toBeLessThan(lumaOf(litWall) * 0.45);
    // Two tones with one softened step between them: across a sweep of the normal from down to up the form term
    // sits on two levels for most of it and never jumps.
    const p = stylised.params;
    let flat = 0;
    let previous = shadeForm(stylised, -1);
    for (let i = -999; i <= 1000; i++) {
      const now = shadeForm(stylised, i / 1000);
      const step = Math.max(Math.abs(now[0] - previous[0]), Math.abs(now[1] - previous[1]), Math.abs(now[2] - previous[2]));
      if (step === 0) flat++;
      expect(step).toBeLessThan(0.02);
      previous = now;
    }
    expect(flat / 2000).toBeGreaterThan(0.8);
    closeTo(shadeForm(stylised, -1), [p.shadeFormLevels[0] * p.shadeFormGroundTint[0], p.shadeFormLevels[0] * p.shadeFormGroundTint[1], p.shadeFormLevels[0] * p.shadeFormGroundTint[2]], 12);
    closeTo(shadeForm(stylised, 1), [p.shadeFormLevels[1] * p.shadeFormSkyTint[0], p.shadeFormLevels[1] * p.shadeFormSkyTint[1], p.shadeFormLevels[1] * p.shadeFormSkyTint[2]], 12);
  });

  it('the unlit side of a sunlit ball has form too: shade above, a darker underside below', () => {
    // Normals on the side away from the sun, where no band reaches: one tilted up, one tilted down by the same angle.
    const flat = Math.hypot(light.sunDirection[0], light.sunDirection[2]);
    const away: Vec3 = [-light.sunDirection[0] / flat, 0, -light.sunDirection[2] / flat];
    const tilt = (y: number): Vec3 => [away[0] * Math.sqrt(1 - y * y), y, away[2] * Math.sqrt(1 - y * y)];
    const upper = shadeLit(stylised, { ...grey, normal: tilt(0.6), geometricNormal: tilt(0.6) }, light);
    const lower = shadeLit(stylised, { ...grey, normal: tilt(-0.6), geometricNormal: tilt(-0.6) }, light);
    closeTo(upper.terms.direct, [0, 0, 0], 12);
    closeTo(lower.terms.direct, [0, 0, 0], 12);
    expect(lumaOf(upper.linear)).toBeGreaterThan(lumaOf(lower.linear) * 1.4);
    // And the sun band on the lit side is brighter than either.
    const lit = shadeLit(stylised, { ...grey, normal: light.sunDirection, geometricNormal: light.sunDirection }, light);
    expect(lumaOf(lit.linear)).toBeGreaterThan(lumaOf(upper.linear) * 2);
  });

  it('cast shadow and form shadow are one colour: a surface turned away and a surface in shadow match', () => {
    const n = light.sunDirection;
    const flat = Math.hypot(n[0], n[2]);
    const away: Vec3 = [-n[0] / flat, 0, -n[2] / flat]; // a wall with its back to the sun
    const form = shadeLit(stylised, { ...grey, normal: away, geometricNormal: away }, light);
    const cast = shadeLit(stylised, { ...grey, normal: away, geometricNormal: away }, { ...light, sunVisibility: 0 });
    closeTo(form.terms.direct, [0, 0, 0], 12);
    closeTo(form.linear, cast.linear, 12);
  });

  it('fine colour detail moves the stylised result less than the realistic one', () => {
    const n = light.sunDirection;
    const speck = (look: LookDefinition, fine: Vec3): number =>
      lumaOf(shadeLit(look, { ...grey, family: 'stone', normal: n, geometricNormal: n, baseColor: fine }, referenceLight(look)).linear);
    const swing = (look: LookDefinition): number => (speck(look, [0.6, 0.6, 0.6]) - speck(look, [0.4, 0.4, 0.4])) / speck(look, [0.5, 0.5, 0.5]);
    expect(swing(realistic)).toBeGreaterThan(0.35);
    expect(swing(stylised)).toBeLessThan(swing(realistic) * 0.75);
  });

  it('specular is selective: plaster gets no accent, metal gets one; the realistic look gives both a specular term', () => {
    const n = light.sunDirection;
    const at = (look: LookDefinition, m: string): number => lumaOf(shadeLit(look, { ...material(m), normal: n, geometricNormal: n }, { ...referenceLight(look), view: n }).terms.specular);
    expect(at(stylised, 'plaster')).toBe(0);
    expect(at(stylised, 'grass')).toBe(0);
    expect(at(stylised, 'metal')).toBeGreaterThan(0.5);
    expect(at(realistic, 'plaster')).toBeGreaterThan(0);
    expect(at(realistic, 'metal')).toBeGreaterThan(at(realistic, 'plaster'));
  });

  it('distance groups into planes with a tinted fog; the realistic look fogs continuously toward the horizon colour', () => {
    const far = (look: LookDefinition, distance: number) => shadeLit(look, material('grass'), { ...referenceLight(look), distance, height: 20, cameraHeight: 30 });
    const amounts = (look: LookDefinition): number[] => Array.from({ length: 1001 }, (_, i) => far(look, i * 2).terms.fog);
    const flatShare = (v: number[]): number => v.filter((x, i) => i > 0 && Math.abs(x - v[i - 1]) < 1e-9).length / v.length;
    expect(flatShare(amounts(stylised))).toBeGreaterThan(0.3);
    expect(flatShare(amounts(realistic))).toBeLessThan(0.01);
    // Both grow with distance and never step back.
    for (const look of [stylised, realistic]) {
      const v = amounts(look);
      for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1] - 1e-12);
      expect(v[1000]).toBeGreaterThan(0.3);
    }
    closeTo(fogColor(realistic, referenceLight(realistic)), referenceLight(realistic).skyHorizon, 12);
    expect(stylised.params.fogTint).not.toEqual([1, 1, 1]);
  });
});
