import { createHandlePool } from './handles.ts';
import { defaultLights, defaultTints, emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import { flatMaterial, pms1Mesh } from './sceneBuilders.ts';
import type { ResourceBatch } from './resources.ts';
import type { FrameRequest } from './frame.ts';
import type { Capture } from './executor.ts';
import { identity, ortho, translateScale } from './mat4.ts';

export interface ProbeSample {
  name: string;
  x: number;
  y: number;
  color: [number, number, number];
  entityId: number;
  depth: number;
}

export interface ProbeScene {
  resources: ResourceBatch;
  world: WorldChangeBatch;
  frame: FrameRequest;
  samples: ProbeSample[];
  expectedInstances: 104;
  expectedTriangles: 208;
}

export interface ProbeFailure {
  sample: string;
  field: 'color' | 'entityId' | 'depth' | 'size';
  expected: string;
  actual: string;
}

export const PROBE_COLOR_TOLERANCE = 2; // per channel
export const PROBE_DEPTH_TOLERANCE = 0.002;

const SIZE = 256;

/** x, y, z, scale per instance: A, B, D, C (D before C on purpose), then the 10x10 grid. */
function instances(): { entity: number; material: number; t: [number, number, number, number] }[] {
  const list: { entity: number; material: number; t: [number, number, number, number] }[] = [
    { entity: 101, material: 1, t: [-4, 4, -4, 4] },
    { entity: 102, material: 2, t: [4, 4, -8, 4] },
    { entity: 104, material: 4, t: [0, -3, -6, 2] },
    { entity: 103, material: 3, t: [0, -3, -12, 6] },
  ];
  for (let j = 0; j < 10; j++) {
    for (let i = 0; i < 10; i++) {
      list.push({ entity: 1000 + 10 * j + i, material: 2, t: [4.2 + 0.4 * i, -4.2 - 0.4 * j, -2, 0.2] });
    }
  }
  return list;
}

export function buildProbeScene(): ProbeScene {
  const resources: ResourceBatch = {
    seq: 1,
    commands: [
      // A unit quad on pms1, one LOD of one part, counter-clockwise seen from +Z (the camera), so it is front-facing.
      pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]),
      flatMaterial(1, [255, 0, 0, 255]),
      flatMaterial(2, [0, 255, 0, 255]),
      flatMaterial(3, [0, 0, 255, 255]),
      flatMaterial(4, [255, 255, 255, 255]),
    ],
  };

  const list = instances();
  const n = list.length;
  const pool = createHandlePool(256);
  const world = emptyBatch(1);
  world.create = {
    handles: new Uint32Array(n),
    entityIds: new Uint32Array(n),
    meshes: new Uint32Array(n),
    materials: new Uint32Array(n),
    parts: new Uint32Array(n),
    boundsRadii: new Float32Array(n),
    transforms: new Float32Array(n * 16),
    tints: defaultTints(n),
    lights: defaultLights(n),
  };
  list.forEach((inst, k) => {
    world.create.handles[k] = pool.alloc();
    world.create.entityIds[k] = inst.entity;
    world.create.meshes[k] = 1;
    world.create.materials[k] = inst.material;
    world.create.boundsRadii[k] = inst.t[3] * Math.SQRT1_2;
    world.create.transforms.set(translateScale(...inst.t), k * 16);
  });

  const frame: FrameRequest = {
    frame: 1,
    tick: 1,
    alpha: 0,
    view: identity(),
    projection: ortho(-8, 8, -8, 8, 0, 16),
    viewport: { width: SIZE, height: SIZE },
    resetHistory: true,
    draw: { handles: world.create.handles.slice(), lods: new Uint8Array(n) },
  };

  const samples: ProbeSample[] = [
    { name: 'A', x: 64, y: 64, color: [255, 0, 0], entityId: 101, depth: 0.25 },
    { name: 'B', x: 192, y: 64, color: [0, 255, 0], entityId: 102, depth: 0.5 },
    { name: 'C', x: 96, y: 144, color: [0, 0, 255], entityId: 103, depth: 0.75 },
    { name: 'D-over-C', x: 128, y: 176, color: [255, 255, 255], entityId: 104, depth: 0.375 },
    { name: 'background', x: 16, y: 16, color: [0, 0, 0], entityId: 0, depth: 1 },
    { name: 'grid-first', x: 195, y: 195, color: [0, 255, 0], entityId: 1000, depth: 0.125 },
    { name: 'grid-last', x: 252, y: 252, color: [0, 255, 0], entityId: 1099, depth: 0.125 },
  ];

  return { resources, world, frame, samples, expectedInstances: 104, expectedTriangles: 208 };
}

/** Compares a capture with the expected samples. A wrong size is reported alone; nothing else can be read. */
export function checkCapture(c: Capture, samples: readonly ProbeSample[]): ProbeFailure[] {
  if (
    c.width !== SIZE || c.height !== SIZE || c.color.length !== SIZE * SIZE * 4 ||
    c.entityIds.length !== SIZE * SIZE || c.depth.length !== SIZE * SIZE
  ) {
    return [{ sample: 'capture', field: 'size', expected: `${SIZE}x${SIZE}`, actual: `${c.width}x${c.height}` }];
  }
  const out: ProbeFailure[] = [];
  for (const s of samples) {
    const p = s.y * c.width + s.x;
    const actual = [c.color[p * 4], c.color[p * 4 + 1], c.color[p * 4 + 2]];
    if (actual.some((v, i) => Math.abs(v - s.color[i]) > PROBE_COLOR_TOLERANCE)) {
      out.push({ sample: s.name, field: 'color', expected: s.color.join(','), actual: actual.join(',') });
    }
    if (c.entityIds[p] !== s.entityId) {
      out.push({ sample: s.name, field: 'entityId', expected: String(s.entityId), actual: String(c.entityIds[p]) });
    }
    if (!(Math.abs(c.depth[p] - s.depth) <= PROBE_DEPTH_TOLERANCE)) {
      out.push({ sample: s.name, field: 'depth', expected: String(s.depth), actual: String(c.depth[p]) });
    }
  }
  return out;
}

/** Revision 2: destroys entity 101 (the first handle). Sample A then reads as background. */
export function probeDestroyStep(scene: ProbeScene): { world: WorldChangeBatch; samples: ProbeSample[] } {
  const world = emptyBatch(scene.world.revision + 1);
  world.destroy = { handles: scene.world.create.handles.slice(0, 1) };
  const samples = scene.samples.map((s) =>
    s.name === 'A' ? { ...s, color: [0, 0, 0] as [number, number, number], entityId: 0, depth: 1 } : s,
  );
  return { world, samples };
}
