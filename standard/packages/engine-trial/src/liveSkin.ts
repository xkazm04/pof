import {
  affineCompose, affineMultiply, type Quat, type Vec3,
} from '@pof-std/engine-motion';
import {
  jointsOf, positionsOf, skinJointCount, skinPositions, weightsOf,
  type MaterialCommand, type MeshCommand, type TextureCommand,
} from '@pof-std/engine-render3d';
import { REGIONS, type Manifest } from './liveContract.ts';
import { lipCurvature, type Ground } from './liveGround.ts';

/** Draw with translation on the row and all rotations in the skin. Keeping
 * the translations local until submission preserves precision far from zero. */
export interface Skin {
  origin: Vec3;
  matrices: Float32Array;
}

export function orient(matrices: Float32Array, rotation: Quat) {
  const turn = new Float64Array(12);
  affineCompose(turn, 0, rotation, [0, 0, 0]);
  for (let i = 0; i < matrices.length; i += 12) {
    affineMultiply(matrices, i, turn, 0, matrices, i);
  }
  return matrices;
}

/** The harness asks for world-space rows. Poof stores object-space columns. */
export function worldRows({ origin, matrices }: Skin): number[] {
  const out = new Array<number>(matrices.length);
  for (let i = 0; i < matrices.length; i += 12) {
    for (let k = 0; k < 3; k++) {
      out[i + k * 4] = matrices[i + k];
      out[i + k * 4 + 1] = matrices[i + k + 3];
      out[i + k * 4 + 2] = matrices[i + k + 6];
      out[i + k * 4 + 3] = matrices[i + k + 9] + Math.fround(origin[k]);
    }
  }
  return out;
}

export interface Model {
  mesh: MeshCommand;
  /** LOD0 comes first in the vertex buffer. Later LODs may append vertices. */
  region: Uint8Array;
  materials: MaterialCommand[];
  textures: TextureCommand[];
}

/** Decode the renderer's quantised bind positions and byte influences once.
 * Lower resolution meshes do not alter collision or locomotion. */
export function surface(model: Model) {
  const { mesh, region, materials, textures } = model;
  const n = region.length;
  const joints = jointsOf(mesh).subarray(0, n * 4);
  const weights = weightsOf(mesh).subarray(0, n * 4);
  const bind = positionsOf(mesh).subarray(0, n * 3);
  const count = skinJointCount(mesh);
  if (!n || bind.length !== n * 3 || region.some(r => r >= REGIONS.length)) {
    throw new Error('Invalid LOD0 regions');
  }
  const touched = new Uint8Array(n);
  for (const i of mesh.lods[0].indices) {
    if (i >= n) throw new RangeError('LOD0 has an unlabelled vertex');
    touched[i] = 1;
  }
  if (touched.includes(0)) throw new Error('Unused vertex in LOD0');
  for (let i = 0; i < weights.length; i += 4) {
    if (weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3] !== 255) {
      throw new Error('Skin weights must sum to 255');
    }
  }

  function manifest(): Manifest {
    const [lod0, lod1 = 0, lod2 = 0] = mesh.lods.map(l => l.indices.length / 3);
    return {
      skinCount: count, regions: [...REGIONS], triangles: { lod0, lod1, lod2 },
      materials: materials.length,
      textures: textures.map(t => ({ w: t.width, h: t.height })),
      vertices: { bind: [...bind], joints: [...joints], weights: Array.from(weights, w => w / 255), region: [...region] },
    };
  }

  function deform(matrices: Float32Array, out: Float32Array) {
    if (matrices.length !== count * 12 || out.length !== bind.length) {
      throw new RangeError('Skin or surface has the wrong size');
    }
    skinPositions(bind, joints, weights, matrices, out);
  }
  return { model, count, bind, joints, weights, region, manifest, deform };
}

export type Surface = ReturnType<typeof surface>;

/** Vertical clearance, positive above the terrain. Vertices are oriented
 * but still relative to the actor's row translation. */
export function clearance(ground: Ground, origin: Vec3, points: Float32Array, region: Uint8Array) {
  const headId = REGIONS.indexOf('head');
  let gap = Infinity, head = Infinity, vertex = -1;
  for (let v = 0, i = 0; i < points.length; v++, i += 3) {
    const floor = ground.height(origin[0] + points[i], origin[2] + points[i + 2]);
    const d = origin[1] + points[i + 1] - floor;
    if (d < gap) {
      gap = d;
      vertex = v;
    }
    if (region[v] === headId && d < head) head = d;
  }
  return { gap, vertex, head };
}

/** Start lifting the rolling surface before it crosses a riser. Continue
 * the top outwards with a parabolic falloff, tangent at the lip. The
 * exact ground still bounds every vertex and the feet plan actual steps. */
export function lipClearance(ground: Ground, origin: Vec3, points: Float32Array, gap: number) {
  let nearest = gap;
  for (const p of ground.features) {
    if (p.type !== 'box') continue;
    const minX = p.min[0]-origin[0], maxX = p.max[0]-origin[0];
    const minZ = p.min[1]-origin[2], maxZ = p.max[1]-origin[2];
    const level = p.height-origin[1];
    for (let i=0;i<points.length;i+=3) {
      const h = points[i+1]-level;
      if (h >= nearest) continue;
      const x = points[i], z = points[i+2];
      const dx = Math.max(0,minX-x,x-maxX);
      const dz = Math.max(0,minZ-z,z-maxZ);
      nearest = Math.min(nearest,h+lipCurvature*(dx*dx+dz*dz));
    }
  }
  return nearest;
}
