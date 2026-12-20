/**
 * What the conformance scenes share: the quad, the frame, where a row sits on screen, and the sample a capture is
 * compared with. Pure data builders; `conformanceScene.ts` (versions 1 and 2) and `conformanceLit.ts` (version 3) are
 * built from them.
 */
import { emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import type { FrameRequest } from './frame.ts';
import { createHandlePool } from './handles.ts';
import { identity, ortho, translateScale } from './mat4.ts';
import type { ResourceBatch, ResourceCommand } from './resources.ts';
import { pms1Mesh } from './sceneBuilders.ts';

export const CONFORMANCE_SIZE = 64;
/** A colour no gamma, tone mapping or sRGB step leaves unchanged; captured with tolerance 0. */
export const MID_TONE: readonly [number, number, number, number] = [128, 64, 200, 255];
/** Per channel, for every colour sample of the steps after the first eleven. Entity ids are compared exactly. */
export const CONFORMANCE_COLOR_TOLERANCE = 6;
/** How far a sample's depth may be from the expected one: both are float32 values of a 0..1 depth. */
export const CONFORMANCE_DEPTH_TOLERANCE = 1e-3;
export const BACKGROUND: readonly [number, number, number] = [0, 0, 0];
export const WHITE: [number, number, number, number] = [255, 255, 255, 255];

/**
 * One pixel of a capture: its entity id exactly, its colour within `CONFORMANCE_COLOR_TOLERANCE`, and its depth within
 * `CONFORMANCE_DEPTH_TOLERANCE` when `depth` is given. `needsTexels` marks a colour that comes from the caller's texture
 * bytes, so it is compared only when the scene's texels are the fixtures' (`realTexels`); every other colour (a flat
 * factor, the background, 255, 0, 255 for an absent role, a texture the scene wrote itself) always is.
 */
export interface ConformanceSample {
  name: string;
  x: number;
  y: number;
  entityId: number;
  color: readonly [number, number, number];
  needsTexels?: true;
  depth?: number;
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

/** Counter-clockwise seen from the camera on +Z, so the quads are front-facing. */
export const QUAD_POSITIONS = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
export const QUAD_INDICES = [0, 1, 2, 0, 2, 3];
/** uv (0, 0) at the top-left corner on screen, so a texture shows as stored (row 0 at the top). */
export const QUAD_UVS = [0, 1, 1, 1, 1, 0, 0, 0];

/** The unit quad without uv, facing +Z. */
export function quad(id: number, indices: readonly number[] = QUAD_INDICES): ResourceCommand {
  return pms1Mesh(id, QUAD_POSITIONS, [{ indices }]);
}

/** The unit quad with uv 0..1, facing +Z, its vertex normal `normal` (default +Z). */
export const texturedQuad = (id: number, normal?: readonly [number, number, number]): ResourceCommand =>
  pms1Mesh(id, QUAD_POSITIONS, [{ indices: QUAD_INDICES }], QUAD_UVS, normal);

/** The near and far planes of the steps' projection, `ortho(-2, 2, -2, 2, 1, 11)`: a row at view z = -d has depth (d - 1) / 10. */
export const CONFORMANCE_NEAR = 1;
export const CONFORMANCE_FAR = 11;

/** The base frame of the steps: identity view (the camera at the origin, looking down -Z), `ortho(-2, 2, -2, 2, 1, 11)`, 64 x 64, no draw list. */
export function baseFrame(frame: number, viewport = { width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE }): FrameRequest {
  return { frame, tick: frame, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, CONFORMANCE_NEAR, CONFORMANCE_FAR), viewport, resetHistory: true };
}

/** The whole viewport, its left half and its right half (both 32 pixels tall, rows 16..48), at depth 0.4. */
export const FULL = (): Float32Array => translateScale(0, 0, -5, 4);
export const LEFT = (): Float32Array => translateScale(-1, 0, -5, 2);
export const RIGHT = (): Float32Array => translateScale(1, 0, -5, 2);

/**
 * As `translateScale`, with the row turned a quarter turn about +Z first (counter-clockwise seen from the camera): local
 * +X goes to world +Y and local +Y to world -X. A unit quad still covers the same square and still faces the camera;
 * its vertex normal and tangent turn with it, which is what a step with such a row checks.
 */
export function quarterTurn(x: number, y: number, z: number, s: number): Float32Array {
  const m = new Float32Array(16);
  m[1] = s;
  m[4] = -s;
  m[10] = s;
  m[12] = x;
  m[13] = y;
  m[14] = z;
  m[15] = 1;
  return m;
}

/**
 * The world position of the centre of pixel (x, y) of the 64 x 64 base frame, on a row at view z = `z`: the projection
 * spans x and y -2..2, row 0 at the top.
 */
export function pixelAt(x: number, y: number, z: number): [number, number, number] {
  return [((x + 0.5) / CONFORMANCE_SIZE) * 4 - 2, 2 - ((y + 0.5) / CONFORMANCE_SIZE) * 4, z];
}

/** A world row of a step: tint and light default to white and to 255, 255. */
export interface Row {
  entity: number;
  mesh: number;
  material: number;
  part?: number;
  at: Float32Array;
  tint?: readonly [number, number, number, number];
  light?: readonly [number, number];
}

/** Revision 1 creating `rows`; answers the batch and the handles in row order. */
export function worldOf(rows: readonly Row[]): { world: WorldChangeBatch; handles: number[] } {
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
    boundsRadii: Float32Array.from(rows, (r) => Math.hypot(r.at[0], r.at[1], r.at[2]) * Math.SQRT1_2),
    transforms: Float32Array.from(rows.flatMap((r) => [...r.at])),
    tints: Uint8Array.from(rows.flatMap((r) => [...(r.tint ?? WHITE)])),
    lights: Uint8Array.from(rows.flatMap((r) => [...(r.light ?? [255, 255])])),
  };
  return { world, handles };
}

export const sample = (name: string, x: number, y: number, entityId: number, color: readonly [number, number, number]): ConformanceSample =>
  ({ name, x, y, entityId, color });
/** A sample whose colour comes from the caller's texture bytes. */
export const texelSample = (name: string, x: number, y: number, entityId: number, color: readonly [number, number, number]): ConformanceSample =>
  ({ name, x, y, entityId, color, needsTexels: true });
