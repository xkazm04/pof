/**
 * The lit conformance steps of boundary version 3: small scenes of flat-textured quads, each arranged so that ONE term
 * of the shading arithmetic decides the picture, with every expected colour computed by `litFragment` (so by
 * `@pof-std/engine-materials`) from the look's current parameters. No colour is written here as a number: a retuned
 * look changes every expectation by itself. Pure data, as `conformanceScene.ts`.
 *
 * Every step uses the base frame (the camera at the origin looking down -Z, `ortho(-2, 2, -2, 2, 1, 11)`, 64 x 64) and
 * unit quads that face the camera. A quad's vertex normal is chosen freely (the geometry does not follow it), which sets
 * the angle to the sun without moving anything on screen. A `turned` quad's row is rotated a quarter turn about +Z: it
 * covers the same pixels, and its normal and tangent must turn with the row. Each texture is one colour at every level (`flatTexture`), so
 * what it samples as does not depend on a filter or a level; the one step that needs levels that differ says so. The
 * expected colour of a sample is computed at the world position of its pixel's centre: the view vector, the distance and
 * the height differ from pixel to pixel, as in a shader.
 */
import type { MaterialFamily } from '@pof-std/contracts';
import { LOOKS, lookHash, referenceLight } from '@pof-std/engine-materials';
import type { LookId, Vec3 } from '@pof-std/engine-materials';
import { defaultLights, emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import { CONFORMANCE_FAR, CONFORMANCE_NEAR, baseFrame, pixelAt, quarterTurn, texturedQuad, worldOf } from './conformanceParts.ts';
import type { ConformanceSample, ConformanceView, DrawnStep, Row } from './conformanceParts.ts';
import type { DebugOutput, FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { background, litFragment } from './litRules.ts';
import type { FragmentInputs, LitFragment } from './litRules.ts';
import { translateScale } from './mat4.ts';
import { normalsOf } from './resources.ts';
import type { MaterialCommand, MeshCommand, ResourceCommand, TextureCommand } from './resources.ts';
import { flatMaterial, flatTexture } from './sceneBuilders.ts';

type Rgb = readonly [number, number, number];
type Rgba = readonly [number, number, number, number];

/** What a step needs of an executor beyond lit drawing; an executor without it records the step as not run. */
export type LitNeed = 'shadow-map' | 'texture-levels';

/** A sample of a lit view, with what its colour was computed from; a sample of the background (entity 0) has no fragment. */
export interface LitSample extends ConformanceSample {
  fragment?: LitFragment;
}

export interface LitView extends ConformanceView {
  samples: LitSample[];
}

/** A lit step: its resources and world, its views, and in words the one thing it isolates. */
export interface LitStep extends DrawnStep {
  isolates: string;
  views: LitView[];
  needs?: LitNeed[];
}

/** The surface of a fixture quad: the stored bytes of each flat texture it has. */
export interface FixtureSurface {
  /** The base-colour texel, sRGB bytes with alpha. Omitted: no base-colour texture (white). */
  base?: Rgba;
  /** The normal texel and its space. Omitted: no normal texture. */
  normal?: Rgb;
  normalSpace?: 'tangent' | 'world';
  /** r occlusion, g roughness, b metallic. Omitted: no ORM texture (1, 1, 0). */
  orm?: Rgb;
  /** sRGB bytes. Omitted: no emissive texture (black). */
  emissive?: Rgb;
  /** The light texel: r sun visibility from the terrain alone, g with the occluders. Omitted: the row's sample decides. */
  light?: Rgb;
  family?: MaterialFamily;
}

/** One quad of a lit step. */
export interface FixtureQuad {
  name: string;
  entity: number;
  /** The quad's centre and side in world units; it faces +Z. */
  x: number;
  y: number;
  z: number;
  side: number;
  /** The pixel its colour is checked at. */
  sample: readonly [number, number];
  /** Further pixels of the same quad to check, each with its own name. */
  alsoAt?: readonly { name: string; sample: readonly [number, number] }[];
  surface: FixtureSurface;
  /** The vertex normal, default +Z. It is stored as signed bytes; the expectation uses what those bytes decode to. */
  normal?: Rgb;
  tint?: Rgba;
  light?: readonly [number, number];
  /** The row is turned a quarter turn about +Z (`quarterTurn`): its normal and tangent turn with it. */
  turned?: true;
  /** Listed in the frame's colour pass; false for a quad that only casts. Default true. */
  drawn?: boolean;
}

/** The frame's lighting block for `look` under its reference light (the look's own sun, sky, fog and exposure), `over` replacing any of it. */
export function lightingOf(look: LookId, over: Partial<FrameLighting> = {}): FrameLighting {
  const def = LOOKS[look];
  const l = referenceLight(def);
  return {
    look, lookHash: lookHash(def), sunDirection: l.sunDirection, sunRadiance: l.sunRadiance, skyZenith: l.skyZenith, skyHorizon: l.skyHorizon,
    ground: l.ground, fogDensity: l.fogDensity, fogHeightFalloff: l.fogHeightFalloff, exposure: l.exposure, ...over,
  };
}

const NONE: Vec3 = [0, 0, 0];
/** No sky, no ground and no fog: only the sun lights the scene. */
export const SUN_ONLY: Partial<FrameLighting> = { skyZenith: NONE, skyHorizon: NONE, ground: NONE, fogDensity: 0 };
/** No sun: only the dome lights the scene. */
export const NO_SUN: Partial<FrameLighting> = { sunRadiance: NONE };

const unit = (v: Rgb): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A unit vector whose dot product with the unit vector `l` is `cosine`, in the plane of `l` and world Z (or X when `l` is along Z). */
export function normalAtCosine(l: Vec3, cosine: number): Vec3 {
  const axis: Vec3 = Math.abs(l[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1];
  const along = axis[0] * l[0] + axis[1] * l[1] + axis[2] * l[2];
  const side = unit([axis[0] - along * l[0], axis[1] - along * l[1], axis[2] - along * l[2]]);
  const s = Math.sqrt(1 - cosine * cosine);
  return [l[0] * cosine + side[0] * s, l[1] * cosine + side[1] * s, l[2] * cosine + side[2] * s];
}

/** `n` quads of `side` in a row across the viewport at view z = `z`, each with the pixel at its centre: (x, y, sample) of quad k. */
export function inRow(k: number, n: 2 | 4, z = -5): { x: number; y: number; z: number; side: number; sample: readonly [number, number] } {
  const side = 4 / n;
  const x = -2 + side * (k + 0.5);
  return { x, y: 0, z, side, sample: [Math.round(((x + 2) / 4) * 64 - 0.5), 32] };
}

/** The 0..1 depth of a row at view z = `z` under the base frame's projection. */
export const depthAt = (z: number): number => (-z - CONFORMANCE_NEAR) / (CONFORMANCE_FAR - CONFORMANCE_NEAR);

interface Built {
  resources: ResourceCommand[];
  rows: Row[];
  /** Per quad: what `litFragment` needs beside the frame and the position. */
  inputs: Omit<FragmentInputs, 'position' | 'shadowMap'>[];
}

/** The resources and rows of `quads`: one mesh per distinct vertex normal, one flat texture per texel, one material per quad. */
function build(quads: readonly FixtureQuad[]): Built {
  const resources: ResourceCommand[] = [];
  const meshes = new Map<string, MeshCommand>();
  const textures = new Map<string, TextureCommand>();
  let nextId = 1;
  const texture = (bytes: readonly number[] | undefined, srgb: boolean): number => {
    if (bytes === undefined) return 0;
    const rgba: Rgba = [bytes[0], bytes[1], bytes[2], bytes[3] ?? 255];
    const key = `${rgba.join(',')}/${srgb}`;
    let t = textures.get(key);
    if (!t) {
      textures.set(key, (t = flatTexture(nextId++, rgba, srgb)));
      resources.push(t);
    }
    return t.id;
  };
  const rows: Row[] = [];
  const inputs: Built['inputs'] = [];
  quads.forEach((q, i) => {
    const key = (q.normal ?? [0, 0, 1]).join(',');
    let mesh = meshes.get(key);
    if (!mesh) {
      meshes.set(key, (mesh = texturedQuad(nextId++, q.normal) as MeshCommand));
      resources.push(mesh);
    }
    const s = q.surface;
    const material: MaterialCommand = {
      ...flatMaterial(i + 1, [255, 255, 255, 255]),
      textures: [texture(s.base, true), texture(s.normal, false), texture(s.orm, false), texture(s.emissive, true), texture(s.light, false)],
      normalSpace: s.normal === undefined ? 'none' : (s.normalSpace ?? 'world'),
      ...(s.family === undefined ? {} : { family: s.family }),
    };
    resources.push(material);
    const turn = (v: Vec3): Vec3 => (q.turned ? [-v[1], v[0], v[2]] : v);
    rows.push({ entity: q.entity, mesh: mesh.id, material: material.id, at: (q.turned ? quarterTurn : translateScale)(q.x, q.y, q.z, q.side), ...(q.tint ? { tint: q.tint } : {}), ...(q.light ? { light: q.light } : {}) });
    const stored = normalsOf(mesh) as Float32Array;
    inputs.push({
      material,
      texels: {
        ...(s.base ? { baseColor: s.base } : {}), ...(s.normal ? { normal: s.normal } : {}), ...(s.orm ? { orm: s.orm } : {}),
        ...(s.emissive ? { emissive: s.emissive } : {}), ...(s.light ? { light: s.light } : {}),
      },
      tint: q.tint ?? [255, 255, 255, 255],
      light: q.light ?? [255, 255],
      // World normal = normalize(mat3(model) x stored normal): the row's quarter turn applied, the uniform scale divided
      // out. The stored tangent is +X with sign +1 and turns the same way.
      vertexNormal: turn(unit([stored[0], stored[1], stored[2]])),
      tangent: { direction: turn([1, 0, 0]), sign: 1 },
    });
  });
  return { resources, rows, inputs };
}

/** What a lit step may add to its quads. */
export interface LitStepOptions {
  needs?: LitNeed[];
  /** The stored depth of the frame's shadow map at a texel, as the step's casters leave it; `litFragment` receives the shadow through it. */
  shadowMap?: (tx: number, ty: number) => number;
  /** The frame's caster list, from the handles of every row: the quads in order, then `extra.rows`. */
  casters?: (handles: number[]) => FrameShadow['draw'];
  /** Resources and rows the quad builder does not make (a mesh of several parts, a masked material); the rows are not drawn in colour. */
  extra?: { resources: ResourceCommand[]; rows: Row[] };
  /** Pixels no quad covers: each becomes a sample of the background (entity 0, depth 1, `background`). */
  background?: readonly (readonly [number, number])[];
}

/**
 * A lit step from its quads and its frames. Each frame draws the quads whose `drawn` is not false, as a locked list in
 * row order, and its samples are every drawn quad's pixels with the colour `litFragment` gives there, then the
 * background pixels the options name.
 */
export function litStep(
  isolates: string, quads: readonly FixtureQuad[], frames: readonly FrameRequest[], o: LitStepOptions = {},
): LitStep {
  const b = build(quads);
  const { world, handles } = worldOf([...b.rows, ...(o.extra?.rows ?? [])]);
  const drawn = quads.map((q, i) => ({ q, i })).filter(({ q }) => q.drawn !== false);
  const views = frames.map((frame): LitView => {
    const f: FrameRequest = {
      ...frame, draw: { handles: Uint32Array.from(drawn, ({ i }) => handles[i]), lods: new Uint8Array(drawn.length) },
      ...(frame.shadow && o.casters ? { shadow: { ...frame.shadow, draw: o.casters(handles) } } : {}),
    };
    return {
      frame: f,
      samples: drawn.flatMap(({ q, i }) => [{ name: q.name, sample: q.sample }, ...(q.alsoAt ?? [])].map((at): LitSample => {
        const position = pixelAt(at.sample[0], at.sample[1], q.z);
        const fragment = litFragment(f, { ...b.inputs[i], position, ...(f.shadow && o.shadowMap ? { shadowMap: o.shadowMap } : {}) });
        return { name: at.name, x: at.sample[0], y: at.sample[1], entityId: q.entity, color: fragment.color, depth: depthAt(q.z), fragment };
      })).concat((o.background ?? []).map(([x, y]): LitSample => ({ name: `the background at ${x}, ${y}`, x, y, entityId: 0, color: background(f, x, y), depth: 1 }))),
    };
  });
  return { isolates, resources: { seq: 1, commands: [...b.resources, ...(o.extra?.resources ?? [])] }, world, views, ...(o.needs ? { needs: o.needs } : {}) };
}

/** The base frame, lit: frame number `n`, `look` under its reference light with `over`, and a debug output when given. */
export function litFrame(n: number, look: LookId, over: Partial<FrameLighting> = {}, debugOutput?: DebugOutput): FrameRequest {
  return { ...baseFrame(n), lighting: lightingOf(look, over), ...(debugOutput ? { debugOutput } : {}) };
}

/* ------------------------------------------------------------------------------------------------ the fixtures */

/** White lime plaster, timber and worn steel as sRGB bytes: the base colours the fixtures are painted with. */
const PLASTER: Rgba = [233, 227, 213, 255];
const TIMBER: Rgba = [140, 100, 62, 255];
const STEEL: Rgba = [196, 199, 203, 255];
const BLACK: Rgba = [0, 0, 0, 255];
/** ORM texels: fully rough and open; rough 0.4; a mirror-like metal; half occluded. */
const ROUGH: Rgb = [255, 255, 0];
const SEMI_ROUGH: Rgb = [255, 102, 0];
const POLISHED_METAL: Rgb = [255, 51, 255];
const HALF_OCCLUDED: Rgb = [128, 255, 0];

/** The analytic colour steps: one term each. */
export interface LitColourSteps {
  diffuse: LitStep;
  specular: LitStep;
  environment: LitStep;
  ambient: LitStep;
  emissive: LitStep;
  fog: LitStep;
  displayCurve: LitStep;
  stylisedBands: LitStep;
  stylisedShade: LitStep;
  sunVisibility: LitStep;
  rowTint: LitStep;
  debugOutputs: LitStep;
}

export function buildLitColourSteps(): LitColourSteps {
  const realistic = LOOKS['realistic-v1'];
  const stylised = LOOKS['stylised-v1'];
  const sun = referenceLight(realistic).sunDirection;
  const stylisedSun = referenceLight(stylised).sunDirection;
  const quadOf = (k: number, n: 2 | 4, entity: number, name: string, surface: FixtureSurface, more: Partial<FixtureQuad> = {}): FixtureQuad =>
    ({ name, entity, ...inRow(k, n), surface, ...more });

  // The specular lobe peaks where the normal is the half vector between the sun and the view at the sample's pixel.
  const halfAt = (k: number): Vec3 => {
    const at = inRow(k, 2).sample;
    const p = pixelAt(at[0], at[1], -5);
    const toEye = unit([-p[0], -p[1], -p[2]]);
    return unit([sun[0] + toEye[0], sun[1] + toEye[1], sun[2] + toEye[2]]);
  };
  const bands = stylised.params.bandThresholds;
  const sideAxis = stylised.params.shadeSideAxis;
  // A horizontal normal square to the side axis: the middle of the softened step between the side tones.
  const sideStep: Vec3 = [sideAxis[2], 0, -sideAxis[0]];
  // The debug outputs' frames: the look's sky at half its radiance. At full radiance (the daylight sky of ledger R48) the
  // ambient output of a surface facing up clips in blue, and a clipped channel shows nothing of the encoding.
  const sky = realistic.params;
  const halfSky: Partial<FrameLighting> = { skyZenith: [sky.skyZenith[0] / 2, sky.skyZenith[1] / 2, sky.skyZenith[2] / 2], skyHorizon: [sky.skyHorizon[0] / 2, sky.skyHorizon[1] / 2, sky.skyHorizon[2] / 2] };

  return {
    diffuse: litStep('the sun\'s diffuse term (Lambert): no sky, no ground, a fully rough non-metal, at two angles to the sun; the second row is turned, so its normal must turn with it', [
      quadOf(0, 2, 301, 'facing +Z', { base: PLASTER, orm: ROUGH }),
      quadOf(1, 2, 302, 'tilted, on a turned row', { base: PLASTER, orm: ROUGH }, { normal: [0, -0.6, 0.8], turned: true }),
    ], [litFrame(401, 'realistic-v1', SUN_ONLY)]),

    specular: litStep('the sun\'s specular lobe: a black non-metal (no diffuse, no ambient) with no sky, at the lobe\'s peak and on its shoulder', [
      quadOf(0, 2, 311, 'normal at the half vector', { base: BLACK, orm: SEMI_ROUGH }, { normal: halfAt(0) }),
      quadOf(1, 2, 312, 'normal 14 degrees off the half vector', { base: BLACK, orm: SEMI_ROUGH }, { normal: normalAtCosine(halfAt(1), 0.97) }),
    ], [litFrame(411, 'realistic-v1', SUN_ONLY)]),

    environment: litStep('the environment specular: a polished metal (no diffuse, no ambient) with no sun, reflecting the horizon and the upper sky', [
      quadOf(0, 2, 321, 'reflecting the horizon', { base: STEEL, orm: POLISHED_METAL }),
      quadOf(1, 2, 322, 'reflecting the upper sky', { base: STEEL, orm: POLISHED_METAL }, { normal: [0, 0.6, 0.8] }),
    ], [litFrame(421, 'realistic-v1', { ...NO_SUN, fogDensity: 0 })]),

    // The frame's exposure is not the look's own: the background sample holds an executor to the frame's value for the sky too.
    ambient: litStep('the hemisphere ambient and its occlusion: no sun, a rough non-metal facing up and facing down, then occluded by its ORM texture and by its row\'s sky sample; exposed at 0.5, so the sky beside them goes through the frame\'s exposure and not the look\'s', [
      quadOf(0, 4, 331, 'facing up, open', { base: PLASTER, orm: ROUGH }, { normal: [0, 0.8, 0.6] }),
      quadOf(1, 4, 332, 'facing down, open', { base: PLASTER, orm: ROUGH }, { normal: [0, -0.8, 0.6] }),
      quadOf(2, 4, 333, 'facing up, ORM occlusion 128', { base: PLASTER, orm: HALF_OCCLUDED }, { normal: [0, 0.8, 0.6] }),
      quadOf(3, 4, 334, 'facing up, row sky sample 128', { base: PLASTER, orm: ROUGH }, { normal: [0, 0.8, 0.6], light: [255, 128] }),
    ], [litFrame(431, 'realistic-v1', { ...NO_SUN, fogDensity: 0, exposure: 0.5 })], { background: [[32, 8]] }),

    emissive: litStep('the emissive term: no sun, no sky, a black surface that emits', [
      quadOf(0, 2, 341, 'emissive texel', { base: BLACK, orm: ROUGH, emissive: [30, 200, 220] }),
      quadOf(1, 2, 342, 'no emissive texture', { base: BLACK, orm: ROUGH }),
    ], [litFrame(441, 'realistic-v1', { ...NO_SUN, ...SUN_ONLY })]),

    fog: litStep('fog by distance: the same emitting surface 3 m and 9 m from the camera, in dense fog toward the horizon colour', [
      quadOf(0, 2, 351, '3 m away', { base: BLACK, orm: ROUGH, emissive: [230, 120, 40] }, { z: -3 }),
      quadOf(1, 2, 352, '9 m away', { base: BLACK, orm: ROUGH, emissive: [230, 120, 40] }, { z: -9 }),
    ], [litFrame(451, 'realistic-v1', { ...NO_SUN, fogDensity: 0.15 })]),

    displayCurve: litStep('the display curve where it bends: an emitting surface at exposure 2, white and mid grey, with no other light', [
      quadOf(0, 2, 361, 'white, exposed to 2', { base: BLACK, orm: ROUGH, emissive: [255, 255, 255] }),
      quadOf(1, 2, 362, 'mid grey, exposed to 0.43', { base: BLACK, orm: ROUGH, emissive: [128, 128, 128] }),
    ], [litFrame(461, 'realistic-v1', { ...NO_SUN, ...SUN_ONLY, exposure: 2 })]),

    stylisedBands: litStep('the stylised diffuse bands: no sky, so only the banded sun: turned from the sun, inside the middle band, on the upper band\'s edge, inside the top band', [
      quadOf(0, 4, 371, 'turned from the sun', { base: PLASTER, orm: ROUGH }, { normal: normalAtCosine(stylisedSun, -0.2) }),
      quadOf(1, 4, 372, 'inside the middle band', { base: PLASTER, orm: ROUGH }, { normal: normalAtCosine(stylisedSun, (bands[0] + bands[1]) / 2) }),
      quadOf(2, 4, 373, 'on the upper band\'s edge', { base: PLASTER, orm: ROUGH }, { normal: normalAtCosine(stylisedSun, bands[1]) }),
      quadOf(3, 4, 374, 'inside the top band', { base: PLASTER, orm: ROUGH }, { normal: normalAtCosine(stylisedSun, (bands[1] + 1) / 2) }),
    ], [litFrame(471, 'stylised-v1', SUN_ONLY)]),

    // The frame's sun points the other way round the compass from the look's baked sun: shade by side is measured along
    // the look's own axis, so a port that took the axis from the frame's sun would give the two walls each other's tone.
    stylisedShade: litStep('the stylised shade: rows whose sun sample is 0, so only the tinted shade light with its tones by height and by side: facing the sky, a wall facing along the look\'s side axis, one facing against it, and one in the softened step between; under a frame whose sun is not the look\'s', [
      quadOf(0, 4, 381, 'facing the sky', { base: PLASTER, orm: ROUGH }, { normal: [0, 0.96, 0.28], light: [0, 255] }),
      quadOf(1, 4, 382, 'a wall facing along the side axis', { base: PLASTER, orm: ROUGH }, { normal: sideAxis, light: [0, 255] }),
      quadOf(2, 4, 383, 'a wall facing against the side axis', { base: PLASTER, orm: ROUGH }, { normal: [-sideAxis[0], 0, -sideAxis[2]], light: [0, 255] }),
      quadOf(3, 4, 384, 'a wall square to the side axis, in the middle of the softened step', { base: PLASTER, orm: ROUGH }, { normal: sideStep, light: [0, 255] }),
    ], [litFrame(481, 'stylised-v1', { fogDensity: 0, sunDirection: unit([-0.45, 0.7, -0.55]) })]),

    sunVisibility: litStep('sun visibility without a shadow map: no sky, the row\'s sun sample at 255, 128 and 0, and a light texture whose g channel wins over the row\'s sample', [
      quadOf(0, 4, 391, 'row sun 255', { base: PLASTER, orm: ROUGH }, { light: [255, 255] }),
      quadOf(1, 4, 392, 'row sun 128', { base: PLASTER, orm: ROUGH }, { light: [128, 255] }),
      quadOf(2, 4, 393, 'row sun 0', { base: PLASTER, orm: ROUGH }, { light: [0, 255] }),
      quadOf(3, 4, 394, 'light texture r 40, g 200', { base: PLASTER, orm: ROUGH, light: [40, 200, 0] }, { light: [30, 255] }),
    ], [litFrame(491, 'realistic-v1', SUN_ONLY)]),

    rowTint: litStep('a row\'s tint: the same material under the reference light, untinted and tinted; and the sky above them, which is what a lit frame shows where nothing is drawn', [
      quadOf(0, 2, 501, 'white tint', { base: PLASTER, orm: ROUGH }),
      quadOf(1, 2, 502, 'tinted', { base: PLASTER, orm: ROUGH }, { tint: [255, 160, 96, 255] }),
    ], [litFrame(511, 'realistic-v1')], { background: [[32, 6]] }),

    debugOutputs: litStep('each debug output of the lit path, on a tangent-space normal texture with an ORM texture and on a world-space one without, half in the sun', [
      quadOf(0, 2, 521, 'tangent-space normal, ORM, on a turned row', { base: TIMBER, orm: [240, 120, 20], normal: [200, 90, 220], normalSpace: 'tangent' }, { turned: true }),
      quadOf(1, 2, 522, 'world-space normal, no ORM, row sun 128', { base: PLASTER, normal: [128, 230, 160], normalSpace: 'world' }, { light: [128, 255] }),
    ], (['normal', 'visibility', 'ambient', 'roughness'] as const).map((kind, i) => litFrame(531 + i, 'realistic-v1', halfSky, { kind }))
      .concat([litFrame(535, 'realistic-v1', halfSky, { kind: 'radiance', max: 2 })])),
  };
}

/** A world batch at revision 2 that replaces the tints of `handles` and leaves their light samples at 255. */
export function tintBatch(handles: readonly number[], tints: readonly Rgba[]): WorldChangeBatch {
  const b = emptyBatch(2);
  b.setAttributes = { handles: Uint32Array.from(handles), tints: Uint8Array.from(tints.flatMap((t) => [...t])), lights: defaultLights(handles.length) };
  return b;
}
