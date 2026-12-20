import { APPRENTICE, MILLER, buildBody, foldedTriangles, scaled } from '@pof-std/engine-character';
import { HUMANOID_RIG, JOINT_INDEX, affineTransformPoint, palette, rigFor, worldTransforms, type JointName } from '@pof-std/engine-motion';
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import { describe, expect, it } from 'vitest';
import { BACKGROUND, namedPoses, posed, relaxedAbduction, turnaroundImage } from '../src/characterTurnaround.ts';

const bodies = [MILLER, APPRENTICE, scaled(MILLER, 1.1)].map((m) => {
  const rig = rigFor(m);
  return { m, rig, mesh: buildBody(m, rig) };
});

describe('the turnaround poses', () => {
  it('name the rest, relaxed, low reach and carry poses, every angle inside its joint limits', () => {
    for (const { rig, mesh } of bodies) {
      const poses = namedPoses(mesh, rig);
      expect(Object.keys(poses)).toEqual(['rest', 'neutral-relaxed', 'reach-low', 'carry']);
      for (const [name, angles] of Object.entries(poses)) {
        for (const [joint, a] of Object.entries(angles)) {
          const l = HUMANOID_RIG.joints[JOINT_INDEX[joint as JointName]].limits;
          [l.flex, l.abduct, l.twist].forEach(([lo, hi], k) => {
            expect(a![k], `${name} ${joint}`).toBeGreaterThanOrEqual(lo);
            expect(a![k], `${name} ${joint}`).toBeLessThanOrEqual(hi);
          });
        }
      }
    }
  });

  it('hang the arms just clear of the trunk, wider for the heavy miller than for the lean apprentice', () => {
    const [miller, apprentice] = bodies.slice(0, 2).map(({ rig, mesh }) => relaxedAbduction(mesh, rig));
    expect(miller).toBeGreaterThan(apprentice);
    expect(miller).toBeGreaterThanOrEqual(5);
    expect(miller).toBeLessThanOrEqual(20);
    expect(apprentice).toBeLessThanOrEqual(15);
  });

  it('carry: the right hand over the right shoulder, the elbow above it', () => {
    for (const { rig, mesh } of bodies) {
      const w = worldTransforms(posed(rig, namedPoses(mesh, rig).carry), rig);
      const at = (j: JointName): number[] => [w[JOINT_INDEX[j] * 12 + 9], w[JOINT_INDEX[j] * 12 + 10], w[JOINT_INDEX[j] * 12 + 11]];
      const grip = affineTransformPoint(w, JOINT_INDEX['hand.r'] * 12, rig.sockets['grip.r'].offset);
      const acromion = affineTransformPoint(w, JOINT_INDEX['clavicle.r'] * 12, rig.landmarks['acromion.r'].offset);
      // Above the acromion, close enough to hold a sack's neck resting on the shoulder.
      expect(Math.hypot(grip[0] - acromion[0], grip[1] - acromion[1], grip[2] - acromion[2])).toBeLessThan(0.2);
      expect(grip[1]).toBeGreaterThan(acromion[1]);
      expect(at('forearm.r')[1]).toBeGreaterThan(at('upperarm.r')[1]);
    }
  });
});

describe('the posed fixtures', () => {
  it('reach-low and carry fold no triangle anywhere in the mesh (miller, apprentice, 10 % taller miller)', () => {
    for (const { m, rig, mesh } of bodies) {
      const poses = namedPoses(mesh, rig);
      for (const name of ['neutral-relaxed', 'reach-low', 'carry']) {
        const folded = foldedTriangles(mesh, palette(posed(rig, poses[name]), rig), { positions: skinPositions, directions: skinDirections });
        expect(folded, `${m.height} ${name}`).toEqual([]);
      }
    }
  });
});

describe('the turnaround image', () => {
  it('draws four views side by side, 2,880 x 960, with the figure on the background', () => {
    const { rig, mesh } = bodies[0];
    const img = turnaroundImage(mesh, rig, posed(rig, {}));
    expect([img.width, img.height]).toEqual([2880, 960]);
    // Each quarter has pixels that are not the background (the figure).
    for (let q = 0; q < 4; q++) {
      let drawn = 0;
      for (let y = 0; y < img.height; y += 4) {
        for (let x = q * 720; x < (q + 1) * 720; x += 4) {
          const o = (y * img.width + x) * 4;
          if (img.rgba[o] !== BACKGROUND[0] || img.rgba[o + 1] !== BACKGROUND[1] || img.rgba[o + 2] !== BACKGROUND[2]) drawn++;
        }
      }
      expect(drawn, `view ${q}`).toBeGreaterThan(500);
    }
  });
});
