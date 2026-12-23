/**
 * Skinning as both of Poof's backends draw it, with no WebGL or WebGPU type (Skinning in the executor contract of
 * `@pof-std/engine-render3d`). The pose rules are the shared pose table's (`createPoseTable`); this file resolves a
 * handle to what the table asks, and packs each frame's palettes for the GPU.
 *
 * The palettes of a frame. Every row the frame draws with a `skin1` mesh, in the colour pass or the shadow pass, gets
 * one run of palette entries, 12 floats a joint in the PPP1 packing as it is (the rotation's three columns, then the
 * translation), so a row drawn in both passes is skinned by the same numbers. The run is the row's latest pose when its
 * joint count is its mesh's, otherwise the identity palette (its bind pose: no pose yet, or the mesh was replaced by one
 * of another joint count). Runs follow one another in the order the plan first meets their rows, and `bases` gives every
 * instance of a skinned group the joint its row's run starts at, indexed as the shared instance buffer is: the colour
 * plan's instances first, then the shadow plan's from `plan.instances`. An instance of an unskinned group keeps whatever
 * its entry held; no shader reads it.
 *
 * The staging grows in powers of two and never below `PALETTE_ROW_JOINTS` joints, so its palette array always holds a
 * whole number of rows of the WebGL2 palette texture (`gl/skin.ts`) and is uploaded as it is.
 */
import { IDENTITY_PALETTE, PALETTE_FLOATS } from '@pof-std/engine-render3d';
import type { DrawPlan, PoseBatch, PoseResult, PoseTable, PoseTarget, RenderWorldView, RowPose } from '@pof-std/engine-render3d';
import { instanceCapacityFor } from './drawGroups.ts';

/** Joints in one row of the WebGL2 palette texture (three texels a joint); the palette staging grows by whole rows. */
export const PALETTE_ROW_JOINTS = 512;

/** What the packing needs of a held mesh: the joint count a pose for it carries, 0 for a mesh that is not `skin1`. */
export interface JointCounted { jointCount: number }

/** The CPU side of a frame's palettes: 12 floats a joint, and one palette base (a joint index) per instance. */
export interface PaletteStaging {
  palettes: Float32Array;
  bases: Uint32Array;
}

export const createPaletteStaging = (): PaletteStaging => ({ palettes: new Float32Array(0), bases: new Uint32Array(0) });

/** Joints the palette staging holds for `n`: at least `PALETTE_ROW_JOINTS`, a power of two (so whole texture rows). */
export const paletteCapacityFor = (n: number): number => Math.max(PALETTE_ROW_JOINTS, 1 << Math.ceil(Math.log2(Math.max(n, 1))));

/** The row of each handle that has a run this frame, and the joint the run starts at. Reused frame to frame. */
const runs = new Map<number, number>();

/**
 * Packs the frame's palettes and every skinned instance's base into `staging` (grown when it is too small); answers
 * the joints written, 0 when the frame draws no skinned row (then nothing is written and the staging is not grown).
 * `poseOf(handle)` is the row's latest pose, if any.
 */
export function packPalettes<M extends JointCounted, T>(view: RenderWorldView, plan: DrawPlan<M, T>, poseOf: (handle: number) => RowPose | undefined, staging: PaletteStaging): number {
  const shadow = plan.shadow;
  // First pass: give each skinned row its run, in the order the plan meets them, and count the joints.
  runs.clear();
  let joints = 0;
  const assign = (mesh: M, rows: readonly number[]): void => {
    if (mesh.jointCount === 0) return;
    for (let i = 0; i < rows.length; i++) {
      if (runs.has(rows[i])) continue;
      runs.set(rows[i], joints);
      joints += mesh.jointCount;
    }
  };
  for (const g of plan.groups) assign(g.mesh, g.rows);
  if (shadow) for (const g of shadow.groups) assign(g.mesh, g.rows);
  if (joints === 0) return 0;

  const instances = plan.instances + (shadow?.instances ?? 0);
  if (staging.palettes.length < joints * PALETTE_FLOATS) staging.palettes = new Float32Array(paletteCapacityFor(joints) * PALETTE_FLOATS);
  if (staging.bases.length < instances) staging.bases = new Uint32Array(instanceCapacityFor(instances));
  const palettes = staging.palettes;
  const bases = staging.bases;

  // Second pass: each run's numbers, once per row, and each skinned instance's base.
  const written = new Set<number>();
  const write = (mesh: M, rows: readonly number[], first: number): void => {
    if (mesh.jointCount === 0) return;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const base = runs.get(r)!;
      bases[first + i] = base;
      if (written.has(r)) continue;
      written.add(r);
      const pose = poseOf(view.handles[r]);
      const at = base * PALETTE_FLOATS;
      if (pose && pose.jointCount === mesh.jointCount) palettes.set(pose.matrices, at);
      else for (let j = 0; j < mesh.jointCount; j++) palettes.set(IDENTITY_PALETTE, at + j * PALETTE_FLOATS);
    }
  };
  for (const g of plan.groups) write(g.mesh, g.rows, g.first);
  if (shadow) for (const g of shadow.groups) write(g.mesh, g.rows, plan.instances + g.first);
  return joints;
}

/**
 * Applies a pose batch under the shared rules: each handle resolves to its live row, then to the joint count of the
 * row's mesh when that mesh is held and `skin1` (`jointCountOf(meshId)`, undefined otherwise).
 */
export function applyPosesTo(poses: PoseTable, b: PoseBatch, view: RenderWorldView, jointCountOf: (mesh: number) => number | undefined): PoseResult {
  // The rows of the handles the batch names, and no others: a batch poses a few characters of a world of thousands of
  // rows, every frame. Found when the table asks for the first one, which it does only for a well-formed batch.
  let rowOf: Map<number, number> | undefined;
  const find = (): Map<number, number> => {
    const named = new Set<number>(b.handles);
    const rows = new Map<number, number>();
    for (let r = 0; r < view.count && rows.size < named.size; r++) if (named.has(view.handles[r])) rows.set(view.handles[r], r);
    return rows;
  };
  return poses.apply(b, (h): PoseTarget => {
    const r = (rowOf ??= find()).get(h);
    if (r === undefined) return 'not-live';
    return jointCountOf(view.meshes[r]) ?? 'not-skinned';
  });
}
