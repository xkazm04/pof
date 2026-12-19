/**
 * The small scenes of the executor conformance sequence (run by the trial harness on every executor and API). Pure
 * data: no executor, no graphics API, no file reads. Every batch is built fresh, so a caller may hand it to an
 * executor as is.
 *
 * The first eleven steps share one world. At revision 1 it holds three instances of a 2x2 quad at depth 0.4 under
 * `ortho(-2, 2, -2, 2, 1, 11)`:
 *  - A, entity 7, material 1 (`MID_TONE`), centred at x = -1: the left half of the viewport;
 *  - B, entity `WIDE_ID`, material 2, centred at x = +1: the right half;
 *  - M, entity 9, mesh 99, which is never created: skipped and counted.
 * The quads meet at x = 0, a pixel boundary, so no sample pixel sits on a shared edge.
 *
 * The twelve boundary-2 steps after them (`busy` .. `forced-loss`) share no state: each starts from a fresh init and
 * carries its own batches from seq 1 and revision 1, its frames and its expected samples, so the harness only applies
 * and compares, and one failing step cannot make the next one fail. Every frame of those steps has its own frame
 * number. Texture bytes come from the caller (`ConformanceTextures`); the colours the fixtures are stated to hold are
 * restated here as constants (a test compares them with `engine-stream`'s fixture JSON).
 */
import { emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import type { FrameRequest } from './frame.ts';
import { createHandlePool } from './handles.ts';
import { identity, ortho, translateScale } from './mat4.ts';
import { TEXTURE_ROLES, flatMaterial, levelBytes, pms1Mesh } from './resources.ts';
import type { MaterialCommand, ResourceBatch, ResourceCommand, TextureCommand, TextureRole, TextureTarget } from './resources.ts';
import { shade } from './shading.ts';

export const CONFORMANCE_SIZE = 64;
/** A colour no gamma, tone mapping or sRGB step leaves unchanged; captured with tolerance 0. */
export const MID_TONE: readonly [number, number, number, number] = [128, 64, 200, 255];
/** An entity id past 2^24, so a float path cannot carry it exactly. */
export const WIDE_ID = 0x01020304;
/** Per channel, for every colour sample of the boundary-2 steps. Entity ids are compared exactly. */
export const CONFORMANCE_COLOR_TOLERANCE = 6;
/** What `debugRole` shows where the material has no texture in that role. */
export const NO_ROLE_COLOR: readonly [number, number, number] = [255, 0, 255];

/** The texture fixtures of `engine-stream/test/fixtures/textures`. */
export type FixtureTexture = 'base' | 'normal' | 'orm' | 'emissive' | 'light' | 'quad16';
export type UniformFixture = Exclude<FixtureTexture, 'quad16'>;

/** Each fixture's size, level count and transfer (sRGB or linear), as `fixtures.json` states them. */
export const FIXTURE_TEXTURES: Readonly<Record<FixtureTexture, { width: number; height: number; levels: number; srgb: boolean }>> = {
  base: { width: 8, height: 8, levels: 4, srgb: true },
  normal: { width: 8, height: 8, levels: 4, srgb: false },
  orm: { width: 8, height: 8, levels: 4, srgb: false },
  emissive: { width: 8, height: 8, levels: 4, srgb: true },
  light: { width: 8, height: 8, levels: 4, srgb: false },
  quad16: { width: 16, height: 16, levels: 5, srgb: true },
};

/** The stored bytes of each one-colour fixture (`<name>.rgb` in `fixtures.json`). */
export const FIXTURE_TEXELS: Readonly<Record<UniformFixture, readonly [number, number, number]>> = {
  base: [200, 60, 40],
  normal: [128, 128, 255],
  orm: [240, 120, 20],
  emissive: [30, 200, 220],
  light: [180, 180, 180],
};

/** The stored bytes of each quadrant of `quad16` (`quad16.rgb.{tl,tr,bl,br}`), as stored: row 0 is the top. */
export const QUAD16_TEXELS: Readonly<Record<'tl' | 'tr' | 'bl' | 'br', readonly [number, number, number]>> = {
  tl: [220, 40, 40],
  tr: [40, 200, 60],
  bl: [40, 80, 220],
  br: [230, 230, 60],
};

/** The fixture that fills each texture role in the `roles` step. */
export const ROLE_FIXTURES: Readonly<Record<TextureRole, UniformFixture>> = {
  baseColor: 'base', normal: 'normal', orm: 'orm', emissive: 'emissive', light: 'light',
};

/**
 * The texture bytes the scene is built from: every level of each fixture in `target`, level 0 first. `realTexels`
 * false says the bytes are not the fixtures' (zero-filled, `zeroTextures`), so no colour that depends on a texel can
 * be checked; absent means true.
 */
export interface ConformanceTextures {
  target: TextureTarget;
  levelsOf(name: FixtureTexture): Uint8Array[];
  realTexels?: boolean;
}

/** Zero-filled levels of the right `levelBytes` length for every fixture, in `target`; `realTexels` is false. */
export function zeroTextures(target: TextureTarget): ConformanceTextures {
  return {
    target,
    realTexels: false,
    levelsOf: (name) => {
      const f = FIXTURE_TEXTURES[name];
      return Array.from({ length: f.levels }, (_, l) => new Uint8Array(levelBytes(target, f.width, f.height, l)));
    },
  };
}

/**
 * One pixel of a capture: its entity id exactly, its colour within `CONFORMANCE_COLOR_TOLERANCE`. `needsTexels` marks
 * a colour that comes from texture bytes, so it is compared only when the scene's texels are the fixtures'
 * (`realTexels`); every other colour (a flat factor, the background, 255, 0, 255 for an absent role) always is.
 */
export interface ConformanceSample {
  name: string;
  x: number;
  y: number;
  entityId: number;
  color: readonly [number, number, number];
  needsTexels?: true;
}

/** A frame and what its capture must show. */
export interface ConformanceView {
  frame: FrameRequest;
  samples: ConformanceSample[];
}

/** A step's resources (seq 1) and world (revision 1), applied after its fresh init. */
export interface DrawnStep {
  resources: ResourceBatch;
  world: WorldChangeBatch;
}

/** A texture replaced under a material pair (`replace-texture`, `failed-replace`). */
export interface ReplaceStep extends DrawnStep {
  before: ConformanceView;
  /** seq 2: the replacement. */
  replace: ResourceBatch;
  after: ConformanceView;
}

export interface ConformanceScene {
  /** seq 1: mesh 1 (the quad), material 1 (`MID_TONE`), material 2. */
  resources: ResourceBatch;
  /** seq 2 sent first: refused with seq-gap. */
  seqGap: ResourceBatch;
  /** seq 2: a release of mesh 77, never created: refused with unknown-id. */
  unknownRelease: ResourceBatch;
  /** seq 2, valid: material 3. */
  second: ResourceBatch;
  /** seq 3: a material whose red channel is 256: refused with failed. */
  badColour: ResourceBatch;
  /** seq 3: a mesh with an index past its vertex count: refused with failed. */
  badIndex: ResourceBatch;
  /** Revision 2 sent to an empty world: refused with revision-gap. */
  revisionGap: WorldChangeBatch;
  /** Revision 1: A, B and M. */
  world: WorldChangeBatch;
  /** No draw list: every live instance. */
  frame: FrameRequest;
  /** A locked list naming A only (a strict subset). */
  subsetFrame: FrameRequest;
  /** A locked list naming A and a handle that was never live (ignored, and counted in ignoredHandles). */
  staleFrame: FrameRequest;
  /** Where A is: the colour must be `MID_TONE` exactly. */
  midTone: { x: number; y: number; color: readonly [number, number, number, number] };
  /** Where B is: the entity id must be `WIDE_ID` exactly. */
  wideId: { x: number; y: number; entityId: number };
  /** What stats() says after each capture. */
  expect: {
    all: { instances: 2; skippedInstances: 1; drawCalls: 2; ignoredHandles: 0 };
    subset: { instances: 1; skippedInstances: 0; drawCalls: 1; ignoredHandles: 0 };
    stale: { instances: 1; skippedInstances: 0; drawCalls: 1; ignoredHandles: 1 };
  };

  /** False when the texture bytes are not the fixtures' (`zeroTextures`): colours that need texels are not checked. */
  realTexels: boolean;
  /** Two overlapping applyResources: `second` (seq 2) answers busy while `first` (seq 1) has not settled. */
  busy: { first: ResourceBatch; second: ResourceBatch };
  /**
   * seq 1 both: a bad material before a release of an unknown id (failed), and the same two swapped (unknown-id).
   * `unsupported(target)`: a valid 4 x 4 one-level texture in `target` (one the executor does not list) before a release
   * of an unknown id (failed, naming the target), and the same two swapped (unknown-id).
   */
  refusalOrder: {
    invalidFirst: ResourceBatch;
    releaseFirst: ResourceBatch;
    unsupported(target: TextureTarget): { targetFirst: ResourceBatch; releaseFirst: ResourceBatch };
  };
  /** A two-LOD, two-part mesh drawn as four rows (each LOD and part once) and a fifth naming part 2, which it lacks. */
  lodsAndParts: DrawnStep & { view: ConformanceView; expect: { instances: 4; skippedInstances: 1 } };
  /** A front-facing quad on the left, a back-facing one on the right that leaves the background. */
  cull: DrawnStep & { view: ConformanceView };
  /** `quad16` on a screen-filling quad: each quadrant's centre is `shade()` of its texel with a white factor. */
  textured: DrawnStep & { view: ConformanceView };
  /** One material with all five fixtures (left) and one without textures (right); one view per role, in TEXTURE_ROLES order. */
  roles: DrawnStep & { views: ConformanceView[] };
  /** Two materials share texture 1 (`base`); seq 2 replaces it with `emissive`: both samples change. */
  replaceTexture: ReplaceStep;
  /**
   * `quad16` shared by two materials of uv scale 2 (the quad spans uv 0..2), `repeat` on the left quad and `clamp` on the
   * right. At uv (1.25, 0.25) `repeat` shows the top-left quadrant and `clamp` the top-right one (the edge texel); at uv
   * (0.25, 0.25) both show the top-left quadrant. One wrap used for both quads reads wrong on one side.
   */
  sharedTextureWraps: DrawnStep & { view: ConformanceView };
  /** As `replaceTexture`, but the replacement's level 0 is one byte short: failed, and both samples are unchanged. */
  failedReplace: ReplaceStep;
  /** Canvas 64, viewport 48 x 32: the capture has that size and the picture is drawn into it. */
  viewportDiffers: DrawnStep & { view: ConformanceView };
  /** A valid 64 x 64 frame; the harness replaces a side with 0 or `maxTextureSize + 1`. */
  viewportLimit: DrawnStep & { view: ConformanceView };
  /** A view checked before `forceLoss` and again after destroy, init and the replay of `resources` and `world`. */
  forcedLoss: DrawnStep & { view: ConformanceView; lostResources: ResourceBatch; lostWorld: WorldChangeBatch };
}

/** Counter-clockwise seen from the camera on +Z, so the quads are front-facing. */
const QUAD_POSITIONS = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
const QUAD_INDICES = [0, 1, 2, 0, 2, 3];
/** The same quad clockwise seen from the camera: back-facing. */
const BACK_INDICES = [0, 2, 1, 0, 3, 2];
/** uv (0, 0) at the top-left corner on screen, so a texture shows as stored (row 0 at the top). */
const QUAD_UVS = [0, 1, 1, 1, 1, 0, 0, 0];
const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const BACKGROUND: readonly [number, number, number] = [0, 0, 0];

function quad(id: number, indices: readonly number[] = QUAD_INDICES): ResourceCommand {
  return pms1Mesh(id, QUAD_POSITIONS, [{ indices }]);
}

const texturedQuad = (id: number): ResourceCommand => pms1Mesh(id, QUAD_POSITIONS, [{ indices: QUAD_INDICES }], QUAD_UVS);

/** A material naming `textures` in TEXTURE_ROLES order, factor `baseColor`, clamped. */
function texturedMaterial(id: number, textures: [number, number, number, number, number], baseColor = WHITE): MaterialCommand {
  return { ...flatMaterial(id, baseColor), textures, wrap: 'clamp' };
}

/** The base frame of the steps: identity view, `ortho(-2, 2, -2, 2, 1, 11)`, 64 x 64, no draw list. */
function baseFrame(frame: number, viewport = { width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE }): FrameRequest {
  return { frame, tick: frame, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport, resetHistory: true };
}

/** The whole viewport, its left half and its right half (both 32 pixels tall, rows 16..48), at depth 0.4. */
const FULL = (): Float32Array => translateScale(0, 0, -5, 4);
const LEFT = (): Float32Array => translateScale(-1, 0, -5, 2);
const RIGHT = (): Float32Array => translateScale(1, 0, -5, 2);

interface Row { entity: number; mesh: number; material: number; part?: number; at: Float32Array }

/** Revision 1 creating `rows`; answers the batch and the handles in row order. */
function worldOf(rows: readonly Row[]): { world: WorldChangeBatch; handles: number[] } {
  const pool = createHandlePool(16);
  const handles = rows.map(() => pool.alloc());
  const world = emptyBatch(1);
  world.create = {
    handles: Uint32Array.from(handles),
    entityIds: Uint32Array.from(rows, (r) => r.entity),
    meshes: Uint32Array.from(rows, (r) => r.mesh),
    materials: Uint32Array.from(rows, (r) => r.material),
    parts: Uint32Array.from(rows, (r) => r.part ?? 0),
    // A quad of side s centred on the translation: its corners are s / sqrt(2) away.
    boundsRadii: Float32Array.from(rows, (r) => r.at[0] * Math.SQRT1_2),
    transforms: Float32Array.from(rows.flatMap((r) => [...r.at])),
  };
  return { world, handles };
}

const sample = (name: string, x: number, y: number, entityId: number, color: readonly [number, number, number]): ConformanceSample =>
  ({ name, x, y, entityId, color });
/** A sample whose colour comes from texture bytes. */
const texelSample = (name: string, x: number, y: number, entityId: number, color: readonly [number, number, number]): ConformanceSample =>
  ({ name, x, y, entityId, color, needsTexels: true });
const flat = (c: readonly number[]): [number, number, number] => shade(undefined, c, undefined);

/** A texture command of fixture `name` from the caller's levels, `levels` replaced when given. */
function fixture(id: number, name: FixtureTexture, t: ConformanceTextures, levels?: Uint8Array[]): TextureCommand {
  const f = FIXTURE_TEXTURES[name];
  return { op: 'createTexture', id, target: t.target, srgb: f.srgb, width: f.width, height: f.height, levels: levels ?? t.levelsOf(name) };
}

/** The pair of rows sharing texture 1 through material 1 (white) and material 2 (`TINTED`), and their two views. */
const TINTED: [number, number, number, number] = [255, 160, 96, 255];
function replaceStep(t: ConformanceTextures, entities: [number, number], frames: [number, number], replacement: Uint8Array[], changes: boolean): ReplaceStep {
  const { world } = worldOf([
    { entity: entities[0], mesh: 1, material: 1, at: LEFT() },
    { entity: entities[1], mesh: 1, material: 2, at: RIGHT() },
  ]);
  const view = (frame: number, texel: readonly number[]): ConformanceView => ({
    frame: baseFrame(frame),
    samples: [
      texelSample('white', 16, 32, entities[0], shade(texel, WHITE, undefined)),
      texelSample('tinted', 48, 32, entities[1], shade(texel, TINTED, undefined)),
    ],
  });
  return {
    resources: {
      seq: 1,
      commands: [texturedQuad(1), fixture(1, 'base', t), texturedMaterial(1, [1, 0, 0, 0, 0]), texturedMaterial(2, [1, 0, 0, 0, 0], TINTED)],
    },
    world,
    before: view(frames[0], FIXTURE_TEXELS.base),
    replace: { seq: 2, commands: [fixture(1, 'emissive', t, replacement)] },
    after: view(frames[1], changes ? FIXTURE_TEXELS.emissive : FIXTURE_TEXELS.base),
  };
}

/** The four quadrant quads of the `lods-and-parts` mesh, each half a unit, counter-clockwise: TL, TR, BL, BR. */
function lodMesh(id: number): ResourceCommand {
  const corners: [number, number][] = [[-0.5, 0], [0, 0], [-0.5, -0.5], [0, -0.5]];
  const positions = corners.flatMap(([x, y]) => [x, y, 0, x + 0.5, y, 0, x + 0.5, y + 0.5, 0, x, y + 0.5, 0]);
  const quadAt = (k: number): number[] => QUAD_INDICES.map((i) => i + 4 * k);
  return pms1Mesh(id, positions, [
    { indices: [...quadAt(0), ...quadAt(1)], parts: [0, 6, 6, 6] }, // LOD 0: part 0 top-left, part 1 top-right
    { indices: [...quadAt(2), ...quadAt(3)], parts: [0, 6, 6, 6] }, // LOD 1: part 0 bottom-left, part 1 bottom-right
  ]);
}

/** The data of the twelve boundary-2 steps; see `ConformanceScene`. */
function boundary2Steps(t: ConformanceTextures): Omit<ConformanceScene, keyof ReturnType<typeof phase1Steps>> {
  const flatResources = (): ResourceBatch => ({ seq: 1, commands: [quad(1), flatMaterial(1, [...MID_TONE])] });
  const mid = flat(MID_TONE);

  const lods = worldOf([
    { entity: 41, mesh: 1, material: 1, part: 0, at: FULL() },
    { entity: 42, mesh: 1, material: 1, part: 1, at: FULL() },
    { entity: 43, mesh: 1, material: 1, part: 0, at: FULL() },
    { entity: 44, mesh: 1, material: 1, part: 1, at: FULL() },
    { entity: 45, mesh: 1, material: 1, part: 2, at: FULL() },
  ]);
  const lodsFrame: FrameRequest = { ...baseFrame(201), draw: { handles: Uint32Array.from(lods.handles), lods: Uint8Array.of(0, 0, 1, 5, 0) } };

  const cull = worldOf([{ entity: 51, mesh: 1, material: 1, at: LEFT() }, { entity: 52, mesh: 2, material: 1, at: RIGHT() }]);
  const textured = worldOf([{ entity: 61, mesh: 1, material: 1, at: FULL() }]);
  const roles = worldOf([{ entity: 71, mesh: 1, material: 1, at: LEFT() }, { entity: 72, mesh: 1, material: 2, at: RIGHT() }]);
  const differs = worldOf([{ entity: 91, mesh: 1, material: 1, at: LEFT() }]);
  const limit = worldOf([{ entity: 95, mesh: 1, material: 1, at: LEFT() }]);
  const loss = worldOf([{ entity: 101, mesh: 1, material: 1, at: LEFT() }]);
  const wraps = worldOf([{ entity: 111, mesh: 1, material: 1, at: LEFT() }, { entity: 112, mesh: 1, material: 2, at: RIGHT() }]);
  const scaled = (id: number, wrap: 'repeat' | 'clamp'): MaterialCommand => ({ ...texturedMaterial(id, [1, 0, 0, 0, 0]), uv: [2, 2, 0, 0], wrap });

  const short = t.levelsOf('emissive').map((l, i) => (i === 0 ? l.slice(0, l.length - 1) : l));
  const texel = (q: keyof typeof QUAD16_TEXELS): [number, number, number] => shade(QUAD16_TEXELS[q], WHITE, undefined);

  return {
    realTexels: t.realTexels !== false,
    busy: {
      first: flatResources(),
      second: { seq: 2, commands: [flatMaterial(2, [10, 200, 30, 255])] },
    },
    refusalOrder: {
      invalidFirst: { seq: 1, commands: [flatMaterial(1, [256, 0, 0, 255]), { op: 'release', kind: 'mesh', id: 77 }] },
      releaseFirst: { seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 77 }, flatMaterial(1, [256, 0, 0, 255])] },
      unsupported: (target) => {
        const texture = (): TextureCommand => ({ op: 'createTexture', id: 1, target, srgb: false, width: 4, height: 4, levels: [new Uint8Array(levelBytes(target, 4, 4, 0))] });
        return {
          targetFirst: { seq: 1, commands: [texture(), { op: 'release', kind: 'mesh', id: 77 }] },
          releaseFirst: { seq: 1, commands: [{ op: 'release', kind: 'mesh', id: 77 }, texture()] },
        };
      },
    },
    lodsAndParts: {
      resources: { seq: 1, commands: [lodMesh(1), flatMaterial(1, [...MID_TONE])] },
      world: lods.world,
      view: {
        frame: lodsFrame,
        samples: [
          sample('lod 0 part 0', 16, 16, 41, mid),
          sample('lod 0 part 1', 48, 16, 42, mid),
          sample('lod 1 part 0', 16, 48, 43, mid),
          sample('lod 5 (past the last) part 1', 48, 48, 44, mid),
        ],
      },
      expect: { instances: 4, skippedInstances: 1 },
    },
    cull: {
      resources: { seq: 1, commands: [quad(1), quad(2, BACK_INDICES), flatMaterial(1, [...MID_TONE])] },
      world: cull.world,
      view: { frame: baseFrame(211), samples: [sample('front-facing', 16, 32, 51, mid), sample('back-facing', 48, 32, 0, BACKGROUND)] },
    },
    textured: {
      resources: { seq: 1, commands: [texturedQuad(1), fixture(1, 'quad16', t), texturedMaterial(1, [1, 0, 0, 0, 0])] },
      world: textured.world,
      view: {
        frame: baseFrame(221),
        samples: [
          texelSample('top-left', 16, 16, 61, texel('tl')),
          texelSample('top-right', 48, 16, 61, texel('tr')),
          texelSample('bottom-left', 16, 48, 61, texel('bl')),
          texelSample('bottom-right', 48, 48, 61, texel('br')),
        ],
      },
    },
    roles: {
      resources: {
        seq: 1,
        commands: [
          texturedQuad(1),
          ...TEXTURE_ROLES.map((role, i) => fixture(i + 1, ROLE_FIXTURES[role], t)),
          texturedMaterial(1, [1, 2, 3, 4, 5]),
          flatMaterial(2, WHITE),
        ],
      },
      world: roles.world,
      views: TEXTURE_ROLES.map((role, i) => ({
        frame: { ...baseFrame(231 + i), debugRole: role },
        samples: [texelSample(`${role} held`, 16, 32, 71, FIXTURE_TEXELS[ROLE_FIXTURES[role]]), sample(`${role} absent`, 48, 32, 72, NO_ROLE_COLOR)],
      })),
    },
    replaceTexture: replaceStep(t, [81, 82], [241, 242], t.levelsOf('emissive'), true),
    failedReplace: replaceStep(t, [86, 87], [251, 252], short, false),
    sharedTextureWraps: {
      resources: { seq: 1, commands: [texturedQuad(1), fixture(1, 'quad16', t), scaled(1, 'repeat'), scaled(2, 'clamp')] },
      world: wraps.world,
      // Each half quad spans 32 x 32 pixels (x 0..32 or 32..64, rows 16..48) and uv 0..2, one texel of quad16 per pixel.
      // Pixel x 20 (centre 20.5) is uv 1.28 and x 4 is uv 0.28 across the quad; row 20 is uv 0.28 down it, four texels
      // from any quadrant edge.
      view: {
        frame: baseFrame(256),
        samples: [
          texelSample('repeat at uv 1.25', 20, 20, 111, texel('tl')),
          texelSample('clamp at uv 1.25', 52, 20, 112, texel('tr')),
          texelSample('repeat at uv 0.25', 4, 20, 111, texel('tl')),
          texelSample('clamp at uv 0.25', 36, 20, 112, texel('tl')),
        ],
      },
    },
    viewportDiffers: {
      resources: flatResources(),
      world: differs.world,
      // At 48 x 32 the left-half quad covers x 0..24 and rows 8..24. Drawn at the 64 x 64 canvas size instead and read
      // as its top-left 48 x 32 it would cover x 0..32 and rows 16..48; read as its bottom-left (a GL origin slip),
      // x 0..32 and rows 0..16. 'right of it' and 'above the 64 x 64 one' tell those from the right drawing.
      view: {
        frame: baseFrame(261, { width: 48, height: 32 }),
        samples: [
          sample('inside', 12, 16, 91, mid), sample('outside', 36, 16, 0, BACKGROUND), sample('right of it', 28, 16, 0, BACKGROUND),
          sample('above the 64 x 64 one', 12, 10, 91, mid),
        ],
      },
    },
    viewportLimit: {
      resources: flatResources(),
      world: limit.world,
      view: { frame: baseFrame(271), samples: [sample('left', 16, 32, 95, mid)] },
    },
    forcedLoss: {
      resources: flatResources(),
      world: loss.world,
      view: { frame: baseFrame(281), samples: [sample('left', 16, 32, 101, mid), sample('right', 48, 32, 0, BACKGROUND)] },
      lostResources: { seq: 2, commands: [flatMaterial(2, [1, 2, 3, 255])] },
      lostWorld: emptyBatch(2),
    },
  };
}

/** The data of the first eleven steps (one shared world). */
function phase1Steps() {
  const pool = createHandlePool(16);
  const [a, b, m, never] = [pool.alloc(), pool.alloc(), pool.alloc(), pool.alloc()];

  const world = emptyBatch(1);
  const at = (x: number): Float32Array => translateScale(x, 0, -5, 2);
  world.create = {
    handles: Uint32Array.of(a, b, m),
    entityIds: Uint32Array.of(7, WIDE_ID, 9),
    meshes: Uint32Array.of(1, 1, 99),
    materials: Uint32Array.of(1, 2, 1),
    parts: Uint32Array.of(0, 0, 0),
    boundsRadii: Float32Array.of(Math.SQRT2, Math.SQRT2, Math.SQRT2),
    transforms: Float32Array.from([...at(-1), ...at(1), ...at(0)]),
  };
  const revisionGap = emptyBatch(2);
  revisionGap.create = {
    handles: Uint32Array.of(a), entityIds: Uint32Array.of(7), meshes: Uint32Array.of(1), materials: Uint32Array.of(1),
    parts: Uint32Array.of(0), boundsRadii: Float32Array.of(1), transforms: at(-1),
  };

  const frame = baseFrame(1);
  const listed = (handles: number[]): FrameRequest => ({
    ...frame, draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) },
  });

  return {
    resources: {
      seq: 1,
      commands: [quad(1), flatMaterial(1, [...MID_TONE]), flatMaterial(2, [10, 200, 30, 255])],
    },
    seqGap: { seq: 2, commands: [flatMaterial(5, [1, 2, 3, 255])] },
    unknownRelease: { seq: 2, commands: [{ op: 'release', kind: 'mesh', id: 77 } as ResourceCommand] },
    second: { seq: 2, commands: [flatMaterial(3, [40, 50, 60, 255])] },
    badColour: { seq: 3, commands: [flatMaterial(4, [256, 0, 0, 255])] },
    badIndex: { seq: 3, commands: [quad(2, [0, 1, 4])] },
    revisionGap,
    world,
    frame,
    subsetFrame: listed([a]),
    staleFrame: listed([a, never]),
    midTone: { x: CONFORMANCE_SIZE / 4, y: CONFORMANCE_SIZE / 2, color: MID_TONE },
    wideId: { x: (CONFORMANCE_SIZE * 3) / 4, y: CONFORMANCE_SIZE / 2, entityId: WIDE_ID },
    expect: {
      all: { instances: 2 as const, skippedInstances: 1 as const, drawCalls: 2 as const, ignoredHandles: 0 as const },
      subset: { instances: 1 as const, skippedInstances: 0 as const, drawCalls: 1 as const, ignoredHandles: 0 as const },
      stale: { instances: 1 as const, skippedInstances: 0 as const, drawCalls: 1 as const, ignoredHandles: 1 as const },
    },
  };
}

/** Every step's data. `textures` gives the fixture bytes the texture steps upload (`zeroTextures` until real bytes are wired). */
export function buildConformanceScene(textures: ConformanceTextures): ConformanceScene {
  return { ...phase1Steps(), ...boundary2Steps(textures) };
}
