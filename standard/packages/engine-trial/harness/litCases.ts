/**
 * Lit cases beyond the conformance sequence (phase 3 Task 10): what the executor contract states for a lit frame and
 * no conformance step pins, checked in a real browser the same way, each from a fresh init, every expected colour
 * computed by `litFragment` or `background` of `@pof-std/engine-render3d` (so by `@pof-std/engine-materials`):
 *
 *  - `sky-perspective`: the sky behind a lit frame under a perspective projection, at the corners and the centre: every
 *    pixel has its own view ray (`viewRay`), in both looks. The case first checks that the expected colours differ, so
 *    an executor that used one ray for the whole frame would fail it.
 *  - `terrain-lit`: a surface of the `terrain` layout, which has no vertex normal: the world-space normal texture is the
 *    shading normal and the geometric one, the light texture's g channel is the sun visibility; both looks, and the
 *    `normal` and `visibility` debug outputs.
 *  - `normal-mip-bias`: a normal texture whose level 0 differs from its other levels, one texel a pixel: the realistic
 *    look samples level 0 (it has no `normalMipBias`), the stylised one `normalMipBias` levels up. The conformance step
 *    `stylised-suppression` pins `colourMipBias` the same way.
 *  - `masked-lit`: masked coverage in a lit frame (the conformance step is unlit): where the texture's alpha cuts, the
 *    colour is the sky's, the entity id 0 and the depth 1.
 *  - `water-paths`: a row whose material is of kind `water` takes the water path in a lit frame (`waterFragment`; this
 *    one has no normal texture, so its wave normal is the vertex normal, and its vertex colour's alpha 255 is 4 m deep);
 *    an unlit frame draws it as base colour, and so does the stored-role output of a lit frame, which shows a role's
 *    stored texels whatever the material's kind.
 *  - `water-mip-bias`: the water path's two wave samples minified, with the look's `normalMipBias`: a wave texture whose
 *    level 0 differs from its other levels, one texel a pixel, so the first sample (`waterUv`'s a, at uv) is at level 0
 *    plus the bias and the second (b, at twice uv) one level further. The realistic look (no `normalMipBias`) reads level
 *    0 then level 1, the stylised one (`normalMipBias` 2) levels 2 and 3, both the coarse normal; an executor that
 *    ignored the bias on water would read level 0 first in the stylised look too. (That the samples take
 *    `normalMipBias` and not `colourMipBias`, equal in both looks today, is the shader source test's.)
 *
 * And the cases of the shadow map and of degenerate light (`litShadowCases.ts`, Task 10b): `shadow-kernel`,
 * `shadow-biases`, `shadow-equality`, `shadow-fade-position`, `shadow-fade-path` (Review Focus 4), `masked-mips` (Review
 * Focus 3) and `degenerate-light` (Review Focus 1). A case may check its captures together after their samples
 * (`LitCase.check`).
 *
 * Pure apart from the executor it is given; the world frame runs it (`mode=lit-cases`).
 */
import {
  CONFORMANCE_FAR, CONFORMANCE_NEAR, FULL, LEFT, RIGHT, WHITE, background, baseFrame, emptyBatch, flatMaterial, flatTexture, litFragment, lookTo, maskedMaterial,
  perspective, pixelAt, rgba8Texture, texturedQuad, translateScale, waterFragment, worldOf,
} from '@pof-std/engine-render3d';
import type {
  Capture, ConformanceSample, ConformanceView, DrawnStep, Executor, ExecutorInfo, ExecutorInit, FrameLighting, FrameRequest, FragmentInputs, MaterialCommand,
  MeshCommand,
} from '@pof-std/engine-render3d';
import { LOOKS, LOOK_IDS, lookHash, referenceLight, type LookId } from '@pof-std/engine-materials';
import { compareView } from './conformance.ts';
import { degenerateLight, maskedMips, shadowBiases, shadowEquality, shadowFadePath, shadowFadePosition, shadowKernel } from './litShadowCases.ts';

export const LIT_CASES = [
  'sky-perspective', 'terrain-lit', 'normal-mip-bias', 'masked-lit', 'water-paths', 'water-mip-bias', 'shadow-kernel', 'shadow-biases', 'shadow-equality', 'shadow-fade-position',
  'shadow-fade-path', 'masked-mips', 'degenerate-light',
] as const;
export type LitCaseName = (typeof LIT_CASES)[number];

export interface LitCaseResult {
  name: LitCaseName;
  ok: boolean;
  detail: string;
}

type Rgba = readonly [number, number, number, number];
const LOOK_LIST: readonly LookId[] = LOOK_IDS;
/** The depth of a row at view z = `z` under the base frame's projection. */
const depthAt = (z: number): number => (-z - CONFORMANCE_NEAR) / (CONFORMANCE_FAR - CONFORMANCE_NEAR);
const json = (v: unknown): string => JSON.stringify(v);

function expect(ok: boolean, want: string): asserts ok {
  if (!ok) throw new Error(want);
}

/** The frame's lighting block for `look` under its reference light, `over` replacing any of it. */
function lightingOf(look: LookId, over: Partial<FrameLighting> = {}): FrameLighting {
  const def = LOOKS[look];
  const l = referenceLight(def);
  return {
    look, lookHash: lookHash(def), sunDirection: l.sunDirection, sunRadiance: l.sunRadiance, skyZenith: l.skyZenith, skyHorizon: l.skyHorizon,
    ground: l.ground, fogDensity: l.fogDensity, fogHeightFalloff: l.fogHeightFalloff, exposure: l.exposure, ...over,
  };
}
const SUN_ONLY: Partial<FrameLighting> = { skyZenith: [0, 0, 0], skyHorizon: [0, 0, 0], ground: [0, 0, 0], fogDensity: 0 };

/** The base frame, lit, drawing `handles`. */
function litFrame(n: number, look: LookId, handles: readonly number[], over: Partial<FrameLighting> = {}): FrameRequest {
  return { ...baseFrame(n), lighting: lightingOf(look, over), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) } };
}

/** A sample of a drawn quad at view z = `z`: its colour from `litFragment` at the pixel's world position. */
function litSample(name: string, f: FrameRequest, x: number, y: number, z: number, entityId: number, i: Omit<FragmentInputs, 'position'>): ConformanceSample {
  return { name, x, y, entityId, color: litFragment(f, { ...i, position: pixelAt(x, y, z) }).color, depth: depthAt(z) };
}
/** A sample of the background: entity 0, depth 1, the sky of a lit frame (`background`). */
const skySample = (name: string, f: FrameRequest, x: number, y: number): ConformanceSample => ({ name, x, y, entityId: 0, color: background(f, x, y), depth: 1 });

/**
 * What a fragment of the unit quad (`texturedQuad`, a `pms1` mesh) carries besides its material: the stored vertex normal
 * +Z and tangent +X with sign +1, turned by no row (the rows here only translate and scale).
 */
const QUAD_FRAGMENT = { vertexNormal: [0, 0, 1] as [number, number, number], tangent: { direction: [1, 0, 0] as [number, number, number], sign: 1 } };

/** The largest channel difference between two colours. */
const apart = (a: readonly number[], b: readonly number[]): number => Math.max(...[0, 1, 2].map((k) => Math.abs(a[k] - b[k])));

/* ------------------------------------------------------------------------------------------------- the cases */

/** A lit case: its resources and world, its views with their samples, and what else it checks. */
export interface LitCase extends DrawnStep {
  views: ConformanceView[];
  /** Checked before anything is drawn: why the case would not tell a wrong executor from a right one, or nothing. */
  meaningless?: string;
  /** Checked after the views: rows skipped as the case expects, per view, in order. */
  skipped?: number[];
  /** Checked after every view was captured and its samples compared: what the captures together must show. */
  check?: (captures: Capture[]) => { ok: boolean; detail: string };
}
type Case = LitCase;

function skyPerspective(): Case {
  // A camera 1.7 m up looking toward the horizon with the sun half behind it: the ground, the horizon, the open sky and
  // the glow all fall in one 64 x 48 frame of 70 degrees.
  const viewport = { width: 64, height: 48 };
  const corners: [number, number][] = [[0, 0], [63, 0], [0, 47], [63, 47], [32, 24], [32, 4]];
  const views = LOOK_LIST.map((look, k): ConformanceView => {
    const frame: FrameRequest = {
      ...baseFrame(701 + k, viewport), view: lookTo([0, 1.7, 0], [0.3, 0.05, 1], [0, 1, 0]), projection: perspective(1.2, 64 / 48, 0.1, 500),
      lighting: lightingOf(look), draw: { handles: new Uint32Array(0), lods: new Uint8Array(0) },
    };
    return { frame, samples: corners.map(([x, y]) => skySample(`${look} sky at ${x}, ${y}`, frame, x, y)) };
  });
  const spread = Math.max(...views.flatMap((v) => v.samples.map((s) => apart(s.color, v.samples[4].color))));
  return {
    resources: { seq: 1, commands: [] }, world: emptyBatch(1), views,
    ...(spread > 24 ? {} : { meaningless: `the sky's expected colours differ by ${spread} at most: one ray for every pixel would pass` }),
  };
}

/** A terrain-layout quad of side 4 in its local x, y plane: position f32 x3 and uv f32 x2 a vertex, two triangles. */
function terrainQuad(id: number): MeshCommand {
  const corners = [[-2, -2, 0, 0, 1], [2, -2, 0, 1, 1], [2, 2, 0, 1, 0], [-2, 2, 0, 0, 0]];
  return {
    op: 'createMesh', id, layout: 'terrain', vertices: new Uint8Array(Float32Array.from(corners.flat()).buffer),
    decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] },
    lods: [{ indices: Uint16Array.of(0, 1, 2, 0, 2, 3), parts: Uint32Array.of(0, 6) }],
  };
}

function terrainLit(): Case {
  const base: Rgba = [118, 104, 70, 255];
  const normal: Rgba = [150, 225, 165, 255];
  const orm: Rgba = [230, 210, 0, 255];
  const light: Rgba = [40, 170, 0, 255];
  const material: MaterialCommand = { ...flatMaterial(1, [255, 255, 255, 255]), textures: [2, 3, 4, 0, 5], normalSpace: 'world', family: 'ground' };
  const { world, handles } = worldOf([{ entity: 901, mesh: 1, material: 1, at: translateScale(0, 0, -5, 1) }]);
  const inputs: Omit<FragmentInputs, 'position'> = {
    material, texels: { baseColor: base, normal, orm, light }, tint: WHITE, light: [255, 255],
  };
  const frames = [
    ...LOOK_LIST.map((look, k) => litFrame(711 + k, look, handles)),
    { ...litFrame(713, 'realistic-v1', handles), debugOutput: { kind: 'normal' as const } },
    { ...litFrame(714, 'realistic-v1', handles), debugOutput: { kind: 'visibility' as const } },
  ];
  return {
    resources: { seq: 1, commands: [terrainQuad(1), flatTexture(2, base, true), flatTexture(3, normal, false), flatTexture(4, orm, false), flatTexture(5, light, false), material] },
    world,
    views: frames.map((frame) => ({
      frame,
      samples: [[16, 16], [48, 40]].map(([x, y]) => litSample(`terrain at ${x}, ${y}${frame.debugOutput ? ` (${frame.debugOutput.kind})` : ` (${frame.lighting!.look})`}`, frame, x, y, -5, 901, inputs)),
    })),
  };
}

function normalMipBias(): Case {
  const look = LOOKS['stylised-v1'];
  const sun = referenceLight(look).sunDirection;
  // Level 0 faces away from the sun, every other level toward it, so the band and the Lambert term tell them apart: on
  // the quad facing the camera the stylised band normal (bent a fifth of the way to the texel since R48) falls in the
  // middle band at level 0 and in the top band above it.
  const fine: Rgba = [Math.round((-sun[0] * 0.5 + 0.5) * 255), Math.round((-sun[1] * 0.5 + 0.5) * 255), Math.round((-sun[2] * 0.5 + 0.5) * 255), 255];
  const coarse: Rgba = [Math.round((sun[0] * 0.5 + 0.5) * 255), Math.round((sun[1] * 0.5 + 0.5) * 255), Math.round((sun[2] * 0.5 + 0.5) * 255), 255];
  // 32 x 32 on a 32-pixel quad: one texel a pixel, so the fine sample is level 0 and the biased one `normalMipBias` up.
  const texture = rgba8Texture(2, 32, 32, false, (_x, _y, level) => (level === 0 ? fine : coarse), 6);
  const material: MaterialCommand = { ...flatMaterial(1, [200, 190, 170, 255]), textures: [0, 2, 0, 0, 0], normalSpace: 'world', wrap: 'clamp' };
  const { world, handles } = worldOf([{ entity: 911, mesh: 1, material: 1, at: LEFT() }]);
  const bias = 'normalMipBias' in look.params ? look.params.normalMipBias : 0;
  const views = LOOK_LIST.map((id, k): ConformanceView => {
    const frame = litFrame(721 + k, id, handles, SUN_ONLY);
    const biased = id === 'stylised-v1' && bias >= 1;
    const texels = { normal: fine, ...(biased ? { normalCoarse: coarse } : {}) };
    return { frame, samples: [litSample(`${id}: the normal texture ${biased ? `${bias} levels up` : 'at level 0'}`, frame, 16, 32, -5, 911, { material, texels, tint: WHITE, light: [255, 255], ...QUAD_FRAGMENT })] };
  });
  // The wrong level must give another colour in both looks, or the case proves nothing.
  const wrong = LOOK_LIST.map((id, k) => {
    const f = views[k].frame;
    const texels = id === 'stylised-v1' ? { normal: fine } : { normal: coarse };
    return apart(litFragment(f, { material, texels, tint: WHITE, light: [255, 255], ...QUAD_FRAGMENT, position: pixelAt(16, 32, -5) }).color, views[k].samples[0].color);
  });
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, texture, material] }, world, views,
    ...(Math.min(...wrong) > 12 ? {} : { meaningless: `the wrong level differs by only ${wrong.join(' and ')} in the two looks` }),
  };
}

function maskedLit(): Case {
  // White, opaque in its left four columns and transparent in its right four, over the whole viewport with nothing behind.
  const half = rgba8Texture(2, 8, 8, true, (x) => [255, 255, 255, x < 4 ? 255 : 0]);
  const material: MaterialCommand = { ...maskedMaterial(1, [180, 140, 90, 255], 2, 0.5), wrap: 'clamp' };
  const { world, handles } = worldOf([{ entity: 921, mesh: 1, material: 1, at: FULL() }]);
  const views = LOOK_LIST.map((look, k): ConformanceView => {
    const frame = litFrame(731 + k, look, handles);
    return {
      frame,
      samples: [
        litSample(`${look}: alpha 255, covered`, frame, 16, 32, -5, 921, { material, texels: { baseColor: WHITE }, tint: WHITE, light: [255, 255], ...QUAD_FRAGMENT }),
        skySample(`${look}: alpha 0, cut: the sky`, frame, 48, 32),
      ],
    };
  });
  return { resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, half, material] }, world, views };
}

function waterMipBias(): Case {
  // Level 0 faces the camera; every other level leans 0.8 toward -x in tangent space: under the reference light the sky
  // the water reflects then differs, so the colour tells the levels apart (by 92 and 79, measured from waterFragment).
  const fine: Rgba = [128, 128, 255, 255];
  const coarse: Rgba = [Math.round((-0.8 * 0.5 + 0.5) * 255), 128, Math.round((0.6 * 0.5 + 0.5) * 255), 255];
  // 32 x 32 on a 32-pixel quad: one texel a pixel, so sample a is at level 0 + bias and sample b, at twice uv, one level up.
  const texture = rgba8Texture(2, 32, 32, false, (_x, _y, level) => (level === 0 ? fine : coarse), 6);
  const water: MaterialCommand = { ...flatMaterial(1, [255, 255, 255, 255]), textures: [0, 2, 0, 0, 0], normalSpace: 'tangent', kind: 'water' };
  const { world, handles } = worldOf([{ entity: 941, mesh: 1, material: 1, at: LEFT() }]);
  const at = (f: FrameRequest, normalA: Rgba, normalB: Rgba): [number, number, number] =>
    waterFragment(f, { texels: { normalA, normalB }, depthAlpha: 1, light: [255, 255], position: pixelAt(16, 32, -5), ...QUAD_FRAGMENT }).color;
  const views = LOOK_LIST.map((id, k): ConformanceView => {
    const frame = litFrame(744 + k, id, handles);
    const bias = 'normalMipBias' in LOOKS[id].params ? LOOKS[id].params.normalMipBias : 0;
    const first = bias >= 1 ? coarse : fine;
    return {
      frame,
      samples: [{ name: `${id}: the wave samples at levels ${bias} and ${bias + 1}`, x: 16, y: 32, entityId: 941, color: at(frame, first, coarse), depth: depthAt(-5) }],
    };
  });
  // The other answer, the bias ignored (stylised) or applied where the look has none (realistic), must give another colour.
  const wrong = LOOK_LIST.map((id, k) => apart(at(views[k].frame, id === 'stylised-v1' ? fine : coarse, coarse), views[k].samples[0].color));
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, texture, water] }, world, views,
    ...(Math.min(...wrong) > 12 ? {} : { meaningless: `the other level differs by only ${wrong.join(' and ')} in the two looks` }),
  };
}

function waterPaths(): Case {
  // The water's base-colour texture holds (70, 130, 150); its factor is white, so unlit it draws the texel as it is.
  const texel: Rgba = [70, 130, 150, 255];
  const water: MaterialCommand = { ...flatMaterial(2, [255, 255, 255, 255]), textures: [2, 0, 0, 0, 0], kind: 'water' };
  const stone: MaterialCommand = flatMaterial(1, [150, 140, 130, 255]);
  const { world, handles } = worldOf([{ entity: 931, mesh: 1, material: 1, at: LEFT() }, { entity: 932, mesh: 1, material: 2, at: RIGHT() }]);
  const lit = litFrame(741, 'realistic-v1', handles);
  const unlit: FrameRequest = { ...baseFrame(742), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(2) } };
  // The stored-role output shows a role's stored texels, whatever the material's kind: the water row draws its texel.
  const role: FrameRequest = { ...litFrame(743, 'realistic-v1', handles), debugOutput: { kind: 'role', role: 'baseColor' } };
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, flatTexture(2, texel, true), stone, water] }, world,
    views: [
      {
        frame: lit,
        samples: [
          litSample('a standard row, lit', lit, 16, 32, -5, 931, { material: stone, texels: {}, tint: WHITE, light: [255, 255], ...QUAD_FRAGMENT }),
          {
            name: 'the water row, lit: the water path', x: 48, y: 32, entityId: 932, depth: depthAt(-5),
            color: waterFragment(lit, { texels: {}, depthAlpha: 1, light: [255, 255], position: pixelAt(48, 32, -5), ...QUAD_FRAGMENT }).color,
          },
        ],
      },
      { frame: unlit, samples: [{ name: 'the water row, unlit: its base colour', x: 48, y: 32, entityId: 932, color: [texel[0], texel[1], texel[2]], depth: depthAt(-5) }] },
      {
        frame: role,
        samples: [
          { name: 'the water row under the stored-role output: its stored texel', x: 48, y: 32, entityId: 932, color: [texel[0], texel[1], texel[2]], depth: depthAt(-5) },
          { name: 'the standard row under the stored-role output: no texture in the role', x: 16, y: 32, entityId: 931, color: [255, 0, 255], depth: depthAt(-5) },
        ],
      },
    ],
    skipped: [0, 0, 0],
  };
}

const BUILD: Record<LitCaseName, () => Case> = {
  'sky-perspective': skyPerspective, 'terrain-lit': terrainLit, 'normal-mip-bias': normalMipBias, 'masked-lit': maskedLit, 'water-paths': waterPaths,
  'water-mip-bias': waterMipBias,
  'shadow-kernel': shadowKernel, 'shadow-biases': shadowBiases, 'shadow-equality': shadowEquality, 'shadow-fade-position': shadowFadePosition, 'shadow-fade-path': shadowFadePath,
  'masked-mips': maskedMips, 'degenerate-light': degenerateLight,
};

/**
 * Runs every case on `make()`'s executor, each from a fresh init with `init()`'s options; destroys the executor at the
 * end. A case that throws is a failed case with the error as its detail.
 */
export async function runLitCases(make: () => Promise<Executor>, init: () => ExecutorInit): Promise<{ results: LitCaseResult[]; info?: ExecutorInfo }> {
  const ex = await make();
  const results: LitCaseResult[] = [];
  let info: ExecutorInfo | undefined;
  try {
    for (const name of LIT_CASES) {
      try {
        const c = BUILD[name]();
        if (c.meaningless) throw new Error(`the case is not meaningful: ${c.meaningless}`);
        ex.destroy();
        const r = await ex.init(init());
        expect(r.ok, `the case's init failed: ${json(r)}`);
        info = r.info;
        const applied = await ex.applyResources(c.resources);
        expect(applied.ok, `the case's resources answered ${json(applied)}`);
        const w = ex.applyWorld(c.world);
        expect(w.ok, `the case's world answered ${json(w)}`);
        const notes: string[] = [];
        const captures: Capture[] = [];
        for (const [k, v] of c.views.entries()) {
          const captured = await ex.capture(v.frame);
          captures.push(captured);
          const off = compareView(captured, v, true);
          expect(off.length === 0, `frame ${v.frame.frame}: ${off.join('; ')}`);
          const s = ex.stats();
          if (c.skipped) expect(s.skippedInstances === c.skipped[k], `frame ${v.frame.frame}: skippedInstances ${s.skippedInstances}, not ${c.skipped[k]}`);
          if (v.frame.shadow) expect(s.passes.shadow !== undefined, `frame ${v.frame.frame}: a frame with a shadow block reported no shadow pass`);
        }
        notes.push(`${c.views.length} frames, ${ex.stats().pipelines ?? '?'} pipelines`);
        if (c.check) {
          const r = c.check(captures);
          expect(r.ok, r.detail);
          notes.push(r.detail);
        }
        results.push({ name, ok: true, detail: notes.join('; ') });
      } catch (e) {
        results.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e) });
      }
    }
  } finally {
    ex.destroy();
  }
  return info === undefined ? { results } : { results, info };
}
