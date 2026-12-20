/**
 * Lit cases of the shadow map and of degenerate light (phase 3 Task 10b): what the executor contract states and no
 * conformance step pins, and the plan's Review Focus 1, 3 and 4, each checked in a real browser from a fresh init with
 * every expected colour computed by `litFragment` of `@pof-std/engine-render3d` over a shadow map the case states
 * (`shadowReceive` is the arithmetic). The visibility debug output writes the sun visibility as grey, so a shadow case
 * reads the map's answer directly.
 *
 *  - `shadow-kernel`: the 3 by 3 filter is nine whole-texel comparisons weighed by the quadratic weights of the receiver's
 *    place in its texel (`shadowFilterWeights`; at a texel's centre 1/8, 3/4 and 1/8 per axis): a receiver beside a
 *    caster's edge reads 1/8 or 7/8, at its corner 15/64, where an equal-weight average would read 3/9, 6/9 and 5/9; and a
 *    tap outside the map is lit (a receiver on the map's first column under a caster that covers the whole map reads 1/8,
 *    its corner 15/64).
 *  - `shadow-biases`: both biases at their stated size, in metres converted by the length of the projection's depth row
 *    (0.1 here): a caster 0.24 m in front of the receiver leaves it lit and one 0.36 m in front shadows it, with a depth
 *    bias of 0.3 m alone, a normal offset of 0.3 m alone, and both at 0.15 m.
 *  - `shadow-fade-position`: the fade weight is measured at the receiver's own position, before the normal offset: a
 *    receiver whose normal leans across the map, where the offset position sits deep in the fade band and its own does not.
 *  - `shadow-fade-path` (Review Focus 4): a camera that moves one texel a frame with the map, so a receiver under a caster
 *    crosses the fade band and leaves the map; every frame is held to its expected colour, and the largest frame-to-frame
 *    change of that world point's colour is bounded, where a map without the fade would pop by far more.
 *  - `masked-mips` (Review Focus 3): a thin masked feature whose texture levels cover less and less, drawn at three
 *    scales so it is sampled at levels 0, 1 and 2 and cut at level 3: the capture's colour and entity ids agree with each
 *    other, and the shadow it casts is the shadow of exactly the pixels the id pass shows covered.
 *  - `degenerate-light` (Review Focus 1): a sun below the horizon, roughness 0 and 1, metallic 1, a surface facing away
 *    from the sun and a view grazing the surface, in both looks, one frame with a shadow block: every colour is the
 *    reference's, so finite.
 *
 * Pure apart from the executor it is given; the world frame runs it (`mode=lit-cases`).
 */
import {
  CONFORMANCE_FAR, CONFORMANCE_NEAR, WHITE, depthAt, flatMaterial, lightingOf, litFragment, maskedMaterial, multiply, ortho, rgba8Texture,
  shadowFilterWeights, texturedQuad, translateScale, worldOf, ROW_PART, SUN_ONLY,
} from '@pof-std/engine-render3d';
import type {
  ConformanceSample, ConformanceView, Executor, FrameLighting, FrameRequest, FrameShadow, FragmentInputs, MaterialCommand, MeshCommand, Row,
} from '@pof-std/engine-render3d';
import { LOOK_IDS, type LookId, type Vec3 } from '@pof-std/engine-materials';
import type { LitCase } from './litCases.ts';

type Rgba = readonly [number, number, number, number];
const PLASTER: Rgba = [233, 227, 213, 255];
const ROUGH: Rgba = [255, 255, 0, 255];
/** The 64 x 64 frame's projection, which the map shares where a case says so: 16 pixels (texels) a metre. */
const SIDE = 64;
const view4 = (): Float32Array => ortho(-2, 2, -2, 2, CONFORMANCE_NEAR, CONFORMANCE_FAR);
/** The sun of the shadow cases: it lights the receivers; the map's own projection looks down -Z whatever the sun is. */
const SHADOW_LIGHT: Partial<FrameLighting> = { ...SUN_ONLY, sunDirection: [0, 0.6, 0.8] };
const VISIBILITY = { kind: 'visibility' as const };

/** The world position of the centre of pixel (x, y) of a frame whose orthographic window is `w` x `h` metres at `width` x `height` pixels around (cx, cy), on view z = `z`. */
function pixelOf(x: number, y: number, z: number, o: { cx?: number; w?: number; h?: number; width?: number; height?: number } = {}): Vec3 {
  const { cx = 0, w = 4, h = 4, width = SIDE, height = SIDE } = o;
  return [cx + ((x + 0.5) / width) * w - w / 2, h / 2 - ((y + 0.5) / height) * h, z];
}

/** A caster as the map sees it: a rectangle facing the light at view z, `covers` where its coverage reaches. */
interface MapCaster { x0: number; x1: number; y0: number; y1: number; z: number; covers?: (tx: number, ty: number) => boolean }

/**
 * The map a set of casters leaves under the projection `m` (an orthographic projection looking down -Z, its window
 * `left..left + 4` by `-2..2` over `size` texels): at each texel the depth of the nearest caster over its centre, 1 where
 * there is none. The depth is the projection's own, as an executor's map stores it.
 */
function mapOf(m: Float32Array, size: number, casters: readonly MapCaster[], left = -2): (tx: number, ty: number) => number {
  return (tx, ty) => {
    const x = left + ((tx + 0.5) / size) * 4;
    const y = 2 - ((ty + 0.5) / size) * 4;
    let depth = 1;
    for (const c of casters) {
      if (x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1 && (c.covers?.(tx, ty) ?? true)) depth = Math.min(depth, m[10] * c.z + m[14]);
    }
    return depth;
  };
}

/** The shadow block of a case: the map shares the frame's projection unless `m` says otherwise. */
const block = (o: Partial<Omit<FrameShadow, 'draw'>> = {}): Omit<FrameShadow, 'draw'> =>
  ({ viewProjection: view4(), mapSize: SIDE, texelWorld: 4 / SIDE, depthBias: 0.05, normalBias: 0.02, fadeStart: 0.99, ...o });

const castersOf = (handles: readonly number[]): FrameShadow['draw'] =>
  ({ handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length), parts: new Uint16Array(handles.length).fill(ROW_PART) });

/** The receiver's fragment inputs: plaster, fully rough, the row's sun sample `sun`; the unit quad's vertex normal `normal`. */
function receiver(material: MaterialCommand, sun: number, normal: Vec3 = [0, 0, 1]): Omit<FragmentInputs, 'position'> {
  return { material, texels: {}, tint: WHITE, light: [sun, 255], vertexNormal: normal, tangent: { direction: [1, 0, 0], sign: 1 } };
}

/** A sample of the receiver at pixel (x, y): what `litFragment` gives there under the map `stored`. */
function receiverSample(name: string, f: FrameRequest, x: number, y: number, z: number, entity: number, i: Omit<FragmentInputs, 'position'>, stored: (tx: number, ty: number) => number, at = pixelOf(x, y, z)): ConformanceSample {
  return { name, x, y, entityId: entity, color: litFragment(f, { ...i, position: at, shadowMap: stored }).color, depth: depthAt(z) };
}

const grey = (s: ConformanceSample): number => s.color[0];

/* ------------------------------------------------------------------------------------------------- the cases */

export function shadowKernel(): LitCase {
  // A receiver over the whole frame at z = -6 and two casters at z = -3 that are not drawn: the left half's square (x -2..0,
  // y -1..1), and in the second view a square over the whole map. The map is the frame's projection, one texel a pixel.
  const material: MaterialCommand = { ...flatMaterial(1, [...PLASTER]), textures: [0, 0, 0, 0, 0] };
  const inputs = receiver(material, 255);
  const rows: Row[] = [
    { entity: 951, mesh: 1, material: 1, at: translateScale(0, 0, -6, 4) },
    { entity: 952, mesh: 1, material: 1, at: translateScale(-1, 0, -3, 2) },
    { entity: 953, mesh: 1, material: 1, at: translateScale(0, 0, -3, 6) },
  ];
  const { world, handles } = worldOf(rows);
  const m = view4();
  const half = mapOf(m, SIDE, [{ x0: -2, x1: 0, y0: -1, y1: 1, z: -3 }]);
  const whole = mapOf(m, SIDE, [{ x0: -3, x1: 3, y0: -3, y1: 3, z: -3 }]);
  const frame = (n: number, caster: number): FrameRequest => ({
    ...baseLit(n, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), debugOutput: VISIBILITY, shadow: { ...block(), draw: castersOf([handles[caster]]) },
  });
  const f1 = frame(751, 1);
  const f2 = frame(752, 2);
  const views: ConformanceView[] = [
    {
      frame: f1,
      samples: ([[30, 32, 'nothing lit'], [31, 32, 'its right column lit, 1/8'], [32, 32, 'its left column shadowed, 7/8 lit'], [33, 32, 'all lit'], [20, 16, 'its upper row lit, 1/8, at the caster\'s top edge'], [31, 16, '15/64 lit, at its corner']] as const)
        .map(([x, y, what]) => receiverSample(`beside the caster's edge at ${x}, ${y}: ${what}`, f1, x, y, -6, 951, inputs, half)),
    },
    {
      frame: f2,
      samples: ([[0, 32, '1/8: the column outside the map is lit'], [0, 0, '15/64: the corner\'s five taps outside the map are lit'], [1, 32, 'nothing: every tap inside']] as const)
        .map(([x, y, what]) => receiverSample(`under a caster over the whole map at ${x}, ${y}: ${what}`, f2, x, y, -6, 951, inputs, whole)),
    },
  ];
  // The expected greys must be the weights they claim, or the case proves nothing about the filter. Every pixel centre is
  // a texel centre here (one texel a pixel), so the weights are those of f = 0: w = (1/8, 3/4, 1/8).
  const w = shadowFilterWeights(0);
  const corner = w[0] + w[2] * (w[1] + w[2]);
  const want = [0, w[2], 1 - w[0], 1, w[0], corner, w[0], corner, 0].map((v) => Math.round(v * 255));
  const got = views.flatMap((v) => v.samples.map(grey));
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, material] }, world, views,
    ...(got.every((g, i) => g === want[i]) ? {} : { meaningless: `the expected visibilities are ${got.join(', ')}, not the filter's weights ${want.join(', ')}` }),
  };
}

export function shadowBiases(): LitCase {
  // A receiver at z = -6 over the frame; two casters not drawn, the left one 0.24 m in front of it, the right one 0.36 m.
  // The projection's depth row has length 0.1 (10 m of depth), so the biases in metres become a tenth of that in depth.
  const material = flatMaterial(1, [...PLASTER]);
  const inputs = receiver(material, 255);
  const { world, handles } = worldOf([
    { entity: 961, mesh: 1, material: 1, at: translateScale(0, 0, -6, 4) },
    { entity: 962, mesh: 1, material: 1, at: translateScale(-1, 0, -6 + 0.24, 2) },
    { entity: 963, mesh: 1, material: 1, at: translateScale(1, 0, -6 + 0.36, 2) },
  ]);
  const stored = mapOf(view4(), SIDE, [{ x0: -2, x1: 0, y0: -1, y1: 1, z: -6 + 0.24 }, { x0: 0, x1: 2, y0: -1, y1: 1, z: -6 + 0.36 }]);
  const biases: [number, number, string][] = [[0.3, 0, 'depth bias 0.3 m alone'], [0, 0.3, 'normal offset 0.3 m alone'], [0.15, 0.15, 'both at 0.15 m']];
  const views = biases.map(([depthBias, normalBias, what], k): ConformanceView => {
    const f: FrameRequest = {
      ...baseLit(761 + k, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), debugOutput: VISIBILITY,
      shadow: { ...block({ depthBias, normalBias }), draw: castersOf([handles[1], handles[2]]) },
    };
    return {
      frame: f,
      samples: [
        receiverSample(`${what}: a caster 0.24 m in front leaves the receiver lit`, f, 16, 32, -6, 961, inputs, stored),
        receiverSample(`${what}: a caster 0.36 m in front shadows it`, f, 48, 32, -6, 961, inputs, stored),
      ],
    };
  });
  const got = views.flatMap((v) => v.samples.map(grey));
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, material] }, world, views,
    ...(got.every((g, i) => g === (i % 2 === 0 ? 255 : 0)) ? {} : { meaningless: `the expected visibilities are ${got.join(', ')}, not lit then shadowed` }),
  };
}

/**
 * At equality the receiver is lit. A receiver that is its own caster, with both biases 0, under a map whose projection
 * puts it at depth exactly 0.5 in float32 (`ortho(-2, 2, -2, 2, 1, 5)` at z = -3: -0.25 x -3 - 0.25): its shadow depth
 * equals what it stored, so every tap is lit. An executor that shadows at equality reads 0 there.
 */
export function shadowEquality(): LitCase {
  const material = flatMaterial(1, [...PLASTER]);
  const inputs = receiver(material, 255);
  const { world, handles } = worldOf([{ entity: 1011, mesh: 1, material: 1, at: translateScale(0, 0, -3, 4) }]);
  const m = ortho(-2, 2, -2, 2, 1, 5);
  const stored = mapOf(m, SIDE, [{ x0: -2, x1: 2, y0: -2, y1: 2, z: -3 }]);
  const f: FrameRequest = {
    ...baseLit(1011, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), debugOutput: VISIBILITY,
    shadow: { ...block({ viewProjection: m, depthBias: 0, normalBias: 0, fadeStart: 0.99 }), draw: castersOf([handles[0]]) },
  };
  const samples = [[16, 16], [32, 32], [48, 40]].map(([x, y]) => receiverSample(`its own caster at ${x}, ${y}: lit at equality`, f, x, y, -3, 1011, inputs, stored));
  for (const s of samples) s.depth = undefined;
  const exact = Math.fround(m[10]) * -3 + Math.fround(m[14]) === 0.5 && stored(32, 32) === 0.5;
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, material] }, world, views: [{ frame: f, samples }],
    ...(exact && samples.every((s) => grey(s) === 255) ? {} : { meaningless: 'the receiver\'s depth is not exactly 0.5 in float32, or the reference does not light it' }),
  };
}

export function shadowFadePosition(): LitCase {
  // A receiver over the frame whose vertex normal leans toward +X (0.6, 0, 0.8), under a caster over the whole map. With a
  // normal offset of 1 m the lookup moves 0.6 m across the map (0.3 in clip x) and 0.8 m toward the light. At clip x 0.6
  // the receiver's own edge is below fadeStart 0.7 (no fade: the map's 0, shadowed) and the moved one, 0.9, deep in the
  // band (a fade of two thirds toward the baked 1).
  const lean: Vec3 = [0.6, 0, 0.8];
  const material = flatMaterial(1, [...PLASTER]);
  const { world, handles } = worldOf([
    { entity: 971, mesh: 2, material: 1, at: translateScale(0, 0, -6, 4) },
    { entity: 972, mesh: 1, material: 1, at: translateScale(0, 0, -3, 8) },
  ]);
  const stored = mapOf(view4(), SIDE, [{ x0: -4, x1: 4, y0: -4, y1: 4, z: -3 }]);
  const f: FrameRequest = {
    ...baseLit(771, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), debugOutput: VISIBILITY,
    shadow: { ...block({ normalBias: 1, depthBias: 0.05, fadeStart: 0.7 }), draw: castersOf([handles[1]]) },
  };
  // The pixel column whose centre sits at clip x 0.6: x = 1.2 m.
  const column = Math.round(((1.2 + 2) / 4) * SIDE - 0.5);
  const stored6 = (v: Vec3): Vec3 => {
    const l = Math.hypot(...v);
    return [Math.round((v[0] / l) * 127) / 127, Math.round((v[1] / l) * 127) / 127, Math.round((v[2] / l) * 127) / 127];
  };
  const q = stored6(lean);
  const n: Vec3 = [q[0] / Math.hypot(...q), q[1] / Math.hypot(...q), q[2] / Math.hypot(...q)];
  const inputs = receiver(material, 255, n);
  const samples = [20, 32, 44].map((y) => receiverSample(`own edge 0.6 at ${column}, ${y}: shadowed, no fade`, f, column, y, -6, 971, inputs, stored));
  // What the fade measured at the moved position would give (the map's 0 blended toward the baked 1): the case must tell
  // the two readings apart. The projection's x row is 0.5 a metre.
  const movedEdge = Math.abs((pixelOf(column, 32, -6)[0] + n[0] * 1) * 0.5);
  const wrong = Math.round(Math.min(1, Math.max(0, (movedEdge - 0.7) / 0.3)) * 255);
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, texturedQuad(2, lean) as MeshCommand, material] }, world, views: [{ frame: f, samples }],
    ...(samples.every((s) => grey(s) === 0) && wrong > 120 ? {} : { meaningless: `own-position readings ${samples.map(grey).join(', ')}, moved-position reading ${wrong}` }),
  };
}

/**
 * Review Focus 4. A 128 x 64 camera over 8 m by 4 m moves one texel (1/16 m) a frame along +X, and the map, 4 m and 64
 * texels wide, moves with it (its window the camera's middle half). A receiver at z = -6 with a baked sun sample of 255; a
 * 1 m caster at z = -3 over x 0..1 that is not drawn. The world point P = (0.53125, 0, -6), under the caster, sits on a
 * pixel centre in every frame. Over the frames its edge in the map runs from 0.27 to 1.27: shadowed by the map, then the
 * fade band (fadeStart 0.5, so 0.5 .. 1) blends it to the baked value, then it is outside the map. The bound is the
 * largest change the reference itself shows between two frames, plus the conformance tolerance; the case first checks
 * that a map without the fade (fadeStart 0.999) would change P by at least three times that bound in one frame.
 */
export function shadowFadePath(): LitCase {
  const material = flatMaterial(1, [...PLASTER]);
  const inputs = receiver(material, 255);
  const { world, handles } = worldOf([
    { entity: 981, mesh: 1, material: 1, at: translateScale(0, 0, -6, 16) },
    { entity: 982, mesh: 1, material: 1, at: translateScale(0.5, 0, -3, 1) },
  ]);
  const P: Vec3 = [0.53125, 0, -6];
  const step = 4 / SIDE;
  const frames = Array.from({ length: 49 }, (_, k) => k);
  const viewOf = (k: number, fadeStart: number): { frame: FrameRequest; sample: ConformanceSample } => {
    const cx = k * step;
    const move = translateScale(-cx, 0, 0, 1);
    const m = multiply(view4(), move);
    const stored = mapOf(m, SIDE, [{ x0: 0, x1: 1, y0: -0.5, y1: 0.5, z: -3 }], cx - 2);
    const f: FrameRequest = {
      ...baseLit(781 + k, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), viewport: { width: 128, height: 64 }, view: move,
      projection: ortho(-4, 4, -2, 2, CONFORMANCE_NEAR, CONFORMANCE_FAR),
      shadow: { ...block({ viewProjection: m, fadeStart }), draw: castersOf([handles[1]]) },
    };
    const x = Math.round(((P[0] - cx + 4) / 8) * 128 - 0.5);
    return { frame: f, sample: receiverSample(`P in frame ${k}`, f, x, 32, -6, 981, inputs, stored, pixelOf(x, 32, -6, { cx, w: 8, width: 128 })) };
  };
  const path = frames.map((k) => viewOf(k, 0.5));
  const largest = (s: ConformanceSample[]): number => Math.max(...s.slice(1).map((c, i) => Math.max(...[0, 1, 2].map((a) => Math.abs(c.color[a] - s[i].color[a])))));
  const expected = largest(path.map((p) => p.sample));
  // Without the fade (fadeStart just below 1) P would jump from the map's shadow to the baked light in one frame.
  const pop = largest(frames.map((k) => viewOf(k, 0.999).sample));
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, material] }, world,
    views: path.map((p) => ({ frame: p.frame, samples: [p.sample] })),
    ...(pop >= 3 * (expected + 6) ? {} : { meaningless: `without the fade P would change by ${pop} in one frame, not three times the bound ${expected + 6}` }),
    check: (captures) => {
      const got = captures.map((c, k) => {
        const s = path[k].sample;
        const i = (s.y * 128 + s.x) * 4;
        return [c.color[i], c.color[i + 1], c.color[i + 2]];
      });
      const change = Math.max(...got.slice(1).map((c, i) => Math.max(...[0, 1, 2].map((a) => Math.abs(c[a] - got[i][a])))));
      return change <= expected + 6
        ? { ok: true, detail: `largest frame-to-frame change of P ${change} (expected ${expected}; without the fade ${pop})` }
        : { ok: false, detail: `P changed by ${change} in one frame, more than ${expected + 6} (the expected ${expected} plus the tolerance); without the fade it would be ${pop}` };
    },
  };
}

/**
 * Review Focus 3. A 64 x 64 texture whose levels hold a vertical stripe that thins out: opaque 2 texels wide at level 0,
 * 1 texel at level 1, alpha 0.5 at level 2 and 0.25 at level 3 (cut by the cutoff 0.4). The caster quad is drawn at 4, 2,
 * 1 and 0.5 m (64, 32, 16 and 8 pixels across its 64 texels): levels 0, 1, 2 and 3. Each scale is two frames: unlit, the
 * caster drawn (its coverage in the colour and the ids), and lit, the caster cast onto a receiver behind it under a map
 * that shares the frame's projection, so the map's texels are the frame's pixels and both passes sample the same level.
 */
export function maskedMips(): LitCase {
  const stripe = (x: number, level: number, size: number): number => {
    if (level === 0) return x === 31 || x === 32 ? 255 : 0;
    const centre = size / 2;
    if (level === 1) return x === centre ? 255 : 0;
    if (level === 2) return x === centre ? 128 : 0;
    return x === centre ? 64 : 0;
  };
  const texture = rgba8Texture(2, 64, 64, true, (x, _y, level) => [255, 255, 255, stripe(x, level, 64 >> level)], 7);
  const caster: MaterialCommand = { ...maskedMaterial(2, [200, 120, 60, 255], 2, 0.4), wrap: 'clamp' };
  const plain = flatMaterial(1, [...PLASTER]);
  const scales = [4, 2, 1, 0.5];
  const { world, handles } = worldOf([
    { entity: 991, mesh: 1, material: 1, at: translateScale(0, 0, -6, 4) },
    ...scales.map((s, k): Row => ({ entity: 992 + k, mesh: 1, material: 2, at: translateScale(0, 0, -3, s) })),
  ]);
  const views: ConformanceView[] = [];
  scales.forEach((_, k) => {
    const { lighting: _unlit, ...drawn } = baseLit(801 + 2 * k, 'realistic-v1', SHADOW_LIGHT, [handles[1 + k]]);
    views.push({ frame: drawn, samples: [] });
    views.push({
      frame: { ...baseLit(802 + 2 * k, 'realistic-v1', SHADOW_LIGHT, [handles[0]]), debugOutput: VISIBILITY, shadow: { ...block(), draw: castersOf([handles[1 + k]]) } },
      samples: [],
    });
  });
  const inputs = receiver(plain, 255);
  return {
    resources: { seq: 1, commands: [texturedQuad(1) as MeshCommand, texture, plain, caster] }, world, views,
    check: (captures) => {
      const notes: string[] = [];
      const covered: number[] = [];
      for (let k = 0; k < scales.length; k++) {
        const ids = captures[2 * k];
        const lit = captures[2 * k + 1];
        const entity = 992 + k;
        // The colour pass and the id pass agree: a covered pixel has the caster's id and its colour, a cut one id 0 and black.
        let disagree = 0;
        let count = 0;
        for (let i = 0; i < SIDE * SIDE; i++) {
          const on = ids.entityIds[i] === entity;
          if (on) count++;
          const black = ids.color[i * 4] === 0 && ids.color[i * 4 + 1] === 0 && ids.color[i * 4 + 2] === 0;
          if (on === black || (!on && ids.entityIds[i] !== 0)) disagree++;
        }
        if (disagree > 0) notes.push(`scale ${scales[k]} m: ${disagree} pixels where colour and id disagree`);
        covered.push(count);
        // The shadow is that of exactly the covered pixels: the map they leave, through the rule, at every receiver pixel.
        const casterDepth = depthAt(-3);
        const stored = (tx: number, ty: number): number => (ids.entityIds[ty * SIDE + tx] === entity ? casterDepth : 1);
        const f = views[2 * k + 1].frame;
        let off = 0;
        let worst = 0;
        for (let y = 0; y < SIDE; y++) {
          for (let x = 0; x < SIDE; x++) {
            const want = litFragment(f, { ...inputs, position: pixelOf(x, y, -6), shadowMap: stored }).color[0];
            const got = lit.color[(y * SIDE + x) * 4];
            if (Math.abs(got - want) > 1) off++;
            worst = Math.max(worst, Math.abs(got - want));
          }
        }
        if (off > 0) notes.push(`scale ${scales[k]} m: the shadow differs from the id pass's coverage at ${off} pixels (by up to ${worst} of 255)`);
      }
      // The feature must thin out across the levels and vanish at level 3, or the case proves nothing about the levels.
      const thins = covered[0] > 0 && covered[1] > 0 && covered[2] > 0 && covered[3] === 0;
      if (!thins) notes.push(`the covered pixel counts per level are ${covered.join(', ')}: the feature does not thin out as the case needs`);
      return notes.length === 0 ? { ok: true, detail: `covered pixels per level ${covered.join(', ')}; colour, id and shadow agree` } : { ok: false, detail: notes.join('; ') };
    },
  };
}

/** Review Focus 1: degenerate light in both looks; every colour is the reference's, so finite. */
export function degenerateLight(): LitCase {
  const below: Vec3 = [0, -0.3, Math.sqrt(1 - 0.09)];
  const mirror: Rgba = [255, 0, 0, 255];
  const rough: Rgba = [255, 255, 0, 255];
  const metal: Rgba = [255, 64, 255, 255];
  const orms = [mirror, rough, metal];
  const commands = [
    texturedQuad(1) as MeshCommand, texturedQuad(2, [0, 0, -1]) as MeshCommand, texturedQuad(3, [1, 0, 0]) as MeshCommand,
    ...orms.map((o, k) => rgba8Texture(10 + k, 4, 4, false, () => o, 3)),
    ...orms.map((_, k): MaterialCommand => ({ ...flatMaterial(1 + k, [...PLASTER]), textures: [0, 0, 10 + k, 0, 0] })),
  ];
  // Four quads across: roughness 0 facing the camera, roughness 1 facing away from it (and from the sun), metallic 1
  // facing the camera, and roughness 0 with its normal across the view (a grazing view).
  const quads: { entity: number; mesh: number; material: number; normal: Vec3; orm: Rgba; name: string }[] = [
    { entity: 1001, mesh: 1, material: 1, normal: [0, 0, 1], orm: mirror, name: 'roughness 0' },
    { entity: 1002, mesh: 2, material: 2, normal: [0, 0, -1], orm: rough, name: 'roughness 1, facing away' },
    { entity: 1003, mesh: 1, material: 3, normal: [0, 0, 1], orm: metal, name: 'metallic 1' },
    { entity: 1004, mesh: 3, material: 1, normal: [1, 0, 0], orm: mirror, name: 'roughness 0, a grazing view' },
  ];
  const { world, handles } = worldOf(quads.map((q, k) => ({ entity: q.entity, mesh: q.mesh, material: q.material, at: translateScale(-1.5 + k, 0, -5, 1) })));
  const views: ConformanceView[] = [];
  const lights: [string, Partial<FrameLighting>][] = [['the reference sun', {}], ['a sun below the horizon', { sunDirection: below }]];
  let n = 821;
  for (const look of LOOK_IDS as readonly LookId[]) {
    for (const [what, over] of lights) {
      for (const shadowed of [false, true]) {
        if (shadowed && what === 'the reference sun') continue;
        const f: FrameRequest = {
          ...baseLit(n++, look, over, handles),
          ...(shadowed ? { shadow: { ...block({ depthBias: 0.05, normalBias: 0.02, fadeStart: 0.5 }), draw: castersOf(handles) } } : {}),
        };
        views.push({
          frame: f,
          samples: quads.map((q, k) => {
            const x = Math.round(((-1.5 + k + 2) / 4) * SIDE - 0.5);
            const color = litFragment(f, {
              material: commands[3 + 3 + q.material - 1] as MaterialCommand, texels: { orm: q.orm }, tint: WHITE, light: [255, 255],
              position: pixelOf(x, 32, -5), vertexNormal: q.normal, tangent: { direction: [1, 0, 0], sign: 1 },
              ...(shadowed ? { shadowMap: () => depthAt(-5) } : {}),
            }).color;
            return { name: `${look}, ${what}${shadowed ? ', under a shadow map' : ''}: ${q.name}`, x, y: 32, entityId: q.entity, color, depth: depthAt(-5) };
          }),
        });
      }
    }
  }
  return { resources: { seq: 1, commands }, world, views };
}

/** The base frame, lit in `look` with `over`, drawing `handles` as a locked list. */
function baseLit(n: number, look: LookId, over: Partial<FrameLighting>, handles: readonly number[]): FrameRequest {
  return {
    frame: n, tick: n, alpha: 0, view: translateScale(0, 0, 0, 1), projection: view4(), viewport: { width: SIDE, height: SIDE }, resetHistory: true,
    lighting: lightingOf(look, over), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) },
  };
}

