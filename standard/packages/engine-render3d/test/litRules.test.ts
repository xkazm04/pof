/**
 * The lit rules of boundary version 3, one function at a time, against values worked out here by hand: which texel,
 * factor, vertex and row value becomes which shading input. A rule removed from `litRules.ts` fails its case.
 */
import { describe, expect, it } from 'vitest';
import { LOOKS, lookHash, shadeLit, toByte, type SurfaceInputs } from '@pof-std/engine-materials';
import {
  baseColorOf, covered, emissiveOf, eyeOf, flatMaterial, identity, lightAt, litFragment, lookTo, maskedMaterial, ormOf, ortho, shade, shadingNormal, shadowFade,
  srgbToLinear, sunVisibilityOf, surfaceOf, unlitFragment, type FragmentInputs, type FrameLighting, type FrameRequest, type MaterialCommand,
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
    const shadow = { viewProjection: identity(), mapSize: 64, texelWorld: 1, depthBias: 0, normalBias: 0, fadeStart: 0.5, draw: { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) } };
    const mapped = litFragment(frame({ shadow }), inputs({ light: [51, 255], shadow: { visibility: 1, edge: 0.75 } }));
    expect(mapped.light.sunVisibility).toBeCloseTo(0.6, 12);
    // A shadow answer on a frame without a shadow block is not read.
    expect(litFragment(frame(), inputs({ light: [51, 255], shadow: { visibility: 1, edge: 0 } })).light.sunVisibility).toBe(0.2);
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
