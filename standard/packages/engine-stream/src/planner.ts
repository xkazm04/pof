/**
 * The frame planner: the locked draw list for a camera (D1, D10). It keeps the order it is given (the binder's
 * canonical order: terrain by level then position, then placements by cell, entity and slot) and culls by bounding
 * sphere with the shared `sphereInFrustum`, one test per cull group, so every slot of a placement shares one answer
 * and a placement is listed whole or not at all (R12). An instance marked not cullable (a root piece, whose mesh spans
 * the world) is always listed.
 */
import { lookTo, multiply, perspective, sphereInFrustum, type FrameRequest, type TextureRole } from '@pof-std/engine-render3d';

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  /** Radians: 0 looks toward +z, positive turns toward +x. */
  yaw: number;
  /** Radians: positive looks up. */
  pitch: number;
  /** Vertical field of view in radians. */
  fovY: number;
  near: number;
  far: number;
}

export interface Drawable {
  handle: number;
  lod: number;
  centre: readonly number[];
  radius: number;
  /** Instances of one group are culled together. */
  cullGroup: string;
  cullable: boolean;
}

/** View, projection and their product for a pose; the projection is `perspective(fovY, width / height, near, far)`. */
export function cameraMatrices(c: CameraPose, viewport: { width: number; height: number }): { view: Float32Array; projection: Float32Array; viewProjection: Float32Array } {
  const cp = Math.cos(c.pitch);
  const forward = [Math.sin(c.yaw) * cp, Math.sin(c.pitch), Math.cos(c.yaw) * cp];
  // Straight up or down, world up is parallel to the view: take the yaw direction as up instead.
  const up = Math.abs(cp) < 1e-6 ? [Math.sin(c.yaw) * -Math.sign(c.pitch), 0, Math.cos(c.yaw) * -Math.sign(c.pitch)] : [0, 1, 0];
  const view = lookTo([c.x, c.y, c.z], forward, up);
  const projection = perspective(c.fovY, viewport.width / viewport.height, c.near, c.far);
  return { view, projection, viewProjection: multiply(projection, view) };
}

export interface PlanOptions {
  frame: number;
  tick: number;
  /** Default true. */
  cull?: boolean;
  debugRole?: TextureRole;
}

/** The locked frame: `instances` in their order, culled unless `cull` is false. */
export function planFrame(instances: readonly Drawable[], c: CameraPose, viewport: { width: number; height: number }, o: PlanOptions): FrameRequest {
  const { view, projection, viewProjection } = cameraMatrices(c, viewport);
  const cull = o.cull !== false;
  const verdict = new Map<string, boolean>();
  const handles: number[] = [];
  const lods: number[] = [];
  for (const d of instances) {
    if (cull && d.cullable) {
      let inside = verdict.get(d.cullGroup);
      if (inside === undefined) {
        inside = sphereInFrustum(viewProjection, d.centre[0], d.centre[1], d.centre[2], d.radius);
        verdict.set(d.cullGroup, inside);
      }
      if (!inside) continue;
    }
    handles.push(d.handle);
    lods.push(Math.min(255, d.lod));
  }
  const f: FrameRequest = {
    frame: o.frame, tick: o.tick, alpha: 0, view, projection, viewport: { width: viewport.width, height: viewport.height }, resetHistory: false,
    draw: { handles: Uint32Array.from(handles), lods: Uint8Array.from(lods) },
  };
  if (o.debugRole !== undefined) f.debugOutput = { kind: 'role', role: o.debugRole };
  return f;
}
