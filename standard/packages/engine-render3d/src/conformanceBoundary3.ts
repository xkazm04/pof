/**
 * The conformance steps of boundary version 3 that are not one shading term: masked coverage, `setAttributes`, the two
 * look refusals, the stylised look's coarse colour sample, and the two shadow steps; and `buildBoundary3Scene`, which
 * gathers them with the analytic colour steps of `conformanceLit.ts`. Pure data. No expected colour is typed in: each
 * is `litFragment`, `unlitFragment` or version 2's `shade`.
 */
import { LOOKS, lookHash, referenceLight } from '@pof-std/engine-materials';
import type { LookId, Vec3 } from '@pof-std/engine-materials';
import type { WorldChangeBatch } from './changes.ts';
import { buildLitColourSteps, depthAt, inRow, litFrame, litStep, normalAtCosine, tintBatch, SUN_ONLY } from './conformanceLit.ts';
import type { FixtureQuad, LitColourSteps, LitStep, LitView } from './conformanceLit.ts';
import { CONFORMANCE_FAR, CONFORMANCE_NEAR, FULL, LEFT, MID_TONE, RIGHT, WHITE, baseFrame, pixelAt, quad, sample, texturedQuad, worldOf } from './conformanceParts.ts';
import type { ConformanceView, DrawnStep } from './conformanceParts.ts';
import { ROW_PART } from './frame.ts';
import type { FrameLighting, FrameRequest, FrameShadow } from './frame.ts';
import { createHandlePool } from './handles.ts';
import { litFragment, unlitFragment } from './litRules.ts';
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
  /** A lit frame naming a known look with another hash. */
  wrongLookHash: RefusalStep;
  /**
   * A caster between the camera and two receivers, under a shadow map that looks down -Z. On a placed row: under the
   * caster and beside it, both well inside the map (the map's answer alone), and one of each in the fade band (the blend
   * toward the row's baked sample). On a surface with a light texture, as terrain has: under the caster, beside it (the
   * smaller of the map's answer and the texture's r), and in the fade band (the blend toward the texture's g). The
   * caster is not in the colour list. Needs a shadow map.
   */
  shadow: LitStep & { expect: { casters: number } };
  /**
   * Two casters: one whose listed part replaces its row's (the row's own part would shade the whole receiver, the
   * listed one only its left half: terrain casting through its surface part; that part faces away from the light and
   * casts all the same), and one through its row's own part.
   * Needs a shadow map.
   */
  shadowPart: LitStep & { expect: { casters: number } };
}

/** The shadow block of the shadow steps: the map looks down -Z like the camera, one texel a pixel of the 64 x 64 frame. */
function shadowBlock(fadeStart: number): Omit<FrameShadow, 'draw'> {
  return { viewProjection: ortho(-2, 2, -2, 2, CONFORMANCE_NEAR, CONFORMANCE_FAR), mapSize: 64, texelWorld: 4 / 64, depthBias: 0.05, normalBias: 0.02, fadeStart };
}

/** Where a world position sits in that map: `max(|x|, |y|)` of its shadow clip position. */
const mapEdge = (p: Vec3): number => Math.max(Math.abs(p[0] / 2), Math.abs(p[1] / 2));
/** true when `p` is under the square of half side `half` centred on (cx, cy), seen along -Z. */
const under = (p: Vec3, cx: number, cy: number, half: number): boolean => Math.abs(p[0] - cx) < half && Math.abs(p[1] - cy) < half;

/**
 * The light of the shadow steps: no sky and no fog, the sun at (0, 0.6, 0.8). The map itself looks straight down -Z:
 * the frame gives the projection, and an executor that derived one from the sun's direction would shade other pixels.
 */
const SHADOW_LIGHT: Partial<FrameLighting> = { ...SUN_ONLY, sunDirection: [0, 0.6, 0.8] };

const PLASTER: Rgba = [233, 227, 213, 255];
const ROUGH = [255, 255, 0] as const;

function shadowStep(): Boundary3Scene['shadow'] {
  // Two receivers, 6 m from the camera, meet along the middle row. The upper one is a placed row: its baked value is its
  // sun sample, 128. The lower one has a light texture, as terrain has: r 102, visibility from the terrain alone, and
  // g 204, with the far occluders. A 2 m caster hangs over the left half of both, 3 m from the camera, and is not drawn
  // in colour.
  const quads: FixtureQuad[] = [
    {
      name: 'a row, under the caster, inside the map', entity: 801, x: 0, y: 2, z: -6, side: 4, sample: [24, 24], surface: { base: PLASTER, orm: ROUGH }, light: [128, 255],
      alsoAt: [
        { name: 'a row, beside the caster, inside the map', sample: [40, 24] },
        { name: 'a row, under the caster, in the fade band', sample: [8, 24] },
        { name: 'a row, beside the caster, in the fade band', sample: [55, 24] },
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
  const answer = (_q: FixtureQuad, p: Vec3): { visibility: number; edge: number } => ({ visibility: under(p, -1, 0, 1) ? 0 : 1, edge: mapEdge(p) });
  const frame: FrameRequest = { ...litFrame(601, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.5), draw: { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) } } };
  const step = litStep(
    'the shadow map and its fade, on a placed row and on a light-textured (terrain) surface: a caster above two receivers, judged four texels and more from every edge',
    quads, [frame],
    { needs: ['shadow-map'], shadow: answer, casters: (h) => ({ handles: Uint32Array.of(h[2]), lods: Uint8Array.of(0), parts: Uint16Array.of(ROW_PART) }) },
  );
  return { ...step, expect: { casters: 1 } };
}

function shadowPartStep(): Boundary3Scene['shadowPart'] {
  // Mesh 9: part 0 is the whole unit quad, part 1 its left half (the "surface" part of a two-part terrain-like mesh).
  // Part 1 is wound clockwise, so it faces away from the light: the shadow pass culls no face, and it casts all the same.
  const twoPart = pms1Mesh(9, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0, -0.5, 0, 0, 0.5, 0], [
    { indices: [0, 1, 2, 0, 2, 3, 0, 5, 4, 0, 3, 5], parts: [0, 6, 6, 6] },
  ]);
  const quads: FixtureQuad[] = [
    {
      name: 'under the listed part', entity: 821, x: 0, y: 0, z: -6, side: 4, sample: [16, 40], surface: { base: PLASTER, orm: ROUGH },
      alsoAt: [{ name: 'beside both casters', sample: [48, 44] }, { name: 'under the caster that casts through its own part', sample: [48, 16] }],
    },
    // B: a 1 m square at the top right, cast through its row's own part.
    { name: 'caster B', entity: 823, x: 1, y: 1, z: -3, side: 1, sample: [48, 16], surface: {}, drawn: false },
  ];
  const inShadow = (p: Vec3): boolean => p[0] < 0 || under(p, 1, 1, 0.5);
  const answer = (_q: FixtureQuad, p: Vec3): { visibility: number; edge: number } => ({ visibility: inShadow(p) ? 0 : 1, edge: mapEdge(p) });
  const frame: FrameRequest = { ...litFrame(611, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.9), draw: { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) } } };
  const step = litStep('a caster drawn through the part its list entry names, not its row\'s own part', quads, [frame], { needs: ['shadow-map'], shadow: answer });
  // Caster A is added by hand: its mesh has two parts, which the quad builder does not make. Its row draws part 0, the
  // whole 4 m square, which would shade everything; the list names part 1, the left half.
  const pool = createHandlePool(16);
  const taken = step.world.create.handles.length;
  let a = 0;
  for (let i = 0; i <= taken; i++) a = pool.alloc();
  const c = step.world.create;
  const append = <T extends Uint32Array | Float32Array | Uint8Array>(old: T, more: ArrayLike<number>): T => {
    const out = new (old.constructor as new (n: number) => T)(old.length + more.length);
    out.set(old);
    out.set(more, old.length);
    return out;
  };
  step.resources.commands.push(twoPart);
  step.world.create = {
    handles: append(c.handles, [a]), entityIds: append(c.entityIds, [822]), meshes: append(c.meshes, [9]), materials: append(c.materials, [1]),
    parts: append(c.parts, [0]), boundsRadii: append(c.boundsRadii, [4 * Math.SQRT1_2]), transforms: append(c.transforms, translateScale(0, 0, -3, 4)),
    tints: append(c.tints, WHITE), lights: append(c.lights, [255, 255]),
  };
  const view = step.views[0];
  view.frame.shadow = { ...(view.frame.shadow as FrameShadow), draw: { handles: Uint32Array.of(a, c.handles[1]), lods: Uint8Array.of(0, 0), parts: Uint16Array.of(1, ROW_PART) } };
  return { ...step, expect: { casters: 2 } };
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
  // `normalMipBias` levels up, a trilinear mix of levels 0 and 1 while the bias is below 1 and `coarse` from 1 on.
  const texture = rgba8Texture(1, 32, 32, true, (_x, _y, level) => (level === 0 ? fine : coarse), 6);
  const weight = Math.min(1, Math.max(0, look.params.normalMipBias));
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
    isolates: 'the stylised look\'s coarse colour sample: the base colour blends toward the texture sampled normalMipBias levels up, by the family\'s colourSuppression',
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
    wrongLookHash: refusalStep(661, 871, 'realistic-v1', (own ^ 1) >>> 0),
    shadow: shadowStep(),
    shadowPart: shadowPartStep(),
  };
}
