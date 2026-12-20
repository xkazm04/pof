/**
 * The version 3 conformance scene as data: every expected colour is `shadeLit` of `@pof-std/engine-materials` (no colour
 * is a number typed into the scene), every step isolates the one thing it names, every batch and frame is valid, and
 * every sample sits where the step says, well inside its quad.
 */
import { describe, expect, it } from 'vitest';
import {
  LOOKS, SHADING_RULES_REVISION, bandLight, dot, shadeSideAxis, fogAmount, hemisphereAmbient, lookHash, referenceLight, shadeLit, skyColor, sunLight, toByte, toDisplay, type LightInputs, type SurfaceInputs, type Vec3,
} from '@pof-std/engine-materials';
import {
  BOUNDARY_VERSION, CONFORMANCE_COLOR_TOLERANCE, MID_TONE, ROW_PART, shadowFade, shadowFilterWeights, shadowReceive, buildBoundary3Scene, buildConformanceScene, createRenderWorld, createResourceLedger, decodeBatch,
  decodeFrame, decodeResources, encodeBatch, encodeFrame, encodeResources, frameViolation, materialReady, pixelAt, planDraw, srgbToLinear, zeroTextures,
  type Boundary3Scene, type ConformanceView, type DrawnStep, type LitStep, type MaterialCommand, type MeshCommand, type ResourceCommand,
} from '../src/index.ts';

const scene = buildBoundary3Scene();
const LIT: [string, LitStep][] = [
  ['diffuse', scene.diffuse], ['specular', scene.specular], ['environment', scene.environment], ['ambient', scene.ambient], ['emissive', scene.emissive],
  ['fog', scene.fog], ['displayCurve', scene.displayCurve], ['stylisedBands', scene.stylisedBands], ['stylisedShade', scene.stylisedShade],
  ['sunVisibility', scene.sunVisibility], ['rowTint', scene.rowTint], ['debugOutputs', scene.debugOutputs], ['stylisedSuppression', scene.stylisedSuppression],
  ['shadow', scene.shadow], ['shadowPart', scene.shadowPart],
];
const DRAWN: [string, DrawnStep, ConformanceView[]][] = [
  ...LIT.map(([name, s]): [string, DrawnStep, ConformanceView[]] => [name, s, s.views]),
  ['water', scene.water, scene.water.views],
  ['maskedCoverage', scene.maskedCoverage, scene.maskedCoverage.views],
  ['setAttributes', scene.setAttributes, [scene.setAttributes.before, scene.setAttributes.after]],
  ['unknownLook', scene.unknownLook, [scene.unknownLook.valid]],
  ['wrongLookHash', scene.wrongLookHash, [scene.wrongLookHash.valid]],
];
const LIMITS = { maxTextureSize: 4096 };
const lin = srgbToLinear;
const luma = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const far = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const bytes = (v: readonly number[]): number[] => v.map(toByte);
/** The colours of a step's first view, in sample order. */
const colours = (s: LitStep, view = 0): (readonly number[])[] => s.views[view].samples.filter((p) => p.entityId !== 0).map((p) => p.color);
/** The fragments of a view's surface samples, in sample order (a background sample has none). */
const fragments = (s: LitStep, view = 0) => s.views[view].samples.filter((p) => p.fragment !== undefined).map((p) => p.fragment!);

/** A world and the held resources of a step, as an executor would have them after its two batches. */
function applied(d: DrawnStep) {
  const ledger = createResourceLedger();
  const checked = ledger.check(d.resources, { mesh: [], material: [], texture: [] }, LIMITS);
  if (!checked.ok) throw new Error(checked.detail);
  const world = createRenderWorld(16);
  const r = world.apply(d.world);
  if (!r.ok) throw new Error(JSON.stringify(r));
  const meshes = new Map<number, MeshCommand>();
  const materials = new Map<number, MaterialCommand>();
  const textures = new Set<number>();
  for (const c of d.resources.commands as ResourceCommand[]) {
    if (c.op === 'createMesh') meshes.set(c.id, c);
    else if (c.op === 'createMaterial') materials.set(c.id, c);
    else if (c.op === 'createTexture') textures.add(c.id);
  }
  const plan = (f: ConformanceView['frame']) => planDraw(world.view(), f, (id) => {
    const m = meshes.get(id);
    return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2 };
  }, (id) => {
    const m = materials.get(id);
    return m && { material: m, ready: materialReady(m.textures, textures), masked: m.coverage === 'masked', baseColorReady: textures.has(m.textures[0]) };
  });
  return { world, plan };
}

describe('the version 3 scene is valid data', () => {
  it('is part of the conformance scene, whatever texture bytes the caller has', () => {
    expect(BOUNDARY_VERSION).toBe(3);
    const s = buildConformanceScene(zeroTextures('bc7'));
    expect(Object.keys(s.boundary3).sort()).toEqual(Object.keys(scene).sort());
    expect(s.boundary3.diffuse.views[0].samples.map((p) => p.color)).toEqual(colours(scene.diffuse));
  });

  it('every step\'s resources pass the shared rules, its world applies, and both survive their codecs', () => {
    for (const [name, d] of DRAWN) {
      expect(() => applied(d), name).not.toThrow();
      const r = decodeResources(encodeResources(d.resources));
      expect(r.ok && r.value.commands.length, name).toBe(d.resources.commands.length);
      const w = decodeBatch(encodeBatch(d.world));
      expect(w.ok && w.value, name).toEqual(d.world);
      // Only rgba8, the one target every executor takes: the scene writes its own texels.
      for (const c of d.resources.commands) if (c.op === 'createTexture') expect(c.target, name).toBe('rgba8');
    }
  });

  it('every frame passes the frame rules and its codec, and no two frames share a number', () => {
    const frames = DRAWN.flatMap(([, , views]) => views.map((v) => v.frame));
    for (const f of frames) {
      expect(frameViolation(f, LIMITS), `frame ${f.frame}`).toBeUndefined();
      const d = decodeFrame(encodeFrame(f));
      expect(d.ok && d.value.lighting?.look, `frame ${f.frame}`).toBe(f.lighting?.look);
      expect(d.ok && d.value.debugOutput).toEqual(f.debugOutput);
    }
    const numbers = [...frames.map((f) => f.frame), scene.unknownLook.refused.frame, scene.wrongLookHash.refused.frame];
    expect(new Set(numbers).size).toBe(numbers.length);
    const phase2 = buildConformanceScene(zeroTextures('rgba8'));
    expect(numbers.includes(phase2.frame.frame) || numbers.includes(phase2.viewportLimit.view.frame.frame)).toBe(false);
  });

  it('every sample is drawn by its frame, inside its row and four pixels or more from the row\'s edge', () => {
    for (const [name, d, views] of DRAWN) {
      const { world, plan } = applied(d);
      for (const v of views) {
        const p = plan(v.frame);
        expect(p.skipped, name).toBe(0);
        expect(p.ignored, name).toBe(0);
        const rows = p.groups.flatMap((g) => g.rows);
        for (const s of v.samples) {
          if (s.entityId === 0) {
            // A background sample: no row of the frame covers its pixel, with the same margin.
            for (const r of rows) {
              const t = world.view().transforms.subarray(r * 16, r * 16 + 16);
              const [x, y] = pixelAt(s.x, s.y, t[14]);
              const reach = Math.hypot(t[0], t[1], t[2]) / 2 + 0.25;
              expect(Math.abs(x - t[12]) > reach || Math.abs(y - t[13]) > reach, `${name}: ${s.name} is clear of entity ${world.view().entityIds[r]}`).toBe(true);
            }
            continue;
          }
          const row = rows.find((r) => world.view().entityIds[r] === s.entityId);
          expect(row, `${name}: ${s.name}`).toBeDefined();
          const t = world.view().transforms.subarray(row! * 16, row! * 16 + 16);
          const [x, y] = pixelAt(s.x, s.y, t[14]);
          const margin = (4 * 4) / 64; // four pixels, in world units
          const side = Math.hypot(t[0], t[1], t[2]); // the row's uniform scale, turned or not
          expect(Math.abs(x - t[12]) <= side / 2 - margin, `${name}: ${s.name} x`).toBe(true);
          expect(Math.abs(y - t[13]) <= side / 2 - margin, `${name}: ${s.name} y`).toBe(true);
        }
      }
    }
  });
});

describe('every lit expectation is shadeLit of the look, never a number of the scene\'s own', () => {
  it('each sample\'s colour is toByte of shadeLit over the surface and the light recorded with it', () => {
    for (const [name, step] of LIT) {
      for (const v of step.views) {
        if (v.frame.debugOutput !== undefined) continue; // the debug views are checked below
        for (const s of v.samples) {
          const look = LOOKS[v.frame.lighting!.look];
          if (s.fragment === undefined) {
            // The background: the sky along the camera's axis (every ray of this orthographic frame), with no fog.
            const l = v.frame.lighting!;
            const light: LightInputs = { ...referenceLight(look), ...l, sunVisibility: 1, view: [0, 0, 1], distance: 0, height: 0, cameraHeight: 0 };
            expect([s.entityId, s.depth, s.color], `${name}: ${s.name}`).toEqual([0, 1, bytes(toDisplay(look, skyColor(look, light, [0, 0, -1]), l.exposure))]);
            continue;
          }
          expect(s.color, `${name}: ${s.name}`).toEqual(bytes(shadeLit(look, s.fragment.surface, s.fragment.light).display));
          expect(s.fragment.light.sunDirection, name).toEqual(v.frame.lighting!.sunDirection);
          expect(s.fragment.light.exposure, name).toBe(v.frame.lighting!.exposure);
        }
      }
    }
  });

  it('a background sample sits in a frame whose exposure is not the look\'s own, so a sky drawn through the look\'s parameter is off by more than the tolerance', () => {
    const pinned: string[] = [];
    for (const [name, step] of LIT) {
      for (const v of step.views) {
        const l = v.frame.lighting!;
        const look = LOOKS[l.look];
        if (l.exposure === look.params.exposure) continue;
        for (const s of v.samples) {
          if (s.fragment !== undefined) continue;
          const light: LightInputs = { ...referenceLight(look), ...l, sunVisibility: 1, view: [0, 0, 1], distance: 0, height: 0, cameraHeight: 0 };
          const byTheLook = bytes(toDisplay(look, skyColor(look, light, [0, 0, -1]), look.params.exposure));
          if (far(s.color, byTheLook) > 2 * CONFORMANCE_COLOR_TOLERANCE) pinned.push(`${name}: ${s.name}`);
        }
      }
    }
    expect(pinned.length).toBeGreaterThan(0);
  });

  it('the diffuse step, worked out here from the fixture alone: plaster, fully rough, the reference sun, the view of each pixel', () => {
    const look = LOOKS['realistic-v1'];
    const ref = referenceLight(look);
    const plaster: Vec3 = [lin(233), lin(227), lin(213)];
    // The second row is turned a quarter turn about +Z: its stored normal (0, -0.6, 0.8), as its bytes decode, (0, -76, 102) / 127,
    // becomes (0.6, 0, 0.8) in the world. An executor that did not turn it would shade a normal the sun only grazes.
    const normals: Vec3[] = [[0, 0, 1], [76 / 127, 0, 102 / 127]];
    scene.diffuse.views[0].samples.forEach((s, k) => {
      const p = pixelAt(s.x, s.y, -5);
      const l = Math.hypot(...normals[k]);
      const n: Vec3 = [normals[k][0] / l, normals[k][1] / l, normals[k][2] / l];
      const surface: SurfaceInputs = { baseColor: plaster, baseColorCoarse: plaster, normal: n, geometricNormal: n, roughness: 1, metallic: 0, occlusion: 1, emissive: [0, 0, 0] };
      const light: LightInputs = {
        ...ref, skyZenith: [0, 0, 0], skyHorizon: [0, 0, 0], ground: [0, 0, 0], fogDensity: 0, sunVisibility: 1,
        view: [-p[0], -p[1], -p[2]], distance: Math.hypot(...p), height: p[1], cameraHeight: 0,
      };
      expect(s.color, s.name).toEqual(bytes(shadeLit(look, surface, light).display));
    });
  });

  it('the stylised bands, worked out here: the palette colour times the sun times bandLight of the stored normal\'s cosine', () => {
    const look = LOOKS['stylised-v1'];
    const sun = referenceLight(look).sunDirection;
    for (const f of fragments(scene.stylisedBands)) {
      const n = f.surface.geometricNormal;
      const q = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2];
      const want = f.surface.baseColor.map((c, i) => c * sunLight(look, f.light)[i] * bandLight(look, q));
      f.result.terms.direct.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
    }
  });
});

describe('each lit step isolates what it names', () => {
  it('diffuse: no ambient, and the specular lobe is under 2 % of the diffuse; the two angles differ', () => {
    for (const f of fragments(scene.diffuse)) {
      expect(f.result.terms.ambient).toEqual([0, 0, 0]);
      expect(luma(f.result.terms.specular)).toBeLessThan(0.02 * luma(f.result.terms.direct));
      expect(f.result.terms.fog).toBe(0);
    }
    expect(far(colours(scene.diffuse)[0], colours(scene.diffuse)[1])).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    // The turned row: its world normal is the stored one turned with the row, and the colour without the turn is far off.
    const turned = fragments(scene.diffuse)[1];
    expect(turned.surface.normal.map((v) => +v.toFixed(3) + 0)).toEqual([0.597, 0, 0.802]);
    const [nx, , nz] = turned.surface.normal;
    const unturned = shadeLit(LOOKS['realistic-v1'], { ...turned.surface, normal: [0, -nx, nz], geometricNormal: [0, -nx, nz] }, turned.light).display;
    expect(far(bytes(unturned), colours(scene.diffuse)[1])).toBeGreaterThan(3 * CONFORMANCE_COLOR_TOLERANCE);
    const row = scene.diffuse.world.create.transforms.subarray(16, 32);
    expect([row[0], row[1], row[4], row[5], row[10]]).toEqual([0, 2, -2, 0, 2]);
  });

  it('specular: no diffuse and no ambient, only the lobe: bright at its peak, clearly dimmer and not black on its shoulder, neither clipped', () => {
    const [peak, off] = fragments(scene.specular);
    for (const f of [peak, off]) {
      expect(f.result.terms.direct).toEqual([0, 0, 0]);
      expect(f.result.terms.ambient).toEqual([0, 0, 0]);
    }
    expect(luma(peak.result.terms.specular)).toBeGreaterThan(3 * luma(off.result.terms.specular));
    const [a, b] = colours(scene.specular);
    expect(Math.max(...a)).toBeLessThan(250);
    expect(far(a, b)).toBeGreaterThan(5 * CONFORMANCE_COLOR_TOLERANCE);
    expect(Math.min(...b)).toBeGreaterThan(4 * CONFORMANCE_COLOR_TOLERANCE);
    // The peak quad's normal is the half vector at its pixel, as far as signed bytes can say it.
    const n = peak.surface.normal;
    const v = peak.light.view;
    const l = peak.light.sunDirection;
    const len = Math.hypot(...v);
    const h = [l[0] + v[0] / len, l[1] + v[1] / len, l[2] + v[2] / len];
    const hl = Math.hypot(...h);
    expect(n[0] * h[0] / hl + n[1] * h[1] / hl + n[2] * h[2] / hl).toBeGreaterThan(0.9999);
  });

  it('environment: no sun and no diffuse, only the reflected dome, and the two directions reflect different sky', () => {
    for (const f of fragments(scene.environment)) {
      expect(f.result.terms.direct).toEqual([0, 0, 0]);
      expect(luma(f.result.terms.ambient)).toBe(0);
      expect(luma(f.result.terms.specular)).toBeGreaterThan(0.05);
    }
    expect(far(colours(scene.environment)[0], colours(scene.environment)[1])).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
  });

  it('ambient: no sun; the ambient term is nine tenths of the light or more; down differs from up; both occlusions darken alike', () => {
    const f = fragments(scene.ambient);
    for (const x of f) {
      expect(x.result.terms.direct).toEqual([0, 0, 0]);
      expect(luma(x.result.terms.ambient)).toBeGreaterThan(0.9 * luma(x.result.linear));
    }
    const up = hemisphereAmbient(f[0].light, f[0].surface.normal);
    f[0].result.terms.ambient.forEach((v, i) => expect(v).toBeCloseTo(f[0].surface.baseColor[i] * up[i], 9));
    const c = colours(scene.ambient);
    expect(far(c[0], c[1])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    expect(far(c[0], c[2])).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    expect(f[2].surface.occlusion).toBeCloseTo(128 / 255, 12); // from the ORM texel
    expect(f[3].surface.occlusion).toBeCloseTo(128 / 255, 12); // from the row's sky sample
    expect(c[3]).toEqual(c[2]);
  });

  it('emissive: nothing reflected, the radiance is the texel decoded; without the texture it is black', () => {
    const [lit, none] = fragments(scene.emissive);
    for (const term of [lit.result.terms.direct, lit.result.terms.ambient, lit.result.terms.specular]) expect(term).toEqual([0, 0, 0]);
    expect(lit.result.linear).toEqual([lin(30), lin(200), lin(220)]);
    expect(colours(scene.emissive)[1]).toEqual([0, 0, 0]);
    expect(none.result.linear).toEqual([0, 0, 0]);
  });

  it('fog: the same surface at two distances, the fog share is what fogAmount says and it decides the difference', () => {
    const [near, away] = fragments(scene.fog);
    expect(near.light.distance).toBeGreaterThan(3);
    expect(near.light.distance).toBeLessThan(3.2);
    expect(away.light.distance).toBeGreaterThan(9);
    expect(near.result.terms.fog).toBe(fogAmount(near.light));
    expect(near.result.terms.fog).toBeGreaterThan(0.3);
    expect(away.result.terms.fog).toBeGreaterThan(near.result.terms.fog + 0.25);
    expect(away.result.terms.fog).toBeLessThan(0.9);
    expect(far(colours(scene.fog)[0], colours(scene.fog)[1])).toBeGreaterThan(3 * CONFORMANCE_COLOR_TOLERANCE);
  });

  it('display curve: the exposed values sit on the bend, where a straight sRGB encode would be off by far more than the tolerance', () => {
    const f = fragments(scene.displayCurve);
    const straight = (v: number): number => toByte(v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
    f.forEach((x, k) => {
      const exposed = x.result.linear[0] * x.light.exposure;
      expect(exposed).toBeGreaterThan(0.3);
      expect(Math.abs(colours(scene.displayCurve)[k][0] - straight(exposed))).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    });
    expect(f[0].result.linear[0] * f[0].light.exposure).toBe(2);
    expect(colours(scene.displayCurve)[0][0]).toBeLessThan(255); // bright, and still not clipped
  });

  it('stylised bands: nothing but the sun\'s bands: black below the first, then the middle level, between, then the top level', () => {
    const look = LOOKS['stylised-v1'];
    const f = fragments(scene.stylisedBands);
    const band = f.map((x) => luma(x.result.terms.direct) / luma(x.surface.baseColor.map((c, i) => c * sunLight(look, x.light)[i]) as unknown as Vec3));
    for (const x of f) {
      expect(x.result.terms.ambient).toEqual([0, 0, 0]);
      expect(x.result.terms.specular).toEqual([0, 0, 0]);
    }
    const [mid, top] = look.params.bandLevels;
    expect(band[0]).toBe(0);
    expect(band[1]).toBeCloseTo(mid, 6);
    expect(band[2]).toBeGreaterThan(mid + 0.1 * (top - mid));
    expect(band[2]).toBeLessThan(top - 0.1 * (top - mid));
    expect(band[3]).toBeCloseTo(top, 6);
    const c = colours(scene.stylisedBands);
    expect(c[0]).toEqual([0, 0, 0]);
    for (let k = 1; k < 4; k++) expect(far(c[k], c[k - 1])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
  });

  it('stylised shade: no sun reaches the rows; the sky-facing tone, the two walls\' side tones and the step between all differ, and the side axis is the look\'s', () => {
    const s = scene.stylisedShade;
    const look = LOOKS['stylised-v1'];
    for (const f of fragments(s)) {
      expect(f.light.sunVisibility).toBe(0);
      expect(f.result.terms.direct).toEqual([0, 0, 0]);
      expect(luma(f.result.terms.ambient)).toBeGreaterThan(0.05);
    }
    const c = colours(s);
    for (const [a, b] of [[0, 1], [1, 2]]) expect(far(c[a], c[b]), `${a} ${b}`).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    for (const [a, b] of [[1, 3], [2, 3]]) expect(far(c[a], c[b]), `${a} ${b}`).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    // The walls: N . axis is 1, -1 and 0 (to the stored bytes' rounding), so the side term is at its top level, its
    // bottom level and in the middle of its step.
    const sides = fragments(s).slice(1).map((f) => dot(f.surface.geometricNormal, look.params.shadeSideAxis));
    expect(sides.map((x) => +x.toFixed(2) + 0)).toEqual([1, -1, 0]);
    // A port that took the axis from the frame's sun (which points the other way round the compass) gives the two walls
    // each other's tone, more than twice the tolerance away; one without the side term reads both at the middle tone,
    // more than the tolerance away (the term moves shade by 15 %, about 9 bytes on plaster).
    const frameSun = s.views[0].frame.lighting!.sunDirection;
    const fromFrame = { ...look, params: { ...look.params, shadeSideAxis: shadeSideAxis(frameSun) } };
    const flat = { ...look, params: { ...look.params, shadeSideLevels: [1, 1] as const } };
    for (const [wrong, margin] of [[fromFrame, 2 * CONFORMANCE_COLOR_TOLERANCE], [flat, CONFORMANCE_COLOR_TOLERANCE]] as const) {
      for (const k of [1, 2]) {
        const f = fragments(s)[k];
        expect(far(bytes(shadeLit(wrong, f.surface, f.light).display), c[k]), `wall ${k}`).toBeGreaterThan(margin);
      }
    }
  });

  it('stylised suppression: the coarse colour differs from the fine one, and the family changes how far the colour moves', () => {
    const [none, plaster] = fragments(scene.stylisedSuppression);
    expect(scene.stylisedSuppression.needs).toEqual(['texture-levels']);
    expect(far(none.surface.baseColor.map((v) => v * 255), none.surface.baseColorCoarse.map((v) => v * 255))).toBeGreaterThan(50);
    expect([none.surface.family, plaster.surface.family]).toEqual([undefined, 'plaster']);
    expect(far(colours(scene.stylisedSuppression)[0], colours(scene.stylisedSuppression)[1])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    // The texture: level 0 one colour, every other level another, one texel a pixel on a 32-pixel quad.
    const t = scene.stylisedSuppression.resources.commands.find((c) => c.op === 'createTexture')!;
    expect(t.op === 'createTexture' && [t.width, t.height, t.levels.length]).toEqual([32, 32, 6]);
    expect(t.op === 'createTexture' && [Array.from(t.levels[0].subarray(0, 4)), Array.from(t.levels[1].subarray(0, 4)), Array.from(t.levels[5])]).toEqual([[200, 60, 40, 255], [40, 80, 220, 255], [40, 80, 220, 255]]);
  });

  it('sun visibility: 1, 128/255 and 0 from the row, and the light texture\'s g channel over the row\'s sample', () => {
    const f = fragments(scene.sunVisibility);
    expect(f.map((x) => x.light.sunVisibility)).toEqual([1, 128 / 255, 0, 200 / 255]);
    const c = colours(scene.sunVisibility);
    expect(c[2]).toEqual([0, 0, 0]);
    expect(far(c[0], c[1])).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    expect(far(c[0], c[3])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    expect(far(c[1], c[3])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
  });

  it('row tint: the tinted row\'s base colour is the untinted one times the tint decoded from sRGB', () => {
    const [plain, tinted] = fragments(scene.rowTint);
    const tint = [255, 160, 96];
    tinted.surface.baseColor.forEach((v, i) => expect(v).toBeCloseTo(plain.surface.baseColor[i] * lin(tint[i]), 12));
    expect(far(colours(scene.rowTint)[0], colours(scene.rowTint)[1])).toBeGreaterThan(3 * CONFORMANCE_COLOR_TOLERANCE);
  });

  it('debug outputs: one view per output, each the stated encoding of what the full colour was computed from', () => {
    const s = scene.debugOutputs;
    expect(s.views.map((v) => v.frame.debugOutput)).toEqual([{ kind: 'normal' }, { kind: 'visibility' }, { kind: 'ambient' }, { kind: 'roughness' }, { kind: 'radiance', max: 2 }]);
    // The tangent-space texel (200, 90, 220) on a quad with N = +Z, T = +X, B = +Y is that vector, normalised; its row is
    // turned a quarter turn about +Z, so T is +Y and B is -X in the world: (x, y, z) becomes (-y, x, z).
    const t = [200, 90, 220].map((b) => (b / 255) * 2 - 1);
    const v = [-t[1], t[0], t[2]];
    const l = Math.hypot(...v);
    expect(colours(s, 0)[0]).toEqual(v.map((x) => Math.round(((x / l) * 0.5 + 0.5) * 255)));
    expect(colours(s, 0)[0]).not.toEqual(t.map((x) => Math.round(((x / l) * 0.5 + 0.5) * 255)));
    const w = [128, 230, 160].map((b) => (b / 255) * 2 - 1);
    const wl = Math.hypot(...w);
    expect(colours(s, 0)[1]).toEqual(w.map((x) => Math.round(((x / wl) * 0.5 + 0.5) * 255)));
    expect(colours(s, 1)).toEqual([[255, 255, 255], [128, 128, 128]]); // the rows' sun samples
    expect(colours(s, 3)).toEqual([[120, 120, 120], [255, 255, 255]]); // the ORM texel's g, and 1 without the texture
    fragments(s, 2).forEach((f, k) => expect(colours(s, 2)[k]).toEqual(bytes(f.result.terms.ambient)));
    fragments(s, 4).forEach((f, k) => expect(colours(s, 4)[k]).toEqual(bytes(f.result.linear.map((x) => x / 2))));
    // Nothing is saturated, so the range and the encoding are both seen.
    for (const view of [2, 4]) for (const c of colours(s, view)) expect(Math.max(...c), `view ${view}: ${c}`).toBeLessThan(255);
    for (const view of [2, 4]) for (const c of colours(s, view)) expect(Math.max(...c)).toBeGreaterThan(20);
  });
});

describe('the steps that are not one shading term', () => {
  it('masked coverage: the colour, the id and the depth of the front quad where alpha is 255, of the quad behind where it is 0', () => {
    const s = scene.maskedCoverage;
    const [cut, disagree] = s.views;
    expect(cut.samples.map((p) => [p.x, p.entityId, p.depth])).toEqual([[16, 841, 0.4], [48, 842, 0.6]]);
    expect(cut.samples[0].color).toEqual([MID_TONE[0], MID_TONE[1], MID_TONE[2]]);
    expect(far(cut.samples[0].color, cut.samples[1].color)).toBeGreaterThan(50);
    // Coverage that disagrees with its texture: both rows cover every sample, at the front depth.
    expect(disagree.samples.map((p) => [p.entityId, p.depth])).toEqual([[843, 0.4], [844, 0.4], [844, 0.4]]);
    const materials = s.resources.commands.filter((c): c is MaterialCommand => c.op === 'createMaterial');
    expect(materials.map((m) => [m.coverage, m.alphaCutoff, m.textures[0]])).toEqual([['masked', 0.5, 1], ['opaque', undefined, 0], ['masked', 0.5, 2], ['opaque', undefined, 1]]);
    const half = s.resources.commands.find((c) => c.op === 'createTexture' && c.id === 1)!;
    const alphaOf = (x: number): number => (half.op === 'createTexture' ? half.levels[0][x * 4 + 3] : -1);
    expect([0, 3, 4, 7].map(alphaOf)).toEqual([255, 255, 0, 0]);
    const whole = s.resources.commands.find((c) => c.op === 'createTexture' && c.id === 2)!;
    expect(whole.op === 'createTexture' && whole.levels.every((l) => l.every((b) => b === 255))).toBe(true);
    // Every sample is eight pixels or more from the alpha edge of the texture as its quad shows it.
    expect(cut.samples.every((p) => Math.abs(p.x + 0.5 - 32) >= 8)).toBe(true);
    expect(disagree.samples.slice(1).every((p) => Math.abs(p.x + 0.5 - 48) >= 7.5)).toBe(true);
    // Both views are unlit: coverage is not a lighting rule.
    expect(s.views.every((v) => v.frame.lighting === undefined)).toBe(true);
  });

  it('setAttributes: the unknown handle is refused whole, the change retints the left row only, and neither frame is lit', () => {
    const s = scene.setAttributes;
    const world = createRenderWorld(16);
    expect(world.apply(s.world).ok).toBe(true);
    expect(world.apply(s.unknownHandle)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    expect(Array.from(world.view().tints.subarray(0, 8))).toEqual([255, 255, 255, 255, 255, 255, 255, 255]);
    expect(world.apply(s.change)).toEqual({ ok: true, revision: 2 });
    expect(Array.from(world.view().tints.subarray(0, 8))).toEqual([255, 160, 96, 255, 255, 255, 255, 255]);
    expect(s.before.samples.map((p) => p.color)).toEqual([[200, 200, 200], [200, 200, 200]]);
    expect(s.after.samples[1].color).toEqual([200, 200, 200]);
    expect(far(s.after.samples[0].color, s.before.samples[0].color)).toBeGreaterThan(3 * CONFORMANCE_COLOR_TOLERANCE);
    expect(s.after.samples[0].color[0]).toBe(200); // the tint's red is 255
    expect(s.before.frame.lighting ?? s.after.frame.lighting).toBeUndefined();
    const again = decodeBatch(encodeBatch(s.change));
    expect(again.ok && again.value).toEqual(s.change);
  });

  it('the look refusals: an id no build has, and a known id with another hash, each refused by the shared rule; the frame after is valid and unlit', () => {
    const own = lookHash(LOOKS['realistic-v1']);
    expect(frameViolation(scene.unknownLook.refused, LIMITS)).toMatch(/^look 'no-such-look' is not a look this executor was built with/);
    const earlier = lookHash(LOOKS['realistic-v1'], SHADING_RULES_REVISION - 1);
    expect(scene.wrongLookHash.refused.lighting).toMatchObject({ look: 'realistic-v1', lookHash: earlier });
    const why = frameViolation(scene.wrongLookHash.refused, LIMITS)!;
    expect(why).toMatch(/^look 'realistic-v1' is not the definition this executor was built with/);
    expect(why).toContain(`0x${own.toString(16).padStart(8, '0')}`);
    expect(why).toContain(`0x${earlier.toString(16).padStart(8, '0')}`);
    expect(why).toContain(`shading rules revision ${SHADING_RULES_REVISION - 1}`);
    // Both refused frames are carried by the frame codec, so a kernel sees them and refuses them itself.
    for (const s of [scene.unknownLook, scene.wrongLookHash]) {
      const d = decodeFrame(encodeFrame(s.refused));
      expect(d.ok && d.value.lighting?.look).toBe(s.refused.lighting!.look);
      expect(frameViolation(s.valid.frame, LIMITS)).toBeUndefined();
      expect(s.valid.frame.lighting).toBeUndefined();
    }
  });

  it('shadow: the map\'s answer and its filter inside the map and the blend toward the baked value in the fade band, on a row and on a light-textured surface', () => {
    const s = scene.shadow;
    const f = fragments(s);
    const shadow = s.views[0].frame.shadow!;
    const m = shadow.viewProjection;
    // The fade weight at a sample, from its own position in the map (the window is shifted, so pixels 8 and 55 differ).
    const fadeAt = (x: number, y: number): number => {
      const p = pixelAt(x, y, -6);
      return shadowFade(Math.max(Math.abs(m[0] * p[0] + m[12]), Math.abs(m[5] * p[1] + m[13])), shadow.fadeStart);
    };
    const baked = 128 / 255;
    // At the caster's edges, under the map's shift f = (0.3, 0.2), one column or one row of the nine taps differs from
    // the rest: (31, 24) has only its right column lit, (32, 24) only its left column shadowed, (16, 15) only its lower
    // row shadowed and (16, 16) only its upper row lit. The answer is that column's or row's weight.
    const atEdges = (weights: (f: number) => readonly number[]): number[] =>
      [weights(0.3)[2], 1 - weights(0.3)[0], 1 - weights(0.2)[2], weights(0.2)[0]];
    const want = [
      // The placed row: the map alone four texels and more from every edge, then the blend toward its sun sample.
      0, 1, baked * fadeAt(8, 24), 1 - fadeAt(55, 24) + baked * fadeAt(55, 24),
      ...atEdges(shadowFilterWeights),
      // The light-textured surface: min(r, map), then the blend toward g.
      0, 0.4, 0.4 * (1 - fadeAt(55, 40)) + 0.8 * fadeAt(55, 40),
    ];
    expect(f.map((x) => +x.light.sunVisibility.toFixed(6)).join(" ")).toBe(want.map((v) => +v.toFixed(6)).join(" "));
    expect([fadeAt(8, 24), fadeAt(55, 24), fadeAt(55, 40)].every((v) => v > 0.25 && v < 0.6)).toBe(true);
    const c = colours(s);
    expect(c[0]).toEqual([0, 0, 0]);
    expect(c[8]).toEqual([0, 0, 0]);
    for (const [a, b] of [[1, 3], [3, 2], [2, 0], [1, 9], [10, 9], [9, 8]]) expect(far(c[a], c[b])).toBeGreaterThan(CONFORMANCE_COLOR_TOLERANCE);
    expect([shadow.mapSize, shadow.texelWorld, shadow.fadeStart]).toEqual([64, 0.0625, 0.6]);
    // The four edge samples are where the filter decides. An equal-weight average of the nine whole-texel answers, and
    // the quadratic weights of a texel's centre (the receiver's place ignored), each read a colour more than twice the
    // tolerance away at one of them at least.
    const edge = s.views[0].samples.slice(4, 8);
    const kernels: [string, (f: number) => number[]][] = [['equal weights', () => [1 / 3, 1 / 3, 1 / 3]], ['the centre\'s weights', () => shadowFilterWeights(0)]];
    for (const [name, weights] of kernels) {
      const other = atEdges(weights);
      const worst = Math.max(...edge.map((p, k) => {
        const own = f[4 + k];
        return far(bytes(shadeLit(LOOKS['realistic-v1'], own.surface, { ...own.light, sunVisibility: other[k] }).display), p.color);
      }));
      expect(worst, name).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    }
    // Every judged sample but the four at the caster's edges is four texels and more from every edge; those four are in no fade.
    for (const p of s.views[0].samples.filter((_, k) => k < 4 || k > 7)) {
      for (const e of [0, 32, 64]) expect(Math.abs(p.x + 0.5 - e), p.name).toBeGreaterThanOrEqual(3.5);
      for (const e of [0, 16, 32, 48, 64]) expect(Math.abs(p.y + 0.5 - e), p.name).toBeGreaterThanOrEqual(3.5);
    }
    for (const p of edge) expect(fadeAt(p.x, p.y)).toBe(0);
    const { world, plan } = applied(s);
    const p = plan(s.views[0].frame);
    expect(p.instances).toBe(2); // the two receivers; the caster is not in the colour list
    expect(p.shadow).toMatchObject({ instances: 3, skipped: 0, ignored: 0 });
    expect(s.expect.casters).toBe(3);
    // The receivers cast too: the stated biases are what keeps them lit.
    expect(p.shadow!.groups.flatMap((g) => g.rows).map((r) => world.view().entityIds[r]).sort()).toEqual([801, 802, 810]);
    const map = s.views[0].frame.shadow!;
    const lit = f[1];
    const stored = (): number => map.viewProjection[10] * -6 + map.viewProjection[14]; // the receiver's own depth in the map
    const n = lit.surface.geometricNormal;
    const at: Vec3 = pixelAt(40, 24, -6);
    expect(shadowReceive(map, at, n, stored).visibility).toBeCloseTo(1, 12);
    expect([map.depthBias, map.normalBias]).toEqual([0.05, 0.02]);
    // With the depth bias on the wrong side the receiver shadows itself in the first frame.
    expect(shadowReceive({ ...map, depthBias: -map.depthBias }, at, n, stored).visibility).toBe(0);
    // The normal offset along the wrong side hides behind the larger depth bias there, so a second frame has it alone.
    const back: Vec3 = [-n[0], -n[1], -n[2]];
    expect(shadowReceive(map, at, back, stored).visibility).toBeCloseTo(1, 12);
    const second = s.views[1].frame.shadow!;
    expect([second.depthBias, second.normalBias]).toEqual([0, 0.05]);
    expect(shadowReceive(second, at, n, stored).visibility).toBeCloseTo(1, 12);
    expect(shadowReceive(second, at, back, stored).visibility).toBe(0);
    // Both frames expect the same picture: the biases change no sample that is judged.
    expect(s.views[1].samples.map((p) => p.color)).toEqual(s.views[0].samples.map((p) => p.color));
    // The shading sun is not along the map's axis: the frame's projection decides where the shadow falls.
    expect(s.views[0].frame.lighting!.sunDirection).toEqual([0, 0.6, 0.8]);
  });

  it('shadow part: the listed part casts, not the row\'s own, which would shade every sample; the other caster casts through its own', () => {
    const s = scene.shadowPart;
    // Under the listed part, beside every caster, under the caster with its own part, under the masked caster's opaque half, under its cut half.
    expect(fragments(s).map((x) => x.light.sunVisibility)).toEqual([0, 1, 0, 0, 1]);
    const draw = s.views[0].frame.shadow!.draw;
    expect(Array.from(draw.parts)).toEqual([1, ROW_PART, ROW_PART]);
    const { world, plan } = applied(s);
    const p = plan(s.views[0].frame);
    expect(p.shadow).toMatchObject({ instances: 3, skipped: 0, ignored: 0 });
    expect(p.shadow!.groups.map((g) => [g.part, g.masked, g.rows.map((r) => world.view().entityIds[r])])).toEqual([[1, false, [822]], [0, false, [823]], [0, true, [824]]]);
    // The masked caster: material 90 cuts at 0.5 by texture 92, whose left four columns are opaque and right four transparent.
    const masked = s.resources.commands.find((c): c is MaterialCommand => c.op === 'createMaterial' && c.id === 90)!;
    expect([masked.coverage, masked.alphaCutoff, masked.textures[0]]).toEqual(['masked', 0.5, 92]);
    const half = s.resources.commands.find((c) => c.op === 'createTexture' && c.id === 92)!;
    expect(half.op === 'createTexture' && [0, 3, 4, 7].map((x) => half.levels[0][x * 4 + 3])).toEqual([255, 255, 0, 0]);
    // Its two samples sit either side of the cut at pixel 52, five texels and more from it and from the caster's edges.
    expect(s.views[0].samples.slice(3).map((q) => [q.x, q.y])).toEqual([[46, 52], [58, 52]]);
    // The row of the first caster names part 0, the whole square.
    const row = Array.from(world.view().entityIds.subarray(0, world.view().count)).indexOf(822);
    expect(world.view().parts[row]).toBe(0);
    // Its listed part is wound clockwise: it faces away from the light, and casts.
    const mesh = s.resources.commands.find((c) => c.op === 'createMesh' && c.id === 90)!;
    expect(mesh.op === 'createMesh' && Array.from(mesh.lods[0].indices.subarray(6, 12))).toEqual([0, 5, 4, 0, 3, 5]);
    for (const q of s.views[0].samples) for (const edge of [0, 32, 64]) expect(Math.abs(q.x + 0.5 - edge)).toBeGreaterThanOrEqual(4);
  });

  it('says which steps need a shadow map or texture levels, so an executor without them records them as not run', () => {
    const needs = Object.fromEntries([...LIT, ['water', scene.water] as [string, LitStep]].filter(([, s]) => s.needs).map(([name, s]) => [name, s.needs]));
    expect(needs).toEqual({ stylisedSuppression: ['texture-levels'], shadow: ['shadow-map'], shadowPart: ['shadow-map'], water: ['texture-levels', 'shadow-map'] });
  });

  it('water: every colour is waterFragment\'s, the scroll moves the deep sample far beyond the tolerance, and the shadow frame reads the map', () => {
    const s = scene.water;
    const c = (view: number, sample: number): readonly number[] => s.views[view].samples[sample].color;
    // Views: realistic now (shore, deep, shallower), realistic +30 s (deep), stylised now, stylised +30 s, realistic shadowed (shallower),
    // then the debug outputs on water: normal, ambient, roughness in both looks, radiance, and visibility in the shadowed frame.
    expect(s.views.map((v) => [v.frame.lighting!.look, v.frame.tick, v.frame.shadow !== undefined, v.samples.length, v.frame.debugOutput?.kind ?? '-'])).toEqual([
      ['realistic-v1', 0, false, 3, '-'], ['realistic-v1', 1800, false, 1, '-'], ['stylised-v1', 0, false, 3, '-'], ['stylised-v1', 1800, false, 1, '-'],
      ['realistic-v1', 0, true, 1, '-'],
      ['realistic-v1', 0, false, 2, 'normal'], ['realistic-v1', 0, false, 2, 'ambient'], ['realistic-v1', 0, false, 1, 'roughness'], ['stylised-v1', 0, false, 1, 'roughness'],
      ['realistic-v1', 0, false, 2, 'radiance'], ['realistic-v1', 0, true, 2, 'visibility'],
    ]);
    // Each debug output tells its samples apart (normal, ambient, radiance: shore against deep or deep against shallower;
    // visibility: under the caster against in the sun), and the two looks' roughness apart (0.18 against 1, no lobe).
    for (const v of [5, 6, 9, 10]) expect(far(c(v, 0), c(v, 1)), `view ${v}`).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    const rough = toByte(LOOKS['realistic-v1'].params.waterRoughness);
    expect([c(7, 0), c(8, 0)]).toEqual([[rough, rough, rough], [255, 255, 255]]);
    for (const [now, later] of [[0, 1], [2, 3]]) expect(far(c(now, 1), c(later, 0))).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    expect(far(c(0, 2), c(4, 0))).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    // The shore and the deep water differ, in both looks.
    for (const v of [0, 2]) expect(far(c(v, 0), c(v, 1))).toBeGreaterThan(2 * CONFORMANCE_COLOR_TOLERANCE);
    // Every frame is one an executor must draw.
    for (const v of s.views) expect(frameViolation(v.frame, LIMITS)).toBeUndefined();
    // The water material, the wave texture's full chain and the depth gradient.
    const m = s.resources.commands.find((x): x is MaterialCommand => x.op === 'createMaterial' && x.kind === 'water')!;
    expect([m.normalSpace, m.textures[1]]).toEqual(['tangent', 96]);
    const wave = s.resources.commands.find((x) => x.op === 'createTexture' && x.id === 96)!;
    expect(wave.op === 'createTexture' && wave.levels.length).toBe(3);
    const mesh = s.resources.commands.find((x): x is MeshCommand => x.op === 'createMesh' && x.id === 95)!;
    expect(Array.from({ length: 6 }, (_, k) => mesh.vertices[k * 24 + 23])).toEqual([0, 0, 255, 255, 0, 0]);
  });
});

/** Shared by the type only: the scene's shape is what the harness reads. */
export type { Boundary3Scene };
