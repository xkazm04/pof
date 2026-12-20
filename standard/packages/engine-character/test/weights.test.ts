import { DEFORMING_JOINTS, JOINT_INDEX, restPose, rigFor, type JointName, type RigInstance, type Vec3 } from '@pof-std/engine-motion';
import { describe, expect, it } from 'vitest';
import { APPRENTICE, BODY_TOPOLOGY, LABELS, LABEL_JOINTS, MILLER, buildBody, scaled, type BodyMeasurements, type Label, type SkinnedMesh } from '../src/index.ts';
import { coneVolume, invertedTriangles, jointAt, loopArea, poseWith, skinned, trianglesLabelled } from './deformation.ts';

const BODIES: [string, BodyMeasurements][] = [['miller', MILLER], ['apprentice', APPRENTICE], ['miller x1.1', scaled(MILLER, 1.1)]];
const built = new Map<string, { mesh: SkinnedMesh; rig: RigInstance }>();
function body(name: string): { mesh: SkinnedMesh; rig: RigInstance } {
  let b = built.get(name);
  if (!b) {
    const m = BODIES.find(([n]) => n === name)![1];
    const rig = rigFor(m);
    b = { mesh: buildBody(m, rig), rig };
    built.set(name, b);
  }
  return b;
}
const label = (name: string): number => LABELS.indexOf(name as (typeof LABELS)[number]);
const restAt = (r: RigInstance, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
};

describe('the weights', () => {
  it('give every vertex one to four influences that total 255, all inside the palette', () => {
    for (const [n] of BODIES) {
      const { mesh } = body(n);
      const V = mesh.positions.length / 3;
      for (let v = 0; v < V; v++) {
        let sum = 0;
        let used = 0;
        for (let k = 0; k < 4; k++) {
          const w = mesh.weights[v * 4 + k];
          sum += w;
          if (w > 0) used++;
          expect(mesh.joints[v * 4 + k]).toBeLessThan(DEFORMING_JOINTS.length);
        }
        if (sum !== 255 || used < 1) throw new Error(`${n} vertex ${v}: ${used} influences totalling ${sum}`);
      }
    }
  });

  it("never let a joint outside a vertex's region move it: no hand on a thigh, no thigh on an arm", () => {
    const { mesh } = body('miller');
    const V = mesh.positions.length / 3;
    const bad: string[] = [];
    for (let v = 0; v < V; v++) {
      const allowed = LABEL_JOINTS[LABELS[mesh.labels[v]]];
      for (let k = 0; k < 4; k++) {
        if (mesh.weights[v * 4 + k] === 0) continue;
        const j = DEFORMING_JOINTS[mesh.joints[v * 4 + k]];
        if (!allowed.includes(j)) bad.push(`${v} ${LABELS[mesh.labels[v]]} <- ${j}`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    // The examples spelled out: a leg vertex never moves with an arm or a hand, an arm vertex never with a leg.
    const legLabels = ['thigh.l', 'knee.l', 'shin.l', 'thigh.r', 'knee.r', 'shin.r'];
    const armLabels = ['shoulder.l', 'upperarm.l', 'elbow.l', 'forearm.l', 'shoulder.r', 'upperarm.r', 'elbow.r', 'forearm.r'];
    for (const l of legLabels) for (const j of LABEL_JOINTS[l as Label]) expect(j, l).not.toMatch(/arm|hand|thumb|index|middle|ring|pinky|clavicle/);
    for (const l of armLabels) for (const j of LABEL_JOINTS[l as Label]) expect(j, l).not.toMatch(/thigh|shin|foot|toe/);
  });

  it('leave the body where it is in the rest pose', () => {
    const { mesh, rig } = body('miller');
    const out = skinned(mesh, rig, restPose(rig));
    let worst = 0;
    for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i] - mesh.positions[i]));
    expect(worst).toBeLessThan(1e-5);
  });
});

describe('deformation at the extremes (CPU linear blend skinning)', () => {
  it('elbow 140 degrees: the inner crease keeps at least 65 % of its volume', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const pose = poseWith(rig, { 'forearm.l': [140, 0, 0] });
      const elbow = restAt(rig, 'forearm.l');
      // The region: the left arm's skin within half a forearm of the elbow; its inner half faces the bend (+Z of the
      // elbow's rest frame bisector, the front of the arm).
      const reach = Math.hypot(...(restAt(rig, 'forearm.twist.l').map((x, i) => x - elbow[i]) as Vec3));
      const o = JOINT_INDEX['forearm.l'] * 12;
      const front: Vec3 = [rig.restWorld[o + 6], rig.restWorld[o + 7], rig.restWorld[o + 8]];
      const arm = trianglesLabelled(mesh, [label('upperarm.l'), label('elbow.l'), label('forearm.l')]);
      const P = mesh.positions;
      const inner = arm.filter((t) => {
        const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, a) => s + P[mesh.indices[t * 3 + a] * 3 + k], 0) / 3 - elbow[k]);
        return Math.hypot(c[0], c[1], c[2]) < reach && c[0] * front[0] + c[1] * front[1] + c[2] * front[2] > 0;
      });
      expect(inner.length).toBeGreaterThan(50);
      const before = coneVolume(P, mesh.indices, inner, elbow);
      const after = coneVolume(skinned(mesh, rig, pose), mesh.indices, inner, jointAt(rig, pose, 'forearm.l'));
      expect(1 - after / before, n).toBeLessThanOrEqual(0.35);
    }
  });

  it('knee 130 degrees: no inverted triangle in the leg', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const pose = poseWith(rig, { 'shin.l': [130, 0, 0] });
      const leg = trianglesLabelled(mesh, [label('thigh.l'), label('knee.l'), label('shin.l')]);
      expect(leg.length).toBeGreaterThan(500);
      expect(invertedTriangles(mesh, rig, pose, leg), n).toEqual([]);
    }
  });

  it('forearm twist 90 degrees: the wrist keeps at least 80 % of its cross-section, the twist living in forearm.twist', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const wrist = BODY_TOPOLOGY.rings.get(BODY_TOPOLOGY.openings.find((o) => o.name === 'wrist.l')!.ring)!;
      const pose = poseWith(rig, { 'forearm.twist.l': [0, 0, 90] });
      const ratio = loopArea(skinned(mesh, rig, pose), wrist) / loopArea(mesh.positions, wrist);
      expect(ratio, n).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('shoulder raised 150 degrees: no inverted triangle in the armpit patch, with and without the clavicle', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const patch = trianglesLabelled(mesh, [label('shoulder.l')]);
      expect(patch.length).toBeGreaterThan(100);
      // The rig's rhythm (150 of the shoulder's 180 at the upper arm, 30 at the clavicle) shared out over 150 degrees,
      // and the harder case of the upper arm alone at its limit.
      for (const angles of [{ 'upperarm.l': [0, 125, 0], 'clavicle.l': [0, 25, 0] }, { 'upperarm.l': [0, 150, 0] }] as const) {
        const pose = poseWith(rig, angles);
        expect(invertedTriangles(mesh, rig, pose, patch), `${n} ${JSON.stringify(angles)}`).toEqual([]);
      }
    }
  });
});
