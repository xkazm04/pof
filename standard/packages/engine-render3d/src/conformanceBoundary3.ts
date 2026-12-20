/**
 * The conformance steps of boundary version 3 that are not one shading term: masked coverage, `setAttributes`, the two
 * look refusals, the stylised look's coarse colour sample, and the two shadow steps; and `buildBoundary3Scene`, which
 * gathers them with the analytic colour steps of `conformanceLit.ts`. Pure data. No expected colour is typed in: each
 * is `litFragment`, `unlitFragment` or version 2's `shade`.
 */
import { LOOKS, lookHash, referenceLight, SHADING_RULES_REVISION } from '@pof-std/engine-materials';
import type { LookId, Vec3 } from '@pof-std/engine-materials';
import type { WorldChangeBatch } from './changes.ts';
import { buildLitColourSteps, depthAt, inRow, litFrame, litStep, normalAtCosine, tintBatch, SUN_ONLY } from './conformanceLit.ts';
import type { FixtureQuad, LitColourSteps, LitSample, LitStep, LitView } from './conformanceLit.ts';
import { CONFORMANCE_FAR, CONFORMANCE_NEAR, FULL, LEFT, MID_TONE, RIGHT, WHITE, baseFrame, pixelAt, quad, quarterTurn, sample, texturedQuad, worldOf } from './conformanceParts.ts';
import type { ConformanceView, DrawnStep } from './conformanceParts.ts';
import { ROW_PART } from './frame.ts';
import type { DebugOutput, FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { createHandlePool } from './handles.ts';
import { frameMaterialTime, litFragment, unlitFragment, waterFragment, waterUv } from './litRules.ts';
import { ortho, translateScale } from './mat4.ts';
import type { MaterialCommand, MeshCommand } from './resources.ts';
import { flatMaterial, flatTexture, maskedMaterial, pms1Mesh, rgba8Texture } from './sceneBuilders.ts';

type Rgba = readonly [number, number, number, number];

/** A frame an executor must refuse, the valid frame that draws after it, and what the refusal must name. */
export interface RefusalStep extends DrawnStep {
  /** The frame `frameViolation` refuses. */
  refused: FrameRequest;
  /** A valid, unlit frame: it draws after the refusal. */
  valid: ConformanceView;
}

export interface Boundary3Scene extends LitColourSteps {
  /** The stylised look's coarse colour sample: a texture whose level 0 is one colour and every other level another. Needs texture levels. */
  stylisedSuppression: LitStep;
  /**
   * Unlit. View 0: a masked quad whose texture is opaque on the left and transparent on the right, over an opaque quad
   * behind it: the left shows the front quad (colour, id, depth), the right the one behind. View 1: coverage that
   * disagrees with its texture: a masked material over a texture whose alpha is 255 everywhere covers everything, and an
   * opaque material over the half-transparent texture covers everything too.
   */
  maskedCoverage: DrawnStep & { views: ConformanceView[] };
  /**
   * Unlit. Two rows; `unknownHandle` (revision 2) names a handle that is not live and is refused whole; `change`
   * (revision 2) retints the left row; `after` shows the left row retinted and the right one as before.
   */
  setAttributes: DrawnStep & { before: ConformanceView; unknownHandle: WorldChangeBatch; change: WorldChangeBatch; after: ConformanceView };
  /** A lit frame naming a look id no build has. */
  unknownLook: RefusalStep;
  /**
   * A lit frame naming a known look with another hash: the look's own parameters hashed under the shading rules
   * revision before this build's, so the refusal names that revision as well as both hashes.
   */
  wrongLookHash: RefusalStep;
  /**
   * A caster between the camera and two receivers, under a shadow map that looks down -Z. On a placed row: under the
   * caster and beside it, both well inside the map (the map's answer alone), and one of each in the fade band (the blend
   * toward the row's baked sample). On a surface with a light texture, as terrain has: under the caster, beside it (the
   * smaller of the map's answer and the texture's r), and in the fade band (the blend toward the texture's g). Four more
   * samples on the row sit at the caster's right and top edges under a map shifted by a fraction of a texel, where the
   * filter's quadratic weights of the receiver's place in its texel decide the answer (an equal-weight filter, or one
   * that ignores that place, reads other colours there). The caster is not in the colour list; the receivers are in
   * the caster list, so the frame's biases are what keeps them lit. Needs a shadow map.
   */
  shadow: LitStep & { expect: { casters: number } };
  /**
   * Two casters: one whose listed part replaces its row's (the row's own part would shade the whole receiver, the
   * listed one only its left half: terrain casting through its surface part; that part faces away from the light and
   * casts all the same), one through its row's own part, and one with a masked material over a half-transparent
   * texture: under its opaque half the receiver is shadowed, under its cut half lit.
   * Needs a shadow map.
   */
  shadowPart: LitStep & { expect: { casters: number } };
  /**
   * The water path (`waterFragment`, ledger R44): a water quad on a quarter-turned row (so its tangent frame is not the
   * world's) with a depth gradient across it, alpha 0 over its first quarter and rising to 255 at the far edge, and a
   * 4 x 4 wave normal texture (full chain) whose left half holds one normal and right half another. Under the reference
   * light in both looks: a sample at the shore (depth 0: the shallow colour lit like the bed) and one in deep water at
   * tick 0, the deep one again 30 seconds later (each scroll moves its sample by half a tile, onto the other half: the
   * colour differs), and a shallower one in the sun and again in a frame with a shadow block under a caster (visibility
   * from the map). Then each debug output on water, from `waterFragment`: the wave normal (shore and deep), the water
   * body's light without the sun (deep and shallower), the roughness in both looks (the stylised one has none: 1), the
   * radiance over 2 (shore and deep) and the sun visibility under the caster and in the sun. Needs texture levels and a
   * shadow map.
   */
  water: LitStep;
}

/** A shift of the shadow map against the pixels, in texels along its columns and its rows. */
export type MapShift = readonly [number, number];
const ALIGNED: MapShift = [0, 0];

/**
 * The shadow block of the shadow steps: the map looks down -Z like the camera, one texel a pixel of the 64 x 64 frame.
 * Biases in metres. `shift` moves the map's window by that many texels toward -x and toward +y, so a pixel
 * centre is no longer a texel centre: the receiver's place in its texel is then not 0, and the filter's weights depend
 * on it.
 */
export function shadowBlock(fadeStart: number, depthBias = 0.05, normalBias = 0.02, shift: MapShift = ALIGNED): Omit<FrameShadow, 'draw'> {
  const dx = -shift[0] * (4 / 64);
  const dy = shift[1] * (4 / 64);
  return { viewProjection: ortho(-2 + dx, 2 + dx, -2 + dy, 2 + dy, CONFORMANCE_NEAR, CONFORMANCE_FAR), mapSize: 64, texelWorld: 4 / 64, depthBias, normalBias, fadeStart };
}

/** A caster of a shadow step as the map sees it: a square facing the light at view z, and where its coverage cuts it. */
export interface MapCaster {
  x: number;
  y: number;
  half: number;
  z: number;
  /** false where a masked caster's alpha cuts it, or where the listed part does not reach. Omitted: the whole square. */
  covers?: (x: number, y: number) => boolean;
}

/**
 * The shadow map the casters leave under `shadowBlock`: at each texel the depth of the nearest caster over the texel's
 * centre, 1 where there is none. The depth is the projection's own, so the fixture stores what an executor's map stores.
 */
export function shadowMapOf(casters: readonly MapCaster[], shift: MapShift = ALIGNED): (tx: number, ty: number) => number {
  const m = shadowBlock(0, 0.05, 0.02, shift).viewProjection;
  return (tx, ty) => {
    const x = ((tx + 0.5) / 64) * 4 - 2 - shift[0] * (4 / 64);
    const y = 2 - ((ty + 0.5) / 64) * 4 + shift[1] * (4 / 64);
    let depth = 1;
    for (const c of casters) {
      if (Math.abs(x - c.x) < c.half && Math.abs(y - c.y) < c.half && (c.covers?.(x, y) ?? true)) depth = Math.min(depth, m[10] * c.z + m[14]);
    }
    return depth;
  };
}

/**
 * The light of the shadow steps: no sky and no fog, the sun at (0, 0.6, 0.8). The map itself looks straight down -Z:
 * the frame gives the projection, and an executor that derived one from the sun's direction would shade other pixels.
 */
export const SHADOW_LIGHT: Partial<FrameLighting> = { ...SUN_ONLY, sunDirection: [0, 0.6, 0.8] };
const NO_CASTERS: FrameShadow['draw'] = { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) };

const PLASTER: Rgba = [233, 227, 213, 255];
const ROUGH = [255, 255, 0] as const;
/** The shadow step's map shift: a pixel centre sits at f = (0.3, 0.2) in its texel. */
const SHADOW_SHIFT: MapShift = [0.3, 0.2];

function shadowStep(): Boundary3Scene['shadow'] {
  // Two receivers, 6 m from the camera, meet along the middle row. The upper one is a placed row: its baked value is its
  // sun sample, 128. The lower one has a light texture, as terrain has: r 102, visibility from the terrain alone, and
  // g 204, with the far occluders. A 2 m caster hangs over the left half of both, 3 m from the camera, and is not drawn
  // in colour. The receivers are in the caster list too, as lit ground is: only the frame's biases keep them from
  // shadowing themselves, so a bias applied with the wrong sign turns every lit sample dark. Both biases move a
  // receiver that faces the light the same way, so the first frame, where the depth bias is the larger, holds its sign,
  // and the second, with the normal offset alone, holds that one's.
  // The map's window is shifted 0.3 texel toward -x and 0.2 texel toward +y against the pixels, so a receiver at a pixel
  // centre sits at f = (0.3, 0.2) in its texel. Four samples sit at the caster's right and top edges, where the filter's weights
  // decide the answer: an equal-weight average of the nine, or the weights of a texel centre, read other colours there.
  // The fade starts at 0.6 of the way to the map's edge, so the top edge (at 0.5) is inside the map's own region.
  const quads: FixtureQuad[] = [
    {
      name: 'a row, under the caster, inside the map', entity: 801, x: 0, y: 2, z: -6, side: 4, sample: [24, 24], surface: { base: PLASTER, orm: ROUGH }, light: [128, 255],
      alsoAt: [
        { name: 'a row, beside the caster, inside the map', sample: [40, 24] },
        { name: 'a row, under the caster, in the fade band', sample: [8, 24] },
        { name: 'a row, beside the caster, in the fade band', sample: [55, 24] },
        { name: 'a row, just inside the caster\'s right edge: its right neighbour lit, weighed 0.32', sample: [31, 24] },
        { name: 'a row, just outside the caster\'s right edge: its left neighbour shadowed, weighed 0.02', sample: [32, 24] },
        { name: 'a row, just outside the caster\'s top edge', sample: [16, 15] },
        { name: 'a row, just inside the caster\'s top edge', sample: [16, 16] },
      ],
    },
    {
      name: 'terrain, under the caster, inside the map', entity: 802, x: 0, y: -2, z: -6, side: 4, sample: [24, 40], surface: { base: PLASTER, orm: ROUGH, light: [102, 204, 0] }, light: [30, 255],
      alsoAt: [
        { name: 'terrain, beside the caster, inside the map: its own baked shadow', sample: [40, 40] },
        { name: 'terrain, beside the caster, in the fade band', sample: [55, 40] },
      ],
    },
    { name: 'caster', entity: 810, x: -1, y: 0, z: -3, side: 2, sample: [16, 32], surface: {}, drawn: false },
  ];
  const map = shadowMapOf([{ x: 0, y: 2, half: 2, z: -6 }, { x: 0, y: -2, half: 2, z: -6 }, { x: -1, y: 0, half: 1, z: -3 }], SHADOW_SHIFT);
  const frames: FrameRequest[] = [
    { ...litFrame(601, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.6, 0.05, 0.02, SHADOW_SHIFT), draw: NO_CASTERS } },
    { ...litFrame(602, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.6, 0, 0.05, SHADOW_SHIFT), draw: NO_CASTERS } },
  ];
  const step = litStep(
    'the shadow map, its filter and its fade, on a placed row and on a light-textured (terrain) surface: a caster above two receivers that cast too, judged four texels and more from every edge and at the caster\'s edges under a map shifted by a fraction of a texel (the quadratic weights decide there), with both biases and with the normal offset alone',
    quads, frames,
    { needs: ['shadow-map'], shadowMap: map, casters: (h) => ({ handles: Uint32Array.from(h), lods: new Uint8Array(h.length), parts: new Uint16Array(h.length).fill(ROW_PART) }) },
  );
  return { ...step, expect: { casters: 3 } };
}

function shadowPartStep(): Boundary3Scene['shadowPart'] {
  // Mesh 90: part 0 is the whole unit quad, part 1 its left half (the "surface" part of a two-part terrain-like mesh).
  // Part 1 is wound clockwise, so it faces away from the light: the shadow pass culls no face, and it casts all the same.
  const twoPart = pms1Mesh(90, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0, -0.5, 0, 0, 0.5, 0], [
    { indices: [0, 1, 2, 0, 2, 3, 0, 5, 4, 0, 3, 5], parts: [0, 6, 6, 6] },
  ]);
  // Texture 92: white, opaque in its left four columns and transparent in its right four; material 90 cuts by it.
  const half = rgba8Texture(92, 8, 8, true, (x) => [255, 255, 255, x < 4 ? 255 : 0]);
  const masked: MaterialCommand = { ...maskedMaterial(90, [255, 255, 255, 255], 92, 0.5), wrap: 'clamp' };
  const quads: FixtureQuad[] = [
    {
      name: 'under the listed part', entity: 821, x: 0, y: 0, z: -6, side: 4, sample: [16, 40], surface: { base: PLASTER, orm: ROUGH },
      alsoAt: [
        { name: 'beside every caster', sample: [48, 32] },
        { name: 'under the caster that casts through its own part', sample: [48, 16] },
        { name: 'under the masked caster, where its texture is opaque', sample: [46, 52] },
        { name: 'under the masked caster, where its texture is cut', sample: [58, 52] },
      ],
    },
    // B: a 1 m square at the top right, cast through its row's own part.
    { name: 'caster B', entity: 823, x: 1, y: 1, z: -3, side: 1, sample: [48, 16], surface: {}, drawn: false },
  ];
  // A: a 4 m square whose row draws part 0, the whole of it, which would shade everything; the list names part 1, its
  // left half. C: a 1.5 m square at the bottom right with the masked material: only its left half casts.
  const extra = {
    resources: [twoPart, texturedQuad(91), half, masked],
    rows: [
      { entity: 822, mesh: 90, material: 1, part: 0, at: translateScale(0, 0, -3, 4) },
      { entity: 824, mesh: 91, material: 90, at: translateScale(1.25, -1.25, -3, 1.5) },
    ],
  };
  const map = shadowMapOf([
    { x: 0, y: 0, half: 2, z: -3, covers: (x) => x < 0 },
    { x: 1, y: 1, half: 0.5, z: -3 },
    { x: 1.25, y: -1.25, half: 0.75, z: -3, covers: (x) => x < 1.25 },
  ]);
  const frame: FrameRequest = { ...litFrame(611, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.9), draw: NO_CASTERS } };
  const step = litStep(
    'a caster drawn through the part its list entry names, not its row\'s own part, and a masked caster that casts only where its alpha covers',
    quads, [frame],
    // Rows in order: the receiver, B, A, C. The receiver is not a caster here.
    { needs: ['shadow-map'], shadowMap: map, extra, casters: (h) => ({ handles: Uint32Array.of(h[2], h[1], h[3]), lods: Uint8Array.of(0, 0, 0), parts: Uint16Array.of(1, ROW_PART, ROW_PART) }) },
  );
  return { ...step, expect: { casters: 3 } };
}

/** The water step's two tangent-space wave normals, as stored bytes: the texture's left half and its right half. */
const WAVE_LEFT: Rgba = [Math.round((0.55 * 0.5 + 0.5) * 255), Math.round((0.1 * 0.5 + 0.5) * 255), Math.round((0.83 * 0.5 + 0.5) * 255), 255];
const WAVE_RIGHT: Rgba = [Math.round((-0.35 * 0.5 + 0.5) * 255), Math.round((-0.45 * 0.5 + 0.5) * 255), Math.round((0.82 * 0.5 + 0.5) * 255), 255];

/**
 * Which half a sample at texel column `c` (in level 0's texel units, wrapped to 0..4) reads, when its bilinear
 * footprint stays within one half with 0.1 texel to spare; undefined when it would mix the halves.
 */
function halfAt(c: number): Rgba | undefined {
  const w = ((c % 4) + 4) % 4;
  if (w >= 0.6 && w <= 1.4) return WAVE_LEFT;
  if (w >= 2.6 && w <= 3.4) return WAVE_RIGHT;
  return undefined;
}

function waterStep(): LitStep {
  // Mesh 95: the unit quad cut at local x = -0.25 into a shore strip (alpha 0) and the river (alpha 0 at the cut, 255 at
  // the far edge). uv = (x + 0.5, 0.5 - y), so the depth runs along u.
  const positions = [-0.5, -0.5, 0, -0.25, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.25, 0.5, 0, -0.5, 0.5, 0];
  const uvs = [0, 1, 0.25, 1, 1, 1, 1, 0, 0.25, 0, 0, 0];
  const alpha = [0, 0, 255, 255, 0, 0];
  const mesh = pms1Mesh(95, positions, [{ indices: [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4] }], uvs, [0, 0, 1], alpha.flatMap((a) => [255, 255, 255, a]));
  const wave = rgba8Texture(96, 4, 4, false, (x, _y, level) => (x < (4 >> level) / 2 ? WAVE_LEFT : WAVE_RIGHT), 3);
  const material: MaterialCommand = {
    ...flatMaterial(95, [255, 255, 255, 255]), textures: [97, 96, 0, 0, 0], normalSpace: 'tangent', vertexColor: 'tint', kind: 'water',
  };
  const base = flatTexture(97, [56, 84, 82, 255], true);
  // The row: a quarter turn about +Z, side 4, over the whole frame: local +x is world +y, so u runs up the frame.
  const { world, handles } = worldOf([
    { entity: 881, mesh: 95, material: 95, at: quarterTurn(0, 0, -5, 4) },
    // The caster of the shadow frame (not drawn): 1 m over the shallower sample.
    { entity: 882, mesh: 1, material: 1, at: translateScale(0.5, -0.65, -3, 1) },
  ]);
  const rowAt = (x: number, y: number): { u: number; v: number } => {
    const p = pixelAt(x, y, -5);
    return { u: p[1] / 4 + 0.5, v: 0.5 + p[0] / 4 };
  };
  const SHORE: [number, number] = [40, 53];
  // Each sample's pixel puts both wave samples inside one half of the texture (the builder refuses one that does not):
  // since B is turned (`WATER_TRANSFORM_B`), that depends on both u and v. The shore reads the left half in A and the right
  // in B, the deep water the right in both and the shallower water the left in both, so their wave normals all differ
  // (the whiteout blend is symmetric: left-right and right-left would give one normal).
  const DEEP: [number, number] = [56, 10];
  // 0.46 m of water: the sun's share of the colour is larger than in deep water, so the map's shadow shows.
  const MID: [number, number] = [36, 42];
  const frame = (n: number, look: LookId, tick: number, shadowed: boolean, debugOutput?: DebugOutput): FrameRequest => {
    const f: FrameRequest = {
      ...litFrame(n, look), tick, alpha: 0, draw: { handles: Uint32Array.of(handles[0]), lods: new Uint8Array(1) }, ...(debugOutput ? { debugOutput } : {}),
    };
    return shadowed ? { ...f, shadow: { ...shadowBlock(0.9), draw: { handles: Uint32Array.of(handles[1]), lods: new Uint8Array(1), parts: Uint16Array.of(ROW_PART) } } } : f;
  };
  const map = shadowMapOf([{ x: 0.5, y: -0.65, half: 0.5, z: -3 }]);
  const at = (f: FrameRequest, name: string, [x, y]: [number, number]): LitSample => {
    const { u, v } = rowAt(x, y);
    const s = waterUv([u, v], frameMaterialTime(f));
    const a = halfAt(s.a[0] * 4);
    const b = halfAt(s.b[0] * 4);
    if (a === undefined || b === undefined) throw new Error(`water step: ${name} samples across the wave texture's halves (u ${u})`);
    const depthAlpha = Math.min(1, Math.max(0, (u - 0.25) / 0.75));
    const w = waterFragment(f, {
      texels: { normalA: a, normalB: b }, depthAlpha, light: [255, 255], position: pixelAt(x, y, -5), vertexNormal: [0, 0, 1],
      tangent: { direction: [0, 1, 0], sign: 1 }, ...(f.shadow ? { shadowMap: map } : {}),
    });
    return { name, x, y, entityId: 881, color: w.color, depth: depthAt(-5) };
  };
  const views: LitView[] = [];
  let n = 671;
  for (const look of ['realistic-v1', 'stylised-v1'] as const) {
    const now = frame(n++, look, 0, false);
    views.push({
      frame: now,
      samples: [at(now, `${look}: the shore, depth 0`, SHORE), at(now, `${look}: deep water at tick 0`, DEEP), at(now, `${look}: shallower water in the sun`, MID)],
    });
    const later = frame(n++, look, 1800, false);
    views.push({ frame: later, samples: [at(later, `${look}: the same deep point 30 s later, each sample on the other half`, DEEP)] });
  }
  const shadowed = frame(n++, 'realistic-v1', 0, true);
  views.push({ frame: shadowed, samples: [at(shadowed, 'realistic-v1: the shallower water under a caster, visibility from the map', MID)] });
  // The debug outputs on water, each its own frame: the wave normal, the water body's light without the sun, the look's
  // water roughness (1 in the stylised look, which has none), the radiance over its range, and the sun visibility.
  const debug = (look: LookId, d: DebugOutput, shadow: boolean, points: [string, [number, number]][]): void => {
    const f = frame(n++, look, 0, shadow, d);
    views.push({ frame: f, samples: points.map(([what, p]) => at(f, `${look}: ${what} (${d.kind})`, p)) });
  };
  debug('realistic-v1', { kind: 'normal' }, false, [['the shore', SHORE], ['deep water', DEEP]]);
  debug('realistic-v1', { kind: 'ambient' }, false, [['deep water', DEEP], ['shallower water', MID]]);
  debug('realistic-v1', { kind: 'roughness' }, false, [['deep water', DEEP]]);
  debug('stylised-v1', { kind: 'roughness' }, false, [['deep water', DEEP]]);
  debug('realistic-v1', { kind: 'radiance', max: 2 }, false, [['the shore', SHORE], ['deep water', DEEP]]);
  debug('realistic-v1', { kind: 'visibility' }, true, [['shallower water under a caster', MID], ['deep water in the sun', DEEP]]);
  return {
    isolates: 'the water path: depth from the vertex colour\'s alpha, the two scrolling wave samples blended and turned by the row\'s tangent frame, material time, and sun visibility from the map',
    resources: { seq: 1, commands: [texturedQuad(1), flatMaterial(1, [...WHITE]), mesh, wave, base, material] }, world, views, needs: ['texture-levels', 'shadow-map'],
  };
}

/** A fractional sRGB "byte" that decodes to exactly `linear`: what a filter that mixes decoded texels samples as. */
const encodeUnrounded = (linear: number): number => 255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055);
const decode = (byte: number): number => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

function suppressionStep(): LitStep {
  const look = LOOKS['stylised-v1'];
  const fine: Rgba = [200, 60, 40, 255];
  const coarse: Rgba = [40, 80, 220, 255];
  // Level 0 is `fine`, every other level `coarse`: one texel a pixel puts the fine sample on level 0 and the coarse one
  // `colourMipBias` levels up, a trilinear mix of levels 0 and 1 while the bias is below 1 and `coarse` from 1 on.
  const texture = rgba8Texture(1, 32, 32, true, (_x, _y, level) => (level === 0 ? fine : coarse), 6);
  const weight = Math.min(1, Math.max(0, look.params.colourMipBias));
  const sampled = [0, 1, 2].map((i) => encodeUnrounded(decode(fine[i]) * (1 - weight) + decode(coarse[i]) * weight));
  const sun = referenceLight(look).sunDirection;
  const normal = normalAtCosine(sun, (look.params.bandThresholds[1] + 1) / 2);
  const mesh = texturedQuad(1, normal) as MeshCommand;
  const material = (id: number, family?: 'plaster'): MaterialCommand => ({ ...flatMaterial(id, [255, 255, 255, 255]), textures: [1, 0, 0, 0, 0], wrap: 'clamp', ...(family ? { family } : {}) });
  const materials = [material(1), material(2, 'plaster')];
  const { world, handles } = worldOf([
    { entity: 831, mesh: 1, material: 1, at: LEFT() },
    { entity: 832, mesh: 1, material: 2, at: RIGHT() },
  ]);
  const frame: FrameRequest = { ...litFrame(621, 'stylised-v1', SUN_ONLY), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(2) } };
  const stored = [0, 1, 2].map((a) => Math.round(normal[a] * 127) / 127);
  const length = Math.hypot(stored[0], stored[1], stored[2]);
  const vertexNormal: Vec3 = [stored[0] / length, stored[1] / length, stored[2] / length];
  const view: LitView = {
    frame,
    samples: [0, 1].map((k) => {
      const at = inRow(k, 2).sample;
      const fragment = litFragment(frame, {
        material: materials[k], texels: { baseColor: fine, baseColorCoarse: [...sampled, 255] }, tint: WHITE, light: [255, 255],
        position: pixelAt(at[0], at[1], -5), vertexNormal, tangent: { direction: [1, 0, 0], sign: 1 },
      });
      return { name: k === 0 ? 'no family' : 'family plaster', x: at[0], y: at[1], entityId: 831 + k, color: fragment.color, depth: depthAt(-5), fragment };
    }),
  };
  return {
    isolates: 'the stylised look\'s coarse colour sample: the base colour blends toward the texture sampled colourMipBias levels up, by the family\'s colourSuppression',
    resources: { seq: 1, commands: [mesh, texture, ...materials] }, world, views: [view], needs: ['texture-levels'],
  };
}

function maskedStep(): Boundary3Scene['maskedCoverage'] {
  const behind: Rgba = [40, 200, 90, 255];
  const covered: Rgba = [200, 120, 40, 255];
  const ignoring: Rgba = [60, 90, 220, 255];
  // Texture 1: white, opaque in its left four columns and transparent in its right four. Texture 2: white, alpha 255 everywhere.
  const half = rgba8Texture(1, 8, 8, true, (x) => [255, 255, 255, x < 4 ? 255 : 0]);
  const materials: MaterialCommand[] = [
    { ...maskedMaterial(1, [...MID_TONE], 1, 0.5), wrap: 'clamp' },
    flatMaterial(2, [...behind]),
    { ...maskedMaterial(3, [...covered], 2, 0.5), wrap: 'clamp' },
    { ...flatMaterial(4, [...ignoring]), textures: [1, 0, 0, 0, 0], wrap: 'clamp' },
  ];
  const back = translateScale(0, 0, -7, 4);
  const { world, handles } = worldOf([
    { entity: 841, mesh: 1, material: 1, at: FULL() },
    { entity: 842, mesh: 1, material: 2, at: back },
    { entity: 843, mesh: 1, material: 3, at: LEFT() },
    { entity: 844, mesh: 1, material: 4, at: RIGHT() },
  ]);
  const list = (n: number, ...rows: number[]): FrameRequest => ({ ...baseFrame(n), draw: { handles: Uint32Array.from(rows, (r) => handles[r]), lods: new Uint8Array(rows.length) } });
  const colour = (m: number): [number, number, number] => unlitFragment({ material: materials[m - 1], texels: { baseColor: WHITE }, tint: WHITE }).color;
  const near = depthAt(-5);
  const far = depthAt(-7);
  return {
    resources: { seq: 1, commands: [texturedQuad(1), half, flatTexture(2, WHITE, true), ...materials] },
    world,
    views: [
      {
        frame: list(631, 0, 1),
        samples: [
          { ...sample('alpha 255: the masked quad', 16, 32, 841, colour(1)), depth: near },
          { ...sample('alpha 0: cut, the quad behind shows', 48, 32, 842, colour(2)), depth: far },
        ],
      },
      {
        frame: list(632, 2, 3, 1),
        samples: [
          { ...sample('masked, texture alpha 255 everywhere: covered', 16, 32, 843, colour(3)), depth: near },
          { ...sample('opaque, texture alpha 255: covered', 40, 32, 844, colour(4)), depth: near },
          { ...sample('opaque, texture alpha 0: alpha ignored, covered', 56, 32, 844, colour(4)), depth: near },
        ],
      },
    ],
  };
}

function setAttributesStep(): Boundary3Scene['setAttributes'] {
  const factor: [number, number, number, number] = [200, 200, 200, 255];
  const tint: Rgba = [255, 160, 96, 255];
  const material = flatMaterial(1, factor);
  const { world, handles } = worldOf([{ entity: 851, mesh: 1, material: 1, at: LEFT() }, { entity: 852, mesh: 1, material: 1, at: RIGHT() }]);
  const pool = createHandlePool(16);
  let never = 0;
  for (let i = 0; i < 3; i++) never = pool.alloc();
  const colour = (t: Rgba): [number, number, number] => unlitFragment({ material, texels: {}, tint: t }).color;
  const view = (n: number, left: Rgba): ConformanceView =>
    ({ frame: baseFrame(n), samples: [sample('left', 16, 32, 851, colour(left)), sample('right', 48, 32, 852, colour(WHITE))] });
  return {
    resources: { seq: 1, commands: [quad(1), material] },
    world,
    before: view(641, WHITE),
    unknownHandle: tintBatch([handles[0], never], [tint, tint]),
    change: tintBatch([handles[0]], [tint]),
    after: view(642, tint),
  };
}

function refusalStep(n: number, entity: number, look: LookId, hash: number): RefusalStep {
  const { world } = worldOf([{ entity, mesh: 1, material: 1, at: LEFT() }]);
  return {
    resources: { seq: 1, commands: [quad(1), flatMaterial(1, [...MID_TONE])] },
    world,
    refused: { ...litFrame(n, 'realistic-v1'), lighting: { ...(litFrame(n, 'realistic-v1').lighting as FrameLighting), look, lookHash: hash } },
    valid: { frame: baseFrame(n + 1), samples: [sample('left', 16, 32, entity, [MID_TONE[0], MID_TONE[1], MID_TONE[2]])] },
  };
}

/** Every step of boundary version 3. */
export function buildBoundary3Scene(): Boundary3Scene {
  const own = lookHash(LOOKS['realistic-v1']);
  return {
    ...buildLitColourSteps(),
    stylisedSuppression: suppressionStep(),
    maskedCoverage: maskedStep(),
    setAttributes: setAttributesStep(),
    unknownLook: refusalStep(651, 861, 'no-such-look' as LookId, own),
    // The look's own parameters under the shading rules before this build's: the refusal names that revision.
    wrongLookHash: refusalStep(661, 871, 'realistic-v1', lookHash(LOOKS['realistic-v1'], SHADING_RULES_REVISION - 1)),
    shadow: shadowStep(),
    shadowPart: shadowPartStep(),
    water: waterStep(),
  };
}
