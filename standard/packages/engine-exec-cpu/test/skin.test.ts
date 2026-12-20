/**
 * The CPU reference skins: `skin1` meshes in colour, entity ids and depth (its one pass), every skin conformance step it
 * can judge, the pose rules with the previous pose kept after a refusal, and the bind pose for a row without a fitting
 * pose. It has no shadow map, so the posed caster is pinned by the conformance step every executor with a map runs.
 */
import { describe, expect, it } from 'vitest';
import {
  CONFORMANCE_COLOR_TOLERANCE, CONFORMANCE_DEPTH_TOLERANCE, CONFORMANCE_SIZE, IDENTITY_PALETTE, NOT_INITIALISED, NO_SHADOW_MAP, buildSkinScene, emptyBatch,
  effectiveBoundsRadius, multiply, ortho, identity, poseOf, sphereInFrustum,
} from '@pof-std/engine-render3d';
import type { Capture, ConformanceView, DrawnStep, Executor, PoseBatch } from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';

const INIT = { api: 'cpu', width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE } as const;
const scene = buildSkinScene();

async function ready(d: DrawnStep): Promise<Executor> {
  const ex = createCpuExecutor();
  expect((await ex.init(INIT)).ok).toBe(true);
  expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
  expect(ex.applyWorld(d.world)).toEqual({ ok: true, revision: 1 });
  return ex;
}

const poses = (ex: Executor, b: PoseBatch) => {
  if (!ex.applyPoses) throw new Error('the cpu reference has no applyPoses');
  return ex.applyPoses(b);
};

/** What differs between a capture and a view: each sample's id exactly, its depth and its colour within the conformance tolerances. */
function differences(c: Capture, v: ConformanceView): string[] {
  const off: string[] = [];
  for (const p of v.samples) {
    const i = p.y * c.width + p.x;
    if (c.entityIds[i] !== p.entityId) off.push(`${p.name}: entity ${c.entityIds[i]}, not ${p.entityId}`);
    if (p.depth !== undefined && Math.abs(c.depth[i] - p.depth) > CONFORMANCE_DEPTH_TOLERANCE) off.push(`${p.name}: depth ${c.depth[i]}, not ${p.depth}`);
    const got = [c.color[i * 4], c.color[i * 4 + 1], c.color[i * 4 + 2]];
    if (got.some((g, k) => Math.abs(g - p.color[k]) > CONFORMANCE_COLOR_TOLERANCE)) off.push(`${p.name}: colour ${got.join(',')}, not ${p.color.join(',')}`);
  }
  return off;
}

const same = (a: Capture, b: Capture): boolean =>
  Buffer.from(a.color).equals(Buffer.from(b.color)) && Buffer.from(a.entityIds.buffer).equals(Buffer.from(b.entityIds.buffer)) && Buffer.from(a.depth.buffer).equals(Buffer.from(b.depth.buffer));

describe('cpu reference: skinning, what it says it is', () => {
  it('reports the skinning capability, takes applyPoses and a skin1 mesh, and counts its pose seq', async () => {
    const ex = createCpuExecutor();
    const r = await ex.init(INIT);
    expect(r.ok && r.info.capabilities).toEqual({ skinning: true });
    expect(typeof ex.applyPoses).toBe('function');
    expect(ex.stats().appliedPoseSeq).toBe(0);
    expect(await ex.applyResources(scene.bend.resources)).toEqual({ ok: true, seq: 1 });
    expect(r.ok && r.info.features).toContain(NO_SHADOW_MAP);
    ex.destroy();
    expect(() => poses(ex, scene.bend.pose)).toThrow(NOT_INITIALISED);
  });
});

describe('cpu reference: the skin conformance steps', () => {
  it('draws a skin1 mesh under the identity palette byte for byte as the same mesh as pms1, unlit and lit, before and after the pose', async () => {
    const s = scene.identity;
    const ex = await ready(s);
    const compare = async (when: string) => {
      for (const [plain, skinned] of s.pairs) {
        const a = await ex.capture(plain);
        const b = await ex.capture(skinned);
        expect(same(a, b), `${when}: frame ${plain.frame}${plain.lighting ? ' (lit)' : ''}`).toBe(true);
        expect(a.entityIds.some((id) => id !== 0)).toBe(true);
      }
    };
    await compare('in the bind pose');
    expect(differences(await ex.capture(s.view.frame), s.view)).toEqual([]);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    expect(ex.stats().appliedPoseSeq).toBe(1);
    await compare('under the identity palette');
  });

  it('bends a two-joint bar 90 degrees: depth and entity ids as the geometry of the bend says', async () => {
    const s = scene.bend;
    const ex = await ready(s);
    expect(differences(await ex.capture(s.bind.frame), s.bind)).toEqual([]);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    expect(differences(await ex.capture(s.bent.frame), s.bent)).toEqual([]);
    expect(ex.render(s.bent.frame)).toEqual({ drawn: true });
    // The bar (four triangles) and the blended quad (two).
    expect(ex.stats()).toMatchObject({ instances: 2, triangles: 6, skippedInstances: 0 });
  });

  it('gives two rows of one mesh their own palettes, the unposed one in its bind pose, and shades each by its posed normal', async () => {
    const s = scene.sharedMesh;
    const ex = await ready(s);
    expect(differences(await ex.capture(s.before.frame), s.before)).toEqual([]);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    expect(differences(await ex.capture(s.tilted.frame), s.tilted)).toEqual([]);
    expect(poses(ex, s.second)).toEqual({ ok: true });
    expect(differences(await ex.capture(s.after.frame), s.after)).toEqual([]);
  });

  it('draws a raised arm whose rest-pose sphere is wholly outside the frustum: the pose\'s bounds hold it', async () => {
    const s = scene.bounds;
    const vp = multiply(ortho(-2, 2, -2, 2, 1, 11), identity());
    expect(sphereInFrustum(vp, ...s.centre, s.restRadius)).toBe(false);
    expect(sphereInFrustum(vp, ...s.centre, effectiveBoundsRadius(s.restRadius, s.poseRadius))).toBe(true);
    const ex = await ready(s);
    expect(differences(await ex.capture(s.rest.frame), s.rest)).toEqual([]);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    expect(differences(await ex.capture(s.raised.frame), s.raised)).toEqual([]);
  });

  it('refuses each bad pose batch by name and keeps the previous pose: the capture does not move by a byte', async () => {
    const s = scene.poseRefusals;
    const ex = await ready(s);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    const posed = await ex.capture(s.view.frame);
    expect(differences(posed, s.view)).toEqual([]);
    expect(ex.applyWorld(s.destroy)).toEqual({ ok: true, revision: 2 });
    for (const r of s.refused) {
      expect(poses(ex, r.batch), r.name).toEqual({ ok: false, refusal: { reason: r.reason, index: r.index } });
      expect(ex.stats().appliedPoseSeq, r.name).toBe(1);
      expect(same(await ex.capture(s.view.frame), posed), r.name).toBe(true);
    }
    expect(poses(ex, s.next)).toEqual({ ok: true });
    expect(differences(await ex.capture(s.straight.frame), s.straight)).toEqual([]);
  });

  it('casts nothing it can judge: it has no shadow map, and the shadow step\'s expectation follows the pose', () => {
    // The step every executor with a shadow map runs: under the bent segment the receiver is shadowed only once posed,
    // and where the straight segment was it is lit only once posed. The cpu reference records the step as not run.
    const s = scene.shadow;
    const byName = (v: ConformanceView, part: string) => v.samples.find((p) => p.name.includes(part))!.color;
    expect(byName(s.posed, 'bent segment B')).not.toEqual(byName(s.bind, 'bent segment B'));
    expect(byName(s.posed, 'straight segment B')).not.toEqual(byName(s.bind, 'straight segment B'));
    expect(byName(s.posed, 'under segment A')).toEqual(byName(s.bind, 'under segment A'));
    expect(s.posed.frame.shadow?.draw.handles.length).toBe(s.expect.casters);
  });
});

describe('cpu reference: poses belong to rows', () => {
  it('drops a destroyed row\'s pose: the handle created again draws its bind pose', async () => {
    const s = scene.bend;
    const ex = await ready(s);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    const gone = emptyBatch(2);
    gone.destroy.handles = Uint32Array.from(s.world.create.handles);
    expect(ex.applyWorld(gone)).toEqual({ ok: true, revision: 2 });
    const again = { ...s.world, revision: 3 };
    expect(ex.applyWorld(again)).toEqual({ ok: true, revision: 3 });
    expect(differences(await ex.capture(s.bind.frame), s.bind)).toEqual([]);
  });

  it('draws the bind pose when the mesh was replaced by one of another joint count, and the pose again once it fits', async () => {
    const s = scene.bend;
    const ex = await ready(s);
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    const mesh = s.resources.commands[0];
    if (mesh.op !== 'createMesh') throw new Error('the bend step\'s first command is its mesh');
    // The same bar with a third joint named in a slot of weight 0: three joints, so the two-joint pose no longer fits.
    const wider = { ...mesh, vertices: mesh.vertices.slice() };
    wider.vertices[24 + 1] = 2;
    expect(await ex.applyResources({ seq: 2, commands: [wider] })).toEqual({ ok: true, seq: 2 });
    // The bar falls back to its bind pose; the blended quad, whose mesh was not replaced, keeps its pose.
    const mixed: ConformanceView = { frame: s.bind.frame, samples: [...s.bind.samples.filter((p) => p.entityId !== 902), ...s.bent.samples.filter((p) => p.entityId === 902)] };
    expect(differences(await ex.capture(s.bind.frame), mixed)).toEqual([]);
    expect(await ex.applyResources({ seq: 3, commands: [mesh] })).toEqual({ ok: true, seq: 3 });
    expect(differences(await ex.capture(s.bent.frame), s.bent)).toEqual([]);
  });

  it('takes poses on a lost executor (they are data, like the world), and starts again at seq 0 after destroy and init', async () => {
    const s = scene.bend;
    const ex = await ready(s);
    ex.forceLoss();
    expect(poses(ex, s.pose)).toEqual({ ok: true });
    expect(ex.stats().appliedPoseSeq).toBe(1);
    ex.destroy();
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.stats().appliedPoseSeq).toBe(0);
    expect(poses(ex, s.pose)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 0 } });
  });

  it('refuses a pose for a row whose mesh is not held as not-skinned', async () => {
    const s = scene.bend;
    const ex = createCpuExecutor();
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
    expect(poses(ex, poseOf(1, [{ handle: s.world.create.handles[0], joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius: 1 }]))).toEqual({ ok: false, refusal: { reason: 'not-skinned', index: 0 } });
  });
});
