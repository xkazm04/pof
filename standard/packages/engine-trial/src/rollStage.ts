/** A small daylight set. It uses the same scene boundary as the trial worlds. */
import { LOOKS, lookHash, normalizeOr, UP, type LookId } from '@pof-std/engine-materials';
import {
  flatMaterial, flatTexture, identity, LAYOUT_STRIDE, lookTo, multiply, ortho, perspective, PMS1_LAYOUT_OFFSETS,
  pms1Mesh, ROW_PART, skin1From, skinJointCount, worldOf,
  type FrameRequest, type MeshCommand, type ResourceCommand,
} from '@pof-std/engine-render3d';
import type { Vec3 } from '@pof-std/engine-motion';
import { central, type Sample } from './rollSamples.ts';
import { court, plaster } from './rollGround.ts';
import { diffuse, occlusion, shadeColours } from './rollAmbient.ts';
import { dressColours, paintTextures, type PaintPixels } from './rollPaint.ts';
import { type RollActor } from './rollActor.ts';
import { course, DEG } from './rollScore.ts';

export interface Camera {
  azimuth: number;
  elevation: number;
  centre: Vec3;
  /** Vertical span at the target, in metres. */
  span: number;
  /** Omit for an orthographic camera. */
  distance?: number;
}

export type Angle = 'side' | 'gameplay' | 'front';

export function follow(angle: Angle, t: number): Camera {
  const z = course(t)[2];
  // Stay level during the run, then ease down slightly through the roll.
  // Keep the side profile at a fixed scale for contact and speed review.
  const dip = 0.5+0.5*Math.cos(Math.PI*Math.min(1,Math.abs((t-50)/27)));
  switch (angle) {
    case 'side': return { azimuth: -90, elevation: 4.5, centre: [0, 0.846-0.165*dip, z+0.12], span: 2.12 };
    case 'front': return { azimuth: 0, elevation: 9, centre: [0, 0.81-0.232*dip, z], span: 2.25, distance: 4.25 };
    case 'gameplay': return { azimuth: -64, elevation: 39, centre: [0, 0.77-0.085*dip, z+0.19], span: 2.20, distance: 6 };
  }
}

/** Quantise to Poof's skin1. Supply smooth normals and a perpendicular tangent for each vertex. */
export function actorMesh(actor: RollActor, paint = false): MeshCommand {
  const { mesh, colors } = paint ? dressColours(actor.mesh,actor.colors) : actor;
  const { uvs } = mesh;
  const command = pms1Mesh(1, [...mesh.positions], [{ indices: [...mesh.indices] }], [...uvs], [0,1,0], [...colors]);
  const data = new DataView(command.vertices.buffer, command.vertices.byteOffset, command.vertices.byteLength);
  for (let i = 0; i < mesh.normals.length / 3; i++) {
    const o = i * LAYOUT_STRIDE.pms1;
    const [x,y,z] = mesh.normals.subarray(i * 3, i * 3 + 3);
    const tangent = normalizeOr(Math.abs(y) < 0.96 ? [z,0,-x] : [0,-z,y], [1,0,0]);
    for (let a = 0; a < 3; a++) {
      data.setInt8(o + PMS1_LAYOUT_OFFSETS.normal + a, Math.round(mesh.normals[3 * i + a] * 127));
      data.setInt8(o + PMS1_LAYOUT_OFFSETS.tangent + a, Math.round(tangent[a] * 127));
    }
  }
  return skin1From(command, [...mesh.joints], [...mesh.weights]);
}

/** Compute bind-pose occlusion once when packing an offline viewer. */
export function litColours(actor: RollActor) {
  return shadeColours(actor.mesh,actor.colors,diffuse(actor.mesh,occlusion(actor.mesh)));
}

export function stage(actor: RollActor, sheet?: PaintPixels, baked?: Uint8Array) {
  if (baked && baked.length!==actor.colors.length) throw new RangeError('Colour count does not match the garment');
  const lit = sheet ? { ...actor,colors:baked ?? litColours(actor) } : actor;
  const body = actorMesh(lit,!!sheet);
  const floor = court();
  const commands: ResourceCommand[] = [
    body, floor, ...(sheet ? paintTextures(sheet) : [flatTexture(3, [255, 202, 0, 255], false)]),
    { ...flatMaterial(4, [255,255,255,255]), vertexColor: 'tint', family: 'painted', textures: [sheet ? 6 : 0, 0, 3, 0, 0] },
    flatTexture(8,[255,239,0,255],false), plaster(),
    { ...flatMaterial(5, [255,255,255,255]), family: 'ground',vertexColor:'tint',wrap:'clamp',textures:[7,0,8,0,0] },
  ];
  const { world, handles } = worldOf([
    { entity: 1, mesh: 1, material: 4, at: identity() },
    { entity: 2, mesh: 2, material: 5, at: identity() },
  ]);
  world.create.boundsRadii.set([2.5, 19]);
  return { body, commands, world, handle: handles[0], count: skinJointCount(body) };
}

export function daylight(
  camera: Camera, viewport: { width: number; height: number }, tick: number, handle: number,
  look: LookId, targetZ: number, sample: Sample = central,
): FrameRequest {
  const { centre, azimuth, elevation, span } = camera;
  const a = azimuth * DEG, b = elevation * DEG;
  const h = span / 2, w = h * viewport.width / viewport.height;
  const ray = [-Math.sin(a) * Math.cos(b), -Math.sin(b), -Math.cos(a) * Math.cos(b)];
  const eye = centre.map((v, k) => v - (camera.distance ?? 18) * ray[k]);
  const { sun, dx, dy } = sample;
  const projection = camera.distance
    ? perspective(2*Math.atan(h/camera.distance),w/h,0.1,118)
    : ortho(-w, w, -h, h, 0.1, 118);
  for (let j=0;j<16;j+=4) {
    projection[j] += projection[j+3]*2*dx/viewport.width;
    projection[j+1] += projection[j+3]*2*dy/viewport.height;
  }
  const sunEye = [4 * sun[0], 0.8 + 4 * sun[1], targetZ + 4 * sun[2]];
  const sunView = lookTo(sunEye, sun.map(v => -v), UP);
  const mapSize = 4096, radius = 1.94;
  return {
    frame: tick, tick, alpha: 0, viewport, resetHistory: true,
    view: lookTo(eye, ray, UP), projection,
    lighting: {
      look, lookHash: lookHash(LOOKS[look]), sunDirection: sun,
      sunRadiance: [1.46,1.26,1.06], skyZenith: [0.33,0.44,0.66],
      skyHorizon: [0.45,0.56,0.74], ground: [0.33,0.235,0.196],
      fogDensity: 0.002, fogHeightFalloff: 0.08, exposure: 1.0,
    },
    shadow: {
      viewProjection: multiply(ortho(-radius, radius, -radius, radius, 0.1, 9), sunView),
      mapSize, texelWorld: radius * 2 / mapSize, depthBias: 0.00055, normalBias: 0.0015, fadeStart: 0.88,
      draw: { handles: Uint32Array.of(handle), lods: Uint8Array.of(0), parts: Uint16Array.of(ROW_PART) },
    },
  };
}
