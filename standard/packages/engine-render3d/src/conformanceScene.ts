/**
 * The small scenes of the executor conformance sequence (run by the trial harness on every executor and API). Pure
 * data: no executor, no graphics API. Every batch is built fresh, so a caller may hand it to an executor as is.
 *
 * The world at revision 1 holds three instances of a 2x2 quad at depth 0.4 under `ortho(-2, 2, -2, 2, 1, 11)`:
 *  - A, entity 7, material 1 (`MID_TONE`), centred at x = -1: the left half of the viewport;
 *  - B, entity `WIDE_ID`, material 2, centred at x = +1: the right half;
 *  - M, entity 9, mesh 99, which is never created: skipped and counted.
 * The quads meet at x = 0, a pixel boundary, so no sample pixel sits on a shared edge.
 */
import { emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import type { FrameRequest } from './frame.ts';
import { createHandlePool } from './handles.ts';
import { identity, ortho, translateScale } from './mat4.ts';
import { flatMaterial, pms1Mesh } from './resources.ts';
import type { ResourceBatch } from './resources.ts';

export const CONFORMANCE_SIZE = 64;
/** A colour no gamma, tone mapping or sRGB step leaves unchanged; captured with tolerance 0. */
export const MID_TONE: readonly [number, number, number, number] = [128, 64, 200, 255];
/** An entity id past 2^24, so a float path cannot carry it exactly. */
export const WIDE_ID = 0x01020304;

/** Counter-clockwise seen from the camera on +Z, so the quads are front-facing. */
const QUAD_POSITIONS = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
const QUAD_INDICES = [0, 1, 2, 0, 2, 3];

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
}

function quad(id: number, indices: readonly number[] = QUAD_INDICES): ResourceBatch['commands'][number] {
  return pms1Mesh(id, QUAD_POSITIONS, [{ indices }]);
}

export function buildConformanceScene(): ConformanceScene {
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

  const frame: FrameRequest = {
    frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11),
    viewport: { width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE }, resetHistory: true,
  };
  const listed = (handles: number[]): FrameRequest => ({
    ...frame, draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) },
  });

  return {
    resources: {
      seq: 1,
      commands: [quad(1), flatMaterial(1, [...MID_TONE]), flatMaterial(2, [10, 200, 30, 255])],
    },
    seqGap: { seq: 2, commands: [flatMaterial(5, [1, 2, 3, 255])] },
    unknownRelease: { seq: 2, commands: [{ op: 'release', kind: 'mesh', id: 77 }] },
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
      all: { instances: 2, skippedInstances: 1, drawCalls: 2, ignoredHandles: 0 },
      subset: { instances: 1, skippedInstances: 0, drawCalls: 1, ignoredHandles: 0 },
      stale: { instances: 1, skippedInstances: 0, drawCalls: 1, ignoredHandles: 1 },
    },
  };
}
