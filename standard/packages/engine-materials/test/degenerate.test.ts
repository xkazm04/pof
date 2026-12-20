/**
 * Degenerate inputs (the plan's Review Focus 1): each gives finite, non-negative linear values and display values
 * in 0..1, in both looks. A shader meets the same inputs at silhouettes, at the camera and on bad data, and one NaN
 * there is a black or white pixel that the conformance fixtures cannot explain.
 */
import { describe, expect, it } from 'vitest';
import { LOOK_IDS, LOOKS, referenceLight, REFERENCE_MATERIALS, shadeForm, shadeLit, skyColor, toDisplay, waterBodyLight, waterColor, waterGlint, type LightInputs, type SurfaceInputs, type Vec3 } from '../src/index.ts';

const finiteColour = (c: readonly number[], what: string): void => {
  expect(c, what).toHaveLength(3);
  for (const v of c) {
    expect(Number.isFinite(v), `${what}: ${c.join(', ')}`).toBe(true);
    expect(v, what).toBeGreaterThanOrEqual(0);
  }
};
const displayColour = (c: readonly number[], what: string): void => {
  finiteColour(c, what);
  for (const v of c) expect(v, what).toBeLessThanOrEqual(1);
};

describe.each(LOOK_IDS)('degenerate inputs in %s', (id) => {
  const look = LOOKS[id];
  const light = referenceLight(look);
  const sun = light.sunDirection;
  const base: SurfaceInputs = { ...REFERENCE_MATERIALS[0].surface, normal: [0, 1, 0], geometricNormal: [0, 1, 0] };

  const check = (what: string, s: SurfaceInputs, l: LightInputs): void => {
    const r = shadeLit(look, s, l);
    finiteColour(r.linear, `${what} linear`);
    displayColour(r.display, `${what} display`);
    finiteColour(r.terms.direct, `${what} direct`);
    finiteColour(r.terms.ambient, `${what} ambient`);
    finiteColour(r.terms.specular, `${what} specular`);
    expect(Number.isFinite(r.terms.fog), what).toBe(true);
    expect(r.terms.fog, what).toBeGreaterThanOrEqual(0);
    expect(r.terms.fog, what).toBeLessThanOrEqual(1);
  };

  const surfaces: [string, SurfaceInputs][] = [
    ['facing away from the sun', { ...base, normal: [-sun[0], -sun[1], -sun[2]], geometricNormal: [-sun[0], -sun[1], -sun[2]] }],
    ['roughness 0', { ...base, roughness: 0 }],
    ['roughness 1', { ...base, roughness: 1 }],
    ['metallic 1', { ...base, metallic: 1 }],
    ['metallic 1 and roughness 0', { ...base, metallic: 1, roughness: 0 }],
    ['a black metal at roughness 1', { ...base, metallic: 1, roughness: 1, baseColor: [0, 0, 0], baseColorCoarse: [0, 0, 0] }],
    ['a zero-length normal', { ...base, normal: [0, 0, 0] }],
    ['a zero-length geometric normal', { ...base, geometricNormal: [0, 0, 0] }],
    ['both normals zero', { ...base, normal: [0, 0, 0], geometricNormal: [0, 0, 0] }],
    ['opposed mapped and geometric normals', { ...base, normal: [0, -1, 0] }],
    ['occlusion 0', { ...base, occlusion: 0 }],
    ['no family', { ...base, family: undefined }],
    ['a strong emissive', { ...base, emissive: [50, 0, 1e6] }],
  ];
  const lights: [string, LightInputs][] = [
    ['the reference light', light],
    ['a grazing view', { ...light, view: [1, 0, 0] }],
    ['a view from below the surface', { ...light, view: [0.6, -0.8, 0] }],
    ['a view straight from behind', { ...light, view: [0, -1, 0] }],
    ['a view opposite the sun', { ...light, view: [-sun[0], -sun[1], -sun[2]] }],
    ['a zero-length view', { ...light, view: [0, 0, 0] }],
    ['the sun on the horizon', { ...light, sunDirection: [1, 0, 0] }],
    ['the sun below the horizon', { ...light, sunDirection: [0.6, -0.8, 0] }],
    ['the sun straight down', { ...light, sunDirection: [0, -1, 0] }],
    ['a zero-length sun direction', { ...light, sunDirection: [0, 0, 0] }],
    ['no sun visibility', { ...light, sunVisibility: 0 }],
    ['distance 0 with fog', { ...light, distance: 0, fogDensity: 0.01 }],
    ['very far', { ...light, distance: 1e9 }],
    ['very far in thick fog from a high camera', { ...light, distance: 1e9, fogDensity: 10, height: -500, cameraHeight: 9000 }],
    ['very far without fog', { ...light, distance: 1e9, fogDensity: 0 }],
    ['a huge height difference', { ...light, distance: 5000, height: -1e6, cameraHeight: 1e6, fogHeightFalloff: 0.5 }],
    ['equal heights', { ...light, distance: 300, height: 42, cameraHeight: 42 }],
    ['no exposure', { ...light, exposure: 0 }],
  ];

  it.each(surfaces)('surface: %s, under every light', (name, s) => {
    for (const [lightName, l] of lights) check(`${name}, ${lightName}`, s, l);
  });

  it('gives no direct light when the surface faces away, when the sun is down, and when it is not visible', () => {
    const away: Vec3 = [-sun[0], -sun[1], -sun[2]];
    expect(shadeLit(look, { ...base, normal: away, geometricNormal: away }, light).terms.direct).toEqual([0, 0, 0]);
    expect(shadeLit(look, base, { ...light, sunDirection: [0.6, -0.8, 0] }).terms.direct).toEqual([0, 0, 0]);
    expect(shadeLit(look, base, { ...light, sunVisibility: 0 }).terms.direct).toEqual([0, 0, 0]);
    // The specular term keeps only what does not come from the sun.
    const down = shadeLit(look, { ...base, metallic: 1 }, { ...light, sunDirection: [0.6, -0.8, 0] }).terms.specular;
    const hidden = shadeLit(look, { ...base, metallic: 1 }, { ...light, sunVisibility: 0 }).terms.specular;
    for (let i = 0; i < 3; i++) expect(down[i]).toBeCloseTo(hidden[i], 12);
  });

  it('distance 0 is unfogged and very far is all fog', () => {
    expect(shadeLit(look, base, { ...light, distance: 0, fogDensity: 0.01 }).terms.fog).toBe(0);
    expect(shadeLit(look, base, { ...light, distance: 1e9 }).terms.fog).toBe(1);
  });

  it('water: depth 0, very deep, negative depth, a zero normal and every degenerate light', () => {
    for (const depth of [0, 1e-9, 0.3, 1e6, -2]) {
      for (const normal of [[0, 1, 0], [0, 0, 0], [0.6, 0.8, 0], [0, -1, 0]] as Vec3[]) {
        for (const [lightName, l] of lights) {
          const c = waterColor(look, depth, normal, l);
          finiteColour(c, `water depth ${depth}, ${lightName}`);
          displayColour(toDisplay(look, c, l.exposure), `water display depth ${depth}, ${lightName}`);
        }
      }
    }
    // A negative depth is the shore.
    expect(waterColor(look, -2, [0, 1, 0], light)).toEqual(waterColor(look, 0, [0, 1, 0], light));
  });

  it('the water terms and the shade form on their own', () => {
    for (const [lightName, l] of lights) {
      for (const n of [[0, 1, 0], [0.6, 0.8, 0], [0, -1, 0], [1, 0, 0]] as Vec3[]) {
        finiteColour(waterBodyLight(look, l, n), `water body light, ${lightName}`);
        for (const v of [[0, 1, 0], [1, 0, 0], [0, -1, 0], [-sun[0], sun[1], -sun[2]], [-sun[0], -sun[1], -sun[2]]] as Vec3[]) {
          finiteColour(waterGlint(look, l, n, v), `water glint, ${lightName}`);
        }
      }
    }
    // A normal's y a hair outside -1..1 (a shader's normalize is not exact), and far outside.
    if (look.id === 'stylised-v1') for (const y of [-2, -1.0000001, -1, 0, 1, 1.0000001, 5]) finiteColour(shadeForm(look, y), `shade form at ${y}`);
  });

  it('sky: every direction, a zero direction and every degenerate light', () => {
    const directions: Vec3[] = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, 0], sun, [-sun[0], -sun[1], -sun[2]], [0.6, 1e-9, 0.8], [0.6, -1e-9, 0.8]];
    for (const d of directions) {
      for (const [lightName, l] of lights) {
        const c = skyColor(look, l, d);
        finiteColour(c, `sky ${d.join(', ')}, ${lightName}`);
        displayColour(toDisplay(look, c, l.exposure), `sky display, ${lightName}`);
      }
    }
  });
});
