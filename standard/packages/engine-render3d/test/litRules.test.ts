/**
 * The lit rules of boundary version 3, one function at a time, against values worked out here by hand: which texel,
 * factor, vertex and row value becomes which shading input. A rule removed from `litRules.ts` fails its case.
 */
import { describe, expect, it } from 'vitest';
import { LOOKS, lookHash, shadeLit, skyColor, toByte, toDisplay, type SurfaceInputs } from '@pof-std/engine-materials';
import {
  background, baseColorOf, covered, emissiveOf, eyeOf, flatMaterial, frameViolation, identity, lightAt, litFragment, lookTo, maskedMaterial, ormOf, ortho, perspective, shade,
  shadingNormal, shadowDepthScale, shadowFade, shadowReceive, shadowTexelLit, srgbToLinear, sunVisibilityOf, surfaceOf, unlitFragment, viewRay, waterFragment, waterNormal,
  waterUv, waterTransformKeepsCellBorders, shadowFilterWeights, WATER_CELL_TILES, WATER_DEPTH_RANGE, WATER_SCROLL_A, WATER_SCROLL_B, WATER_TRANSFORM_B,
  type FragmentInputs, type FrameLighting, type FrameRequest, type FrameShadow, type MaterialCommand,
} from '../src/index.ts';

const WHITE = [255, 255, 255, 255] as const;
const lin = srgbToLinear;
const plain = (over: Partial<MaterialCommand> = {}): MaterialCommand => ({ ...flatMaterial(1, [255, 255, 255, 255]), ...over });
const lighting = (over: Partial<FrameLighting> = {}): FrameLighting => ({
  look: 'realistic-v1', lookHash: lookHash(LOOKS['realistic-v1']), sunDirection: [0, 0.6, 0.8], sunRadiance: [3, 2.8, 2.5], skyZenith: [0.4, 0.6, 1],
  skyHorizon: [0.9, 1, 1.1], ground: [0.4, 0.4, 0.3], fogDensity: 0.01, fogHeightFalloff: 0.004, exposure: 0.25, ...over,
});
const frame = (over: Partial<FrameRequest> = {}): FrameRequest => ({
  frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false,
  lighting: lighting(), ...over,
});
/** A shadow projection with round numbers: 4 m wide, looking down -Z, depth 0 at z = -1 and 1 at z = -9 (0.125 a metre). */
const SHADOW: FrameShadow = {
  viewProjection: Float32Array.of(0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, -0.125, 0, 0, 0, -0.125, 1), mapSize: 64, texelWorld: 0.0625, depthBias: 0, normalBias: 0, fadeStart: 0.5,
  draw: { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) },
};
const inputs = (over: Partial<FragmentInputs> = {}): FragmentInputs => ({
  material: plain(), texels: {}, tint: WHITE, light: [255, 255], position: [0.5, 0.25, -5], vertexNormal: [0, 0, 1], ...over,
});

describe('baseColorOf', () => {
  it('multiplies the texel, the factor and the tint, each decoded from sRGB, in linear space', () => {
    const c = baseColorOf([200, 100, 50, 255], plain({ baseColor: [128, 255, 64, 255] }), undefined, [255, 128, 128, 255]);
    expect(c.rgb[0]).toBeCloseTo(lin(200) * lin(128) * lin(255), 12);
    expect(c.rgb[1]).toBeCloseTo(lin(100) * lin(255) * lin(128), 12);
    expect(c.rgb[2]).toBeCloseTo(lin(50) * lin(64) * lin(128), 12);
  });
  it('counts no texture as white, and a white tint as nothing', () => {
    expect(baseColorOf(undefined, plain({ baseColor: [128, 64, 200, 255] }), undefined, WHITE).rgb).toEqual([lin(128), lin(64), lin(200)]);
  });
  it('applies color0 as a linear multiplier, and only when the material says tint', () => {
    const color0 = [0.5, 0.25, 1];
    expect(baseColorOf(undefined, plain({ vertexColor: 'tint' }), color0, WHITE).rgb).toEqual([0.5, 0.25, 1]);
    expect(baseColorOf(undefined, plain({ vertexColor: 'none' }), color0, WHITE).rgb).toEqual([1, 1, 1]);
  });
  it('gives alpha as texel alpha times factor alpha times tint alpha, each over 255', () => {
    expect(baseColorOf([0, 0, 0, 128], plain({ baseColor: [0, 0, 0, 204] }), undefined, [0, 0, 0, 51]).alpha).toBeCloseTo((128 / 255) * 0.8 * 0.2, 12);
    expect(baseColorOf(undefined, plain(), undefined, WHITE).alpha).toBe(1);
    // The vertex colour is not part of the alpha.
    expect(baseColorOf(undefined, plain({ vertexColor: 'tint' }), [1, 1, 1, 0], WHITE).alpha).toBe(1);
  });
});

describe('covered', () => {
  it('covers every fragment of an opaque material, whatever its alpha', () => {
    for (const alpha of [0, 0.2, 1]) expect(covered(plain(), alpha)).toBe(true);
  });
  it('cuts a masked fragment whose alpha is below the cutoff, and keeps one at or above it', () => {
    const m = maskedMaterial(1, [255, 255, 255, 255], 3, 0.5);
    expect([0, 0.499, 0.5, 0.501, 1].map((a) => covered(m, a))).toEqual([false, false, true, true, true]);
  });
});

describe('ormOf and emissiveOf', () => {
  it('reads occlusion, roughness and metallic from r, g and b', () => {
    expect(ormOf([255, 102, 51], 255)).toEqual({ occlusion: 1, roughness: 0.4, metallic: 0.2 });
  });
  it('is open, fully rough and not a metal without an ORM texture', () => {
    expect(ormOf(undefined, 255)).toEqual({ occlusion: 1, roughness: 1, metallic: 0 });
  });
  it('multiplies the occlusion by the row\'s sky sample, with and without the texture', () => {
    expect(ormOf(undefined, 51).occlusion).toBe(0.2);
    expect(ormOf([128, 0, 0], 51).occlusion).toBeCloseTo((128 / 255) * 0.2, 12);
    expect(ormOf([128, 77, 0], 51).roughness).toBe(77 / 255);
  });
  it('emits the emissive texel decoded from sRGB, and nothing without one', () => {
    expect(emissiveOf([255, 128, 0])).toEqual([1, lin(128), 0]);
    expect(emissiveOf(undefined)).toEqual([0, 0, 0]);
  });
});

describe('shadingNormal', () => {
  const texel = [255, 128, 128]; // v = (1, 0.0039, 0.0039)
  it('is the vertex normal without a normal texture or with normalSpace none, and world up on a layout without one', () => {
    expect(shadingNormal(plain({ normalSpace: 'world' }), undefined, [0, 0, 1], undefined)).toEqual([0, 0, 1]);
    expect(shadingNormal(plain({ normalSpace: 'none' }), texel, [0, 0, 1], undefined)).toEqual([0, 0, 1]);
    expect(shadingNormal(plain({ normalSpace: 'none' }), undefined, undefined, undefined)).toEqual([0, 1, 0]);
  });
  it('world: the texel times 2 minus 1, normalised, whatever the vertex normal is', () => {
    const n = shadingNormal(plain({ normalSpace: 'world' }), [255, 255, 128], [0, 0, 1], undefined);
    const v = [1, 1, (128 / 255) * 2 - 1];
    const l = Math.hypot(...v);
    expect(n.map((x) => +x.toFixed(12))).toEqual(v.map((x) => +(x / l).toFixed(12)));
  });
  it('tangent: T x + B y + N z with B = cross(N, T) times the sign', () => {
    const m = plain({ normalSpace: 'tangent' });
    // N = +Z, T = +X: B = cross(Z, X) = +Y. A texel pointing along +x of tangent space is the tangent.
    const along = (t: number[], sign: number) => shadingNormal(m, t, [0, 0, 1], { direction: [1, 0, 0], sign }).map((x) => Math.round(x * 100) / 100);
    expect(along([255, 128, 128], 1)).toEqual([1, 0, 0]);
    expect(along([128, 255, 128], 1)).toEqual([0, 1, 0]);
    expect(along([128, 255, 128], -1)).toEqual([0, -1, 0]); // the sign flips the bitangent
    expect(along([128, 128, 255], 1)).toEqual([0, 0, 1]);
    // Without a tangent there is no frame: the vertex normal.
    expect(shadingNormal(m, [255, 128, 128], [0, 0, 1], undefined)).toEqual([0, 0, 1]);
  });
});

describe('sunVisibilityOf and shadowFade', () => {
  it('fades linearly from fadeStart to the map\'s edge', () => {
    expect([0, 0.75, 0.875, 1, 1.5].map((e) => shadowFade(e, 0.75))).toEqual([0, 0, 0.5, 1, 1]);
    expect(shadowFade(0.5, 0)).toBe(0.5);
  });
  it('without a shadow: the row\'s sun sample, or the light texture\'s g channel', () => {
    expect(sunVisibilityOf(undefined, 255)).toBe(1);
    expect(sunVisibilityOf(undefined, 51)).toBe(0.2);
    expect(sunVisibilityOf([40, 204, 0], 51)).toBe(0.8); // g, not r and not the row's sample
  });
  it('inside the map: the map alone for a row, min(r, map) under a light texture', () => {
    expect(sunVisibilityOf(undefined, 51, { visibility: 1, edge: 0.2, fadeStart: 0.75 })).toBe(1);
    expect(sunVisibilityOf(undefined, 255, { visibility: 0, edge: 0.2, fadeStart: 0.75 })).toBe(0);
    expect(sunVisibilityOf([102, 204, 0], 255, { visibility: 1, edge: 0.2, fadeStart: 0.75 })).toBe(0.4); // the terrain's own baked shadow
    expect(sunVisibilityOf([102, 204, 0], 255, { visibility: 0.25, edge: 0.2, fadeStart: 0.75 })).toBe(0.25);
  });
  it('in the fade band: a linear blend toward the far baked value, which it is at and beyond the edge', () => {
    expect(sunVisibilityOf(undefined, 51, { visibility: 1, edge: 0.875, fadeStart: 0.75 })).toBeCloseTo(0.6, 12);
    expect(sunVisibilityOf([0, 204, 0], 0, { visibility: 1, edge: 0.875, fadeStart: 0.75 })).toBeCloseTo(0.4, 12);
    expect(sunVisibilityOf(undefined, 51, { visibility: 1, edge: 1, fadeStart: 0.75 })).toBe(0.2);
    expect(sunVisibilityOf(undefined, 51, { visibility: 0, edge: 3, fadeStart: 0.75 })).toBe(0.2);
  });
});

describe('eyeOf and lightAt', () => {
  it('reads the camera\'s position back from a view matrix', () => {
    expect(eyeOf(identity())).toEqual([0, 0, 0]);
    const eye = [3, 7, -2];
    const got = eyeOf(lookTo(eye, [0.3, -0.5, 0.8], [0, 1, 0]));
    got.forEach((v, i) => expect(v).toBeCloseTo(eye[i], 5));
  });
  it('gives the per-pixel members from the camera and the fragment, and the scene-wide ones as the frame has them', () => {
    const l = lightAt(lighting(), [1, 5, 2], [1, 2, -2], 0.5);
    expect(l.view).toEqual([0, 3, 4]); // toward the camera; the shading functions normalise it
    expect([l.distance, l.height, l.cameraHeight, l.sunVisibility]).toEqual([5, 2, 5, 0.5]);
    expect([l.sunDirection, l.sunRadiance, l.fogDensity, l.fogHeightFalloff, l.exposure]).toEqual([[0, 0.6, 0.8], [3, 2.8, 2.5], 0.01, 0.004, 0.25]);
  });
});

describe('surfaceOf', () => {
  it('builds every surface input from its rule', () => {
    const s = surfaceOf(inputs({
      material: plain({ family: 'stone', normalSpace: 'world' }), texels: { baseColor: [200, 100, 50, 255], normal: [128, 255, 128], orm: [204, 102, 255], emissive: [255, 0, 0] },
      light: [255, 128],
    }));
    expect(s.baseColor).toEqual([lin(200), lin(100), lin(50)]);
    expect(s.baseColorCoarse).toEqual(s.baseColor);
    expect(s.normal.map((x) => Math.round(x * 100) / 100)).toEqual([0, 1, 0]);
    expect(s.geometricNormal).toEqual([0, 0, 1]);
    expect(s.occlusion).toBeCloseTo(0.8 * (128 / 255), 12);
    expect([s.roughness, s.metallic, s.emissive, s.family]).toEqual([0.4, 1, [1, 0, 0], 'stone']);
  });
  it('takes the coarse colour and the coarse normal from the coarse samples when they are given', () => {
    const s = surfaceOf(inputs({
      material: plain({ normalSpace: 'world' }),
      texels: { baseColor: [200, 100, 50, 255], baseColorCoarse: [50, 100, 200, 255], normal: [255, 128, 128], normalCoarse: [128, 128, 255] },
    }));
    expect(s.baseColorCoarse).toEqual([lin(50), lin(100), lin(200)]);
    expect(s.normal.map((x) => Math.round(x * 100) / 100)).toEqual([0, 0, 1]);
  });
  it('has no family when the material has none, and on a layout without a vertex normal the geometric normal is the shading normal', () => {
    const s = surfaceOf(inputs({ material: plain({ normalSpace: 'world' }), texels: { normal: [255, 128, 128] }, vertexNormal: undefined }));
    expect('family' in s).toBe(false);
    expect(s.geometricNormal).toEqual(s.normal);
    expect(surfaceOf(inputs({ vertexNormal: undefined })).normal).toEqual([0, 1, 0]);
  });
});

describe('litFragment', () => {
  /** The surface and the light of `inputs()` under `frame()`, written out by hand. */
  const surface: SurfaceInputs = { baseColor: [1, 1, 1], baseColorCoarse: [1, 1, 1], normal: [0, 0, 1], geometricNormal: [0, 0, 1], roughness: 1, metallic: 0, occlusion: 1, emissive: [0, 0, 0] };
  const light = { ...lightAt(lighting(), [0, 0, 0], [0.5, 0.25, -5], 1) };

  it('is shadeLit of the look over the rules\' inputs, written with toByte', () => {
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      const f = frame({ lighting: lighting({ look, lookHash: lookHash(LOOKS[look]) }) });
      const got = litFragment(f, inputs());
      const want = shadeLit(LOOKS[look], surface, light).display.map(toByte);
      expect(got.color).toEqual(want);
      expect(got.covered).toBe(true);
    }
  });
  it('takes sun visibility from the row\'s sample, and from the shadow answer when the frame has a shadow block', () => {
    const dim = litFragment(frame(), inputs({ light: [51, 255] }));
    expect(dim.light.sunVisibility).toBe(0.2);
    expect(dim.color).toEqual(shadeLit(LOOKS['realistic-v1'], surface, { ...light, sunVisibility: 0.2 }).display.map(toByte));
    // With a shadow block the map is read through shadowReceive at the fragment: x = 1.5 of a map 4 m wide is 0.75 of
    // the way to its edge, half way through a fade that starts at 0.5; the map is empty there, so it says lit.
    const mapped = litFragment(frame({ shadow: SHADOW }), inputs({ light: [51, 255], position: [1.5, 0, -5], shadowMap: () => 1 }));
    expect(mapped.light.sunVisibility).toBeCloseTo(0.6, 12);
    const shaded = litFragment(frame({ shadow: SHADOW }), inputs({ light: [51, 255], position: [0.25, 0, -5], shadowMap: () => 0.25 }));
    expect(shaded.light.sunVisibility).toBe(0);
    // A map on a frame without a shadow block is not read.
    expect(litFragment(frame(), inputs({ light: [51, 255], shadowMap: () => 0 })).light.sunVisibility).toBe(0.2);
  });
  it('reports a masked fragment below its cutoff as not covered', () => {
    const m = maskedMaterial(1, [255, 255, 255, 255], 3, 0.5);
    expect(litFragment(frame(), inputs({ material: m, texels: { baseColor: [255, 255, 255, 100] } })).covered).toBe(false);
    expect(litFragment(frame(), inputs({ material: m, texels: { baseColor: [255, 255, 255, 200] } })).covered).toBe(true);
  });
  it('writes each debug output as its 8-bit encoding, with no exposure, curve or transfer', () => {
    const i = inputs({ material: plain({ normalSpace: 'world' }), texels: { normal: [255, 255, 128], orm: [255, 102, 0] }, light: [51, 255] });
    const out = (debugOutput: FrameRequest['debugOutput']) => litFragment(frame({ debugOutput }), i);
    const full = out(undefined);
    expect(out({ kind: 'normal' }).color).toEqual(full.surface.normal.map((n) => Math.round((n * 0.5 + 0.5) * 255)));
    expect(out({ kind: 'visibility' }).color).toEqual([51, 51, 51]);
    expect(out({ kind: 'roughness' }).color).toEqual([102, 102, 102]);
    expect(out({ kind: 'ambient' }).color).toEqual(full.result.terms.ambient.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)));
    expect(out({ kind: 'radiance', max: 4 }).color).toEqual(full.result.linear.map((v) => Math.round(Math.min(1, v / 4) * 255)));
    // A stored role is the texel as sampled, which this function does not compute: the colour is left as it is.
    expect(out({ kind: 'role', role: 'orm' }).color).toEqual(full.color);
    // The ambient term of this fixture is not black and not white, so the encoding is seen.
    expect(Math.max(...out({ kind: 'ambient' }).color)).toBeGreaterThan(20);
    expect(Math.min(...out({ kind: 'ambient' }).color)).toBeLessThan(250);
  });
});

describe('the shadow projection of these tests', () => {
  it('is one the frame rules accept', () => {
    expect(frameViolation(frame({ shadow: SHADOW }), { maxTextureSize: 4096 })).toBeUndefined();
  });
});

describe('shadowReceive: what the shadow map answers at a receiver', () => {
  const empty = (): number => 1;
  const at = (position: [number, number, number], stored: (tx: number, ty: number) => number, over: Partial<FrameShadow> = {}, normal: [number, number, number] = [0, 0, 1]) =>
    shadowReceive({ ...SHADOW, ...over }, position, normal, stored);

  it('a texel is shadowed when the receiver\'s depth less the bias is greater than the stored depth, and lit at equality', () => {
    // z = -5 is depth 0.5 under SHADOW's projection, with no bias and no offset.
    const flat = { depthBias: 0, normalBias: 0 };
    expect(shadowTexelLit(0.5, 0, 0.5)).toBe(true);
    expect(shadowTexelLit(0.5, 0, 0.4999)).toBe(false);
    expect(at([0.3, 0.3, -5], () => 0.5, flat).visibility).toBe(1);
    expect(at([0.3, 0.3, -5], () => 0.4999, flat).visibility).toBe(0);
    expect(at([0.3, 0.3, -5], () => 0.6, flat).visibility).toBe(1);
  });

  it('compares depthBias metres nearer the light, through the projection\'s depth scale', () => {
    // SHADOW's depth runs 0.125 a metre: 0.4 m of bias is 0.05 of depth. A receiver at depth 0.5 over a stored 0.46 is lit, over 0.44 shadowed.
    expect(shadowDepthScale(SHADOW.viewProjection)).toBe(0.125);
    expect(at([0.3, 0.3, -5], () => 0.46, { depthBias: 0.4, normalBias: 0 }).visibility).toBe(1);
    expect(at([0.3, 0.3, -5], () => 0.44, { depthBias: 0.4, normalBias: 0 }).visibility).toBe(0);
  });

  it('moves the lookup normalBias metres along the geometric normal, and measures the fade at the receiver\'s own position', () => {
    const seen: number[][] = [];
    const record = (tx: number, ty: number): number => (seen.push([tx, ty]), 1);
    // The receiver is at x = 1 (half way to the edge of a map 4 m wide); the normal pushes the lookup to x = 1.5.
    const r = at([1, 0, -5], record, { normalBias: 0.5 }, [1, 0, 0]);
    expect(r.edge).toBe(0.5);
    expect(seen).toHaveLength(9);
    // x = 1.5 is texel floor((0.75 * 0.5 + 0.5) * 64) = 56; y = 0 is row 32: the nine taps are the texels around it.
    expect(seen.map(([tx]) => tx).sort((a, b) => a - b)).toEqual([55, 55, 55, 56, 56, 56, 57, 57, 57]);
    expect(seen.map(([, ty]) => ty).sort((a, b) => a - b)).toEqual([31, 31, 31, 32, 32, 32, 33, 33, 33]);
    // Along +Z, toward the light, the offset makes the receiver nearer: 0.5 m is 0.0625 of depth.
    expect(at([0, 0, -5], () => 0.45, { depthBias: 0, normalBias: 0.5 }).visibility).toBe(1);
    expect(at([0, 0, -5], () => 0.45, { depthBias: 0, normalBias: 0 }).visibility).toBe(0);
  });

  it('row 0 of the map is the top of the projection (clip y = +1), column 0 its left', () => {
    const seen: number[][] = [];
    at([-1.9, 1.9, -5], (tx, ty) => (seen.push([tx, ty]), 1), { depthBias: 0, normalBias: 0 });
    expect(seen[4]).toEqual([1, 1]); // the centre tap: x = -1.9 is column floor(0.025 * 64), y = +1.9 row floor(0.025 * 64)
  });

  it('the filter weights are the quadratic B-spline of the receiver\'s place in its texel: left, centre, right, summing to 1', () => {
    const q = (f: number): number[] => [0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2];
    expect(shadowFilterWeights(0)).toEqual([0.125, 0.75, 0.125]);
    expect(shadowFilterWeights(-0.5)).toEqual([0.5, 0.5, 0]);
    for (let f = -0.5; f < 0.5; f += 0.0625) {
      const w = shadowFilterWeights(f);
      expect(w.map((x, i) => x - q(f)[i]).every((d) => Math.abs(d) < 1e-15)).toBe(true);
      expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 15);
    }
    // Continuous across a texel border: the end of one texel (f -> 0.5) weighs its centre and its right neighbour as the
    // start of the next (f = -0.5) weighs its left neighbour and its centre.
    const end = shadowFilterWeights(0.5 - 1e-12);
    const start = shadowFilterWeights(-0.5);
    expect([end[1], end[2]].map((x) => +x.toFixed(9))).toEqual([start[0], start[1]]);
  });

  it('weights the nine whole-texel answers by those weights, per axis, multiplied: no step when a receiver crosses a texel', () => {
    const leftShadowed = (tx: number): number => (tx <= 31 ? 0.1 : 1);
    const texelU = (x: number): number => (x / 4 + 0.5) * 64;
    const f = (u: number): number => u - Math.floor(u) - 0.5;
    // x = 0.01 is texel 32 at f = -0.34: only its left neighbour (column 31) is shadowed, so the visibility is 1 less that weight.
    const near = at([0.01, 0.3, -5], leftShadowed, { normalBias: 0 });
    expect(near.visibility).toBeCloseTo(1 - shadowFilterWeights(f(texelU(0.01)))[0], 12);
    expect(near.texel).toBe(1); // before the filter: the receiver's own texel, lit
    // x = -0.01 is texel 31 at f = 0.34: only its right neighbour (column 32) is lit.
    const inside = at([-0.01, 0.3, -5], leftShadowed, { normalBias: 0 });
    expect(inside.texel).toBe(0);
    expect(inside.visibility).toBeCloseTo(shadowFilterWeights(f(texelU(-0.01)))[2], 12);
    expect(at([0.1, 0.3, -5], leftShadowed, { normalBias: 0 }).visibility).toBeCloseTo(1, 12); // texel 33
    expect(at([-0.1, 0.3, -5], leftShadowed, { normalBias: 0 }).visibility).toBeCloseTo(0, 12); // texel 30
    // An equal-weight average of the nine would answer 6/9 and 3/9 there: the two filters differ by about 0.02.
    expect(Math.abs(near.visibility - 6 / 9)).toBeGreaterThan(0.01);
    // Sweep the receiver across the edge in steps of a hundredth of a texel: the answer never jumps.
    let previous = at([-0.25, 0.3, -5], leftShadowed, { normalBias: 0 }).visibility;
    for (let i = 1; i <= 800; i++) {
      const now = at([-0.25 + i * (0.5 / 800), 0.3, -5], leftShadowed, { normalBias: 0 }).visibility;
      expect(Math.abs(now - previous)).toBeLessThan(0.02);
      previous = now;
    }
  });

  it('a receiver whose shadow depth is outside 0..1 is lit, whatever the map holds, and a tap outside the map reads the cleared depth', () => {
    expect(at([0.3, 0.3, -10], () => 0, { normalBias: 0 }).visibility).toBe(1); // beyond the far plane: depth 1.125
    expect(at([0.3, 0.3, 0], () => 0, { normalBias: 0 }).visibility).toBe(1); // before the near plane
    const seen: number[][] = [];
    const corner = at([-1.99, 1.99, -5], (tx, ty) => (seen.push([tx, ty]), 0), { normalBias: 0 });
    expect(seen.every(([tx, ty]) => tx >= 0 && ty >= 0 && tx < 64 && ty < 64)).toBe(true); // the map is asked only for texels it has
    expect(seen).toHaveLength(4);
    // The five taps outside it are lit. x = -1.99 is texel 0 at f = -0.34 on both axes: what is inside the map weighs
    // (centre + right)^2 of the filter, and is shadowed.
    const w = shadowFilterWeights((-1.99 / 4 + 0.5) * 64 - 0.5);
    expect(corner.visibility).toBeCloseTo(1 - (w[1] + w[2]) ** 2, 12);
    expect(at([5, 0, -5], () => 0, { normalBias: 0 })).toEqual({ texel: 1, visibility: 1, edge: 2.5 });
    expect(at([0.3, 0.3, -10], () => 0, { normalBias: 0 }).texel).toBe(1);
    expect(empty()).toBe(1);
  });
});

describe('background: what an uncovered pixel shows', () => {
  it('is black in an unlit frame and under every debug output', () => {
    const { lighting: _lighting, ...unlit } = frame();
    expect(background(unlit, 10, 10)).toEqual([0, 0, 0]);
    for (const debugOutput of [{ kind: 'normal' }, { kind: 'radiance', max: 2 }, { kind: 'role', role: 'orm' }] as const) expect(background(frame({ debugOutput }), 10, 10)).toEqual([0, 0, 0]);
  });

  it('is the sky in a lit frame: skyColor along the pixel\'s view ray, through the exposure and the display curve, with no fog', () => {
    for (const look of ['realistic-v1', 'stylised-v1'] as const) {
      const l = lighting({ look, lookHash: lookHash(LOOKS[look]), fogDensity: 5 });
      const f = frame({ lighting: l });
      // An orthographic projection: every ray is the camera's forward axis, -Z here.
      expect(viewRay(f, 3, 60).map((v) => +v.toFixed(9) + 0)).toEqual([0, 0, -1]);
      const sky = skyColor(LOOKS[look], lightAt(l, [0, 0, 0], [0, 0, 0], 1), [0, 0, -1]);
      const want = toDisplay(LOOKS[look], sky, l.exposure).map(toByte);
      expect(background(f, 3, 60)).toEqual(want);
      expect(background(f, 40, 7)).toEqual(want);
      expect(Math.max(...want)).toBeGreaterThan(30);
    }
  });

  it('follows each pixel\'s own ray under a perspective projection: the top of the picture sees more sky than the bottom', () => {
    const f = frame({ projection: perspective(Math.PI / 2, 1, 0.1, 100), view: lookTo([0, 2, 0], [0, 0, -1], [0, 1, 0]) });
    const centre = viewRay(f, 31.5, 31.5);
    expect(centre.map((v) => +v.toFixed(6) + 0)).toEqual([0, 0, -1]);
    const top = viewRay(f, 31.5, -0.5); // the top edge of a 90 degree view: 45 degrees up
    expect(top.map((v) => +v.toFixed(6) + 0)).toEqual([0, +Math.SQRT1_2.toFixed(6), -Math.SQRT1_2.toFixed(6)]);
    const l = f.lighting!;
    const along = (d: readonly [number, number, number]) => toDisplay(LOOKS[l.look], skyColor(LOOKS[l.look], lightAt(l, [0, 2, 0], [0, 2, 0], 1), d), l.exposure).map(toByte);
    expect(background(f, 31, 0)).toEqual(along(viewRay(f, 31, 0)));
    expect(background(f, 31, 0)).not.toEqual(background(f, 31, 63));
  });
});

describe('unlitFragment', () => {
  it('is version 2\'s shade() under a white tint, and that times the tint otherwise', () => {
    const m = plain({ baseColor: [128, 64, 200, 255] });
    expect(unlitFragment({ material: m, texels: {}, tint: WHITE }).color).toEqual(shade(undefined, [128, 64, 200], undefined));
    expect(unlitFragment({ material: m, texels: { baseColor: [200, 60, 40, 255] }, tint: WHITE }).color).toEqual(shade([200, 60, 40], [128, 64, 200], undefined));
    const tinted = unlitFragment({ material: plain({ baseColor: [200, 200, 200, 255] }), texels: {}, tint: [255, 128, 0, 255] }).color;
    expect(tinted).toEqual([200, shade(undefined, [200, 200, 200], [lin(128), lin(128), lin(128)])[1], 0]);
  });
  it('applies coverage as a lit frame does', () => {
    const m = maskedMaterial(1, [255, 255, 255, 255], 3, 0.5);
    expect(unlitFragment({ material: m, texels: { baseColor: [255, 255, 255, 0] }, tint: WHITE }).covered).toBe(false);
    expect(unlitFragment({ material: m, texels: { baseColor: [255, 255, 255, 255] }, tint: [255, 255, 255, 100] }).covered).toBe(false);
  });
});

describe('the water path (ledger R44)', () => {
  it('waterUv scrolls each sample a whole number of tiles per 60 s, and turns and scales B by (1.75u - 0.75v, 0.75u + 1.75v)', () => {
    expect([...WATER_SCROLL_A, ...WATER_SCROLL_B].every((x) => Number.isInteger(x))).toBe(true);
    expect([...WATER_TRANSFORM_B]).toEqual([1.75, -0.75, 0.75, 1.75]);
    const b0 = (u: number, v: number): number[] => [1.75 * u - 0.75 * v, 0.75 * u + 1.75 * v];
    expect(waterUv([0.3, 0.7], 0).a).toEqual([0.3, 0.7]);
    expect(waterUv([0.3, 0.7], 0).b.map((x) => +x.toFixed(12))).toEqual(b0(0.3, 0.7).map((x) => +x.toFixed(12)));
    const half = waterUv([0.3, 0.7], 30);
    expect(half.a.map((x) => +x.toFixed(12))).toEqual([0.8, 1.2]);
    expect(half.b.map((x) => +x.toFixed(12))).toEqual([b0(0.3, 0.7)[0] - 0.5, b0(0.3, 0.7)[1] + 1].map((x) => +x.toFixed(12)));
    // A uv four tiles on (a 32 m cell border, 8 m tiles) lands whole tiles on in both samples: (7, 3) and (-3, 7) in B.
    for (const [du, dv] of [[4, 0], [0, 4]]) {
      const on = waterUv([0.3 + du, 0.7 + dv], 17);
      const off = waterUv([0.3, 0.7], 17);
      const jump = [on.a[0] - off.a[0], on.a[1] - off.a[1], on.b[0] - off.b[0], on.b[1] - off.b[1]].map((x) => +x.toFixed(9) + 0);
      expect(jump.every(Number.isInteger)).toBe(true);
    }
  });

  it('holds sample B\'s transform to whole tiles at a cell border, and refuses one that is not', () => {
    expect(WATER_CELL_TILES).toBe(4);
    expect(waterTransformKeepsCellBorders(WATER_TRANSFORM_B, WATER_CELL_TILES)).toBe(true);
    expect(waterTransformKeepsCellBorders([2, 0, 0, 2], 4)).toBe(true);
    // 1.8 maps a jump of 4 tiles to 7.2: a seam at every cell border.
    expect(waterTransformKeepsCellBorders([1.8, -0.75, 0.75, 1.8], 4)).toBe(false);
    // A turn of 23.2 degrees at the same scale is not quarters: a seam.
    const a = Math.atan2(0.75, 1.75);
    const r = Math.hypot(1.75, 0.75);
    expect(waterTransformKeepsCellBorders([r * Math.cos(a + 0.01), -r * Math.sin(a + 0.01), r * Math.sin(a + 0.01), r * Math.cos(a + 0.01)], 4)).toBe(false);
    // Quarters keep a 4-tile jump whole but not a 1-tile jump: the constraint is on the cell, not on any tile.
    expect(waterTransformKeepsCellBorders(WATER_TRANSFORM_B, 1)).toBe(false);
  });

  it('waterNormal blends the two tangent-space texels by the whiteout rule and turns the result by the row\'s tangent frame', () => {
    const flat = [128, 128, 255];
    const up = (t: number): number => (t / 255) * 2 - 1;
    // Two flat texels give the vertex normal (to the texel's own rounding).
    const n = waterNormal(flat, flat, [0, 0, 1], { direction: [1, 0, 0], sign: 1 });
    expect(n.map((x) => +x.toFixed(1))).toEqual([0, 0, 1]);
    // x and y add, z multiplies: a = (0.2, 0, z), b = (0.2, 0, z) leans twice as far as one of them would.
    const a = [Math.round((0.2 * 0.5 + 0.5) * 255), 128, Math.round((0.98 * 0.5 + 0.5) * 255)];
    const ax = up(a[0]) * 2;
    const ay = up(128) * 2;
    const az = up(a[2]) ** 2;
    const l = Math.hypot(ax, ay, az);
    expect(waterNormal(a, a, [0, 0, 1], { direction: [1, 0, 0], sign: 1 })).toEqual([ax / l, ay / l, az / l]);
    // A quarter-turned frame (tangent along +y) turns the lean with it.
    const turned = waterNormal(a, a, [0, 0, 1], { direction: [0, 1, 0], sign: 1 });
    expect(turned.map((x) => +x.toFixed(9))).toEqual([-ay / l, ax / l, az / l].map((x) => +x.toFixed(9)));
    // Without a normal texture: the vertex normal.
    expect(waterNormal(undefined, undefined, [0, 1, 0], { direction: [1, 0, 0], sign: 1 })).toEqual([0, 1, 0]);
  });

  it('waterFragment: depth from the alpha, waterColor through the display, and the debug outputs the contract names', () => {
    const f = frame({ lighting: lighting(), tick: 0, alpha: 0 });
    const i = { texels: { normalA: [128, 128, 255], normalB: [128, 128, 255] }, depthAlpha: 0.5, light: [255, 255], position: [0, 0, -5] as [number, number, number], vertexNormal: [0, 0, 1] as [number, number, number], tangent: { direction: [1, 0, 0] as [number, number, number], sign: 1 } };
    const w = waterFragment(f, i);
    expect(w.depth).toBe(0.5 * WATER_DEPTH_RANGE);
    expect(w.color).toEqual(toDisplay(LOOKS['realistic-v1'], w.linear, f.lighting!.exposure).map(toByte));
    expect(waterFragment({ ...f, debugOutput: { kind: 'roughness' } }, i).color).toEqual(Array(3).fill(toByte(LOOKS['realistic-v1'].params.waterRoughness))); // 0.18 of the realistic look
    const stylised = { ...f, lighting: { ...lighting(), look: 'stylised-v1' as const, lookHash: lookHash(LOOKS['stylised-v1']) } };
    // The stylised look has no water roughness: a surface without roughness data reads 1, as `ormOf` without an ORM texture.
    expect(waterFragment({ ...stylised, debugOutput: { kind: 'roughness' } }, i).color).toEqual([255, 255, 255]);
    expect(waterFragment({ ...f, debugOutput: { kind: 'visibility' } }, { ...i, light: [128, 255] }).color).toEqual([128, 128, 128]);
  });
});
