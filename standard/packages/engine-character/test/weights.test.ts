import { DEFORMING_JOINTS, JOINT_INDEX, restPose, rigFor, type JointName, type RigInstance, type Vec3 } from '@pof-std/engine-motion';
import { describe, expect, it } from 'vitest';
import { APPRENTICE, BODY_TOPOLOGY, LABELS, LABEL_JOINTS, MILLER, buildBody, scaled, type BodyMeasurements, type Label, type SkinnedMesh } from '../src/index.ts';
import { coneVolume, invertedTriangles, jointAt, loopArea, poseWith, skinned, trianglesLabelled, trianglesMovedBy } from './deformation.ts';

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
  it('elbow 0 to 145 degrees: no inverted triangle anywhere in the arm (ruling R15); crease volume reported', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const arm = trianglesLabelled(mesh, [label('shoulder.l'), label('upperarm.l'), label('elbow.l'), label('forearm.l'), label('placeholder-hand.l')]);
      for (let a = 0; a <= 145; a += 5) {
        expect(invertedTriangles(mesh, rig, poseWith(rig, { 'forearm.l': [a, 0, 0] }), arm), `${n} elbow ${a}`).toEqual([]);
      }
      // Reported, not gated (R15b): the crease's cone volume about the elbow, over the arm's skin within 1.5 crease
      // radii of the joint on the flexion side (the front of the elbow's rest frame). r is the front of ring e2 from
      // the forearm's axis. Linear blend skinning pulls crease vertices toward the axis, so this loss is large.
      const elbow = restAt(rig, 'forearm.l');
      const o = JOINT_INDEX['forearm.l'] * 12;
      const axis: Vec3 = [rig.restWorld[o + 3], rig.restWorld[o + 4], rig.restWorld[o + 5]];
      const front: Vec3 = [rig.restWorld[o + 6], rig.restWorld[o + 7], rig.restWorld[o + 8]];
      const P = mesh.positions;
      const e = BODY_TOPOLOGY.rings.get('arm.l:e2')![3];
      const rel: Vec3 = [P[e * 3] - elbow[0], P[e * 3 + 1] - elbow[1], P[e * 3 + 2] - elbow[2]];
      const along = rel[0] * axis[0] + rel[1] * axis[1] + rel[2] * axis[2];
      const r = Math.hypot(rel[0] - along * axis[0], rel[1] - along * axis[1], rel[2] - along * axis[2]);
      const band = arm.filter((t) => {
        const c = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + P[mesh.indices[t * 3 + q] * 3 + k], 0) / 3 - elbow[k]);
        return Math.hypot(c[0], c[1], c[2]) < 1.5 * r && c[0] * front[0] + c[1] * front[1] + c[2] * front[2] > 0;
      });
      expect(band.length).toBeGreaterThan(20);
      const before = coneVolume(P, mesh.indices, band, elbow);
      const losses = [90, 140, 145].map((a) => {
        const pose = poseWith(rig, { 'forearm.l': [a, 0, 0] });
        return `${a}: ${(100 * (1 - coneVolume(skinned(mesh, rig, pose), mesh.indices, band, jointAt(rig, pose, 'forearm.l')) / before)).toFixed(1)} %`;
      });
      console.log(`[R15 report] ${n}: elbow crease volume loss within 1.5 r (r = ${(100 * r).toFixed(1)} cm), ${losses.join(', ')}`);
    }
  });

  it('knee 0 to 140 degrees: no inverted triangle in the leg', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const leg = trianglesLabelled(mesh, [label('thigh.l'), label('knee.l'), label('shin.l')]);
      expect(leg.length).toBeGreaterThan(500);
      for (let a = 0; a <= 140; a += 10) expect(invertedTriangles(mesh, rig, poseWith(rig, { 'shin.l': [a, 0, 0] }), leg), `${n} knee ${a}`).toEqual([]);
    }
  });

  it('hip flexion 0 to 120 degrees, one thigh alone and both thighs together, abducted 0, 6 and 15: no inverted triangle', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const one = trianglesMovedBy(mesh, ['thigh.l']);
      const two = trianglesMovedBy(mesh, ['thigh.l', 'thigh.r']);
      for (const ab of [0, 6, 15]) {
        for (let a = 0; a <= 120; a += 2) {
          expect(invertedTriangles(mesh, rig, poseWith(rig, { 'thigh.l': [a, ab, 0] }), one), `${n} one thigh ${a}/${ab}`).toEqual([]);
          expect(invertedTriangles(mesh, rig, poseWith(rig, { 'thigh.l': [a, ab, 0], 'thigh.r': [a, ab, 0] }), two), `${n} both thighs ${a}/${ab}`).toEqual([]);
        }
      }
    }
  });

  it('forearm twist 90 degrees: the wrist keeps 80 %, every forearm ring at least the one-twist-joint bound of 50 % (R16)', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const sk = skinned(mesh, rig, poseWith(rig, { 'forearm.twist.l': [0, 0, 90] }));
      const kept = (ring: string): number => loopArea(sk, BODY_TOPOLOGY.rings.get(ring)!) / loopArea(mesh.positions, BODY_TOPOLOGY.rings.get(ring)!);
      expect(kept('arm.l:w'), n).toBeGreaterThanOrEqual(0.8);
      // A ring blended w of the way to a joint turned by theta about the bone keeps 1 - 2 w (1 - w) (1 - cos theta) of
      // its area; with one twist joint, w passes 0.5 somewhere between elbow and wrist, where 90 degrees keeps exactly
      // 50 %. The twist is spread linearly from e3 to w, so no ring falls below that bound.
      const rings = ['e3', 'f1', 'f2', 'f3', 'w'].map((r) => kept(`arm.l:${r}`));
      console.log(`[R16 report] ${n}: forearm twist 90, area kept e3..w ${rings.map((x) => (100 * x).toFixed(1)).join(' / ')} %`);
      expect(Math.min(...rings), n).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('arm raised forward, every degree from 0 to 90: no inverted triangle below 55, at most 3 from 55 (the front armpit crease; reported)', () => {
    // Measured onsets: the apprentice folds 1 triangle from 55 degrees, 2 from 85; the miller and the 10 % taller
    // miller 1 from 73, 2 from 82, 3 from 87. A clean forward raise needs a shoulder helper joint (Task 6b).
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const arm = trianglesMovedBy(mesh, ['upperarm.l']);
      const onsets: string[] = [];
      let last = 0;
      for (let a = 0; a <= 90; a++) {
        const folded = invertedTriangles(mesh, rig, poseWith(rig, { 'upperarm.l': [a, 0, 0] }), arm).length;
        if (folded !== last) onsets.push(`${folded} from ${a}`);
        last = folded;
        expect(folded, `${n} forward ${a}`).toBeLessThanOrEqual(a < 55 ? 0 : 3);
      }
      console.log(`[forward raise] ${n}: inverted triangles ${onsets.join(', ') || 'none'}`);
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
