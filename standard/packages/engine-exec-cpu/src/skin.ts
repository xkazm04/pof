/**
 * The CPU reference's skinning: what it keeps of a `skin1` mesh, and a row's posed vertices under the boundary's own
 * arithmetic (`skinPositions`, `skinDirections` of `@pof-std/engine-render3d`), so the reference and the contract cannot
 * drift apart. Positions come out rounded to float32, as a GPU holds them; the draw loop then takes them through the
 * same vertex stage as a `pms1` row's, so a row under the identity palette draws byte for byte as its `pms1` twin.
 *
 * A row is drawn posed when it has a pose whose joint count is its mesh's; otherwise (no pose yet, or the mesh was
 * replaced by one of another joint count) in its bind pose, the positions as stored.
 */
import { jointsOf, skinDirections, skinJointCount, skinPositions, weightsOf } from '@pof-std/engine-render3d';
import type { MeshCommand, RowPose } from '@pof-std/engine-render3d';

/** What the reference keeps of a `skin1` mesh beside its positions. */
export interface HeldSkin {
  joints: Uint8Array;
  weights: Uint8Array;
  /** The joint count a pose must carry (`skinJointCount`). */
  jointCount: number;
}

export function holdSkin(c: MeshCommand): HeldSkin | undefined {
  if (c.layout !== 'skin1') return undefined;
  return { joints: jointsOf(c), weights: weightsOf(c), jointCount: skinJointCount(c) };
}

/** The pose a row is drawn in: its own when it fits its mesh, else undefined (the bind pose). */
export function fittingPose(skin: HeldSkin | undefined, pose: RowPose | undefined): RowPose | undefined {
  return skin && pose && pose.jointCount === skin.jointCount ? pose : undefined;
}

/** Writes the row's posed positions (xyz per vertex, float32 values) into `out`. */
export function posedPositions(positions: Float32Array, skin: HeldSkin, pose: RowPose, out: Float32Array): void {
  skinPositions(positions, skin.joints, skin.weights, pose.matrices, out);
}

/**
 * The one posed direction of a mesh whose vertices share one stored direction (a fixture's normal or tangent), when
 * every vertex's skinned direction comes out the same; undefined when they differ, so the reference does not shade the
 * row (it shades constant inputs only).
 */
export function sharedPosedDirection(direction: readonly number[], skin: HeldSkin, pose: RowPose): [number, number, number] | undefined {
  const n = skin.joints.length / 4;
  const stored = new Float64Array(n * 3);
  for (let v = 0; v < n; v++) stored.set(direction, v * 3);
  const out = new Float64Array(n * 3);
  skinDirections(stored, skin.joints, skin.weights, pose.matrices, out);
  for (let i = 3; i < out.length; i++) if (out[i] !== out[i % 3]) return undefined;
  return [out[0], out[1], out[2]];
}
