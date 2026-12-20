/**
 * The skinning conformance steps' own data: every resource and batch is one the rules take (or refuse, as the step
 * says), and the expectations worked out by hand from the geometry of each pose agree with a second derivation through
 * the contract's skinning arithmetic (`skinPositions`, then the row's transform, then the pixel's centre on the
 * triangle that covers it under the base frame's orthographic projection).
 */
import { describe, expect, it } from 'vitest';
import {
  CONFORMANCE_COLOR_TOLERANCE, CONFORMANCE_DEPTH_TOLERANCE, buildSkinScene, commandViolation, createPoseTable, effectiveBoundsRadius, identity, jointsOf, litFragment, multiply,
  ortho, positionsOf, skinJointCount, skinPositions,
  sphereInFrustum, weightsOf,
} from '../src/index.ts';
import type { ConformanceView, DrawnStep, MaterialCommand, MeshCommand, PoseBatch, PoseTarget, WorldChangeBatch } from '../src/index.ts';

/** A skinning arithmetic: positions in, skinned positions out, as `skinPositions` has it. */
type Skinner = (positions: ArrayLike<number>, joints: Uint8Array, weights: Uint8Array, palette: ArrayLike<number>, out: Float64Array) => void;
const contract: Skinner = (p, j, w, m, out) => skinPositions(p, j, w, m, out);

const scene = buildSkinScene();
const LIMITS = { maxTextureSize: 8192, skinning: true };

function meshOf(d: DrawnStep, id: number): MeshCommand {
  const m = d.resources.commands.find((c) => c.op === 'createMesh' && c.id === id);
  if (!m || m.op !== 'createMesh') throw new Error(`no mesh ${id}`);
  return m;
}

/** Each row of a step's world: its handle, entity, mesh id and transform. */
const rowsOf = (w: WorldChangeBatch) => Array.from(w.create.handles, (handle, i) => ({
  handle, entity: w.create.entityIds[i], mesh: w.create.meshes[i], at: w.create.transforms.subarray(i * 16, i * 16 + 16),
}));

/**
 * What the base frame shows at each sample of `view` under `pose` (or the bind pose), derived through the contract's
 * arithmetic: the entity id and depth of the nearest triangle under the pixel's centre, or 0 and 1.
 */
function derived(d: DrawnStep, view: ConformanceView, pose?: PoseBatch, skin: Skinner = contract): { id: number; depth: number }[] {
  const listed = new Set(view.frame.draw ? Array.from(view.frame.draw.handles) : rowsOf(d.world).map((r) => r.handle));
  const triangles: { id: number; p: number[] }[] = [];
  for (const row of rowsOf(d.world).filter((r) => listed.has(r.handle))) {
    const mesh = meshOf(d, row.mesh);
    let local: ArrayLike<number> = positionsOf(mesh);
    const k = pose ? Array.from(pose.handles).indexOf(row.handle) : -1;
    if (pose && k >= 0) {
      const base = Array.from(pose.jointCounts).slice(0, k).reduce((a, b) => a + b, 0);
      const palette = pose.matrices.subarray(base * 12, (base + pose.jointCounts[k]) * 12);
      const out = new Float64Array(local.length);
      skin(local, jointsOf(mesh), weightsOf(mesh), palette, out);
      local = out;
    }
    const m = row.at;
    const world = (v: number): number[] => [0, 1, 2].map((a) => m[a] * local[v * 3] + m[4 + a] * local[v * 3 + 1] + m[8 + a] * local[v * 3 + 2] + m[12 + a]);
    const idx = mesh.lods[0].indices;
    for (let t = 0; t < idx.length; t += 3) triangles.push({ id: row.entity, p: [...world(idx[t]), ...world(idx[t + 1]), ...world(idx[t + 2])] });
  }
  return view.samples.map((s) => {
    const x = (s.x + 0.5) / 16 - 2;
    const y = 2 - (s.y + 0.5) / 16;
    let best = { id: 0, depth: 1 };
    for (const { id, p } of triangles) {
      const det = (p[4] - p[7]) * (p[0] - p[6]) + (p[6] - p[3]) * (p[1] - p[7]);
      if (det === 0) continue;
      const a = ((p[4] - p[7]) * (x - p[6]) + (p[6] - p[3]) * (y - p[7])) / det;
      const b = ((p[7] - p[1]) * (x - p[6]) + (p[0] - p[6]) * (y - p[7])) / det;
      const c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const depth = (-(a * p[2] + b * p[5] + c * p[8]) - 1) / 10;
      if (depth < best.depth) best = { id, depth };
    }
    return best;
  });
}

function agrees(d: DrawnStep, view: ConformanceView, pose?: PoseBatch): void {
  const got = derived(d, view, pose);
  view.samples.forEach((s, i) => {
    expect(got[i].id, s.name).toBe(s.entityId);
    expect(Math.abs(got[i].depth - (s.depth ?? 1)), s.name).toBeLessThan(1e-4);
  });
}

/** The pose table's targets for a step: each live row's skin1 joint count, or why it cannot be posed. */
function targets(d: DrawnStep, destroyed: readonly number[] = []): (h: number) => PoseTarget {
  return (h) => {
    const row = rowsOf(d.world).find((r) => r.handle === h);
    if (!row || destroyed.includes(h)) return 'not-live';
    const mesh = meshOf(d, row.mesh);
    return mesh.layout === 'skin1' ? skinJointCount(mesh) : 'not-skinned';
  };
}

/** The names of the samples of `view` that a capture drawn by `skin` would fail: an id off, or a depth beyond the tolerance. */
function failedBy(d: DrawnStep, view: ConformanceView, pose: PoseBatch, skin: Skinner): string[] {
  const got = derived(d, view, pose, skin);
  return view.samples.filter((s, i) => got[i].id !== s.entityId || Math.abs(got[i].depth - (s.depth ?? 1)) > CONFORMANCE_DEPTH_TOLERANCE).map((s) => s.name);
}

/** Wrong skinning arithmetics an executor might have, each written as the contract's with one fault. */
const WRONG: Record<string, Skinner> = {
  'rigid on slot 0 (weights ignored)': (p, j, w, m, out) => contract(p, j, w.map((_, i) => (i % 4 === 0 ? 255 : 0)), m, out),
  'the weights of slots 0 and 1 swapped': (p, j, w, m, out) => contract(p, j, w.map((_, i) => w[i % 4 === 0 ? i + 1 : i % 4 === 1 ? i - 1 : i]), m, out),
  'equal weights over the named joints': (p, j, w, m, out) => contract(p, j, w.map((_, i) => {
    const v = i - (i % 4);
    const named = [0, 1, 2, 3].filter((k) => w[v + k] !== 0).length;
    return w[i] === 0 ? 0 : Math.floor(255 / named) + (i % 4 === 0 ? 255 % named : 0);
  }), m, out),
  'weights over 256': (p, j, w, m, out) => {
    for (let v = 0; v < p.length / 3; v++) {
      for (let a = 0; a < 3; a++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const b = j[v * 4 + k] * 12;
          sum += (w[v * 4 + k] / 256) * (m[b + a] * p[v * 3] + m[b + 3 + a] * p[v * 3 + 1] + m[b + 6 + a] * p[v * 3 + 2] + m[b + 9 + a] - p[v * 3 + a]);
        }
        out[v * 3 + a] = Math.fround(p[v * 3 + a] + sum);
      }
    }
  },
};

describe('the skin conformance scene', () => {
  it('bites: a skinner that ignores, mispairs, flattens or misscales the weights fails the bend step\'s blended quad', () => {
    const d = scene.bend;
    for (const [name, skin] of Object.entries(WRONG)) {
      const off = failedBy(d, d.bent, d.pose, skin);
      expect(off.length, name).toBeGreaterThan(0);
      // The blended quad catches each fault (swapping the slots also unbends the rigid bar, whose 255 is in slot 0).
      expect(off.some((n) => n.startsWith('the blended quad')), name).toBe(true);
    }
    expect(failedBy(d, d.bent, d.pose, contract)).toEqual([]);
  });

  it('bites: a normal skinned as a point (taking the palette\'s translation) fails the shared-mesh step\'s lit colour', () => {
    const d = scene.sharedMesh;
    const material = d.resources.commands.find((c) => c.op === 'createMaterial') as MaterialCommand;
    // The left row's tilt, as the palette carries it; the stored normal is +Z.
    const m = d.pose.matrices.subarray(12, 24);
    const point = [m[6] + m[9], m[7] + m[10], m[8] + m[11]];
    const length = Math.hypot(point[0], point[1], point[2]);
    const wrong = point.map((v) => v / length) as [number, number, number];
    const off = d.tilted.samples.filter((s) => s.entityId === 911).filter((s) => {
      const z = -(s.depth! * 10 + 1);
      const c = litFragment(d.tilted.frame, {
        material, texels: {}, tint: [255, 255, 255, 255], light: [255, 255], position: [(s.x + 0.5) / 16 - 2, 2 - (s.y + 0.5) / 16, z], vertexNormal: wrong,
        tangent: { direction: [1, 0, 0], sign: 1 },
      }).color;
      return c.some((v, k) => Math.abs(v - s.color[k]) > CONFORMANCE_COLOR_TOLERANCE);
    });
    expect(off.length).toBeGreaterThan(0);
    // The palette does carry a translation: the tilt's pivot is off the origin.
    expect(Math.hypot(m[9], m[10], m[11])).toBeGreaterThan(0.1);
  });

  it('holds only resources the rules take from an executor that skins, and poses the pose rules take', () => {
    const steps: [string, DrawnStep & { pose: PoseBatch }][] = [
      ['identity', scene.identity], ['bend', scene.bend], ['sharedMesh', scene.sharedMesh], ['bounds', scene.bounds], ['shadow', scene.shadow], ['poseRefusals', scene.poseRefusals],
    ];
    for (const [name, d] of steps) {
      d.resources.commands.forEach((c, i) => expect(commandViolation(c, i, LIMITS), `${name} command ${i}`).toBeUndefined());
      expect(createPoseTable().apply(d.pose, targets(d)), name).toEqual({ ok: true });
    }
  });

  it('identity: a pms1 bar and its skin1 twin with blended weights, the same place and entity, each frame pair one apart only in its row', () => {
    const d = scene.identity;
    const [plain, skin] = [meshOf(d, 2), meshOf(d, 3)];
    expect([plain.layout, skin.layout]).toEqual(['pms1', 'skin1']);
    expect(Array.from(weightsOf(skin)).some((w) => w !== 0 && w !== 255)).toBe(true);
    expect(Array.from(positionsOf(skin))).toEqual(Array.from(positionsOf(plain)));
    const rows = rowsOf(d.world);
    expect(rows[0].entity).toBe(rows[1].entity);
    expect(Array.from(rows[0].at)).toEqual(Array.from(rows[1].at));
    for (const [a, b] of d.pairs) {
      const { draw: da, ...ra } = a;
      const { draw: db, ...rb } = b;
      expect(ra).toEqual(rb);
      expect([Array.from(da!.handles), Array.from(db!.handles)]).toEqual([[rows[0].handle], [rows[1].handle]]);
    }
    agrees(d, d.view);
    agrees(d, d.view, d.pose);
  });

  it('bend: the depths worked out by hand from the bend agree with the contract\'s arithmetic, and the bend moves segment B nearer', () => {
    const d = scene.bend;
    agrees(d, d.bind);
    agrees(d, d.bent, d.pose);
    const onB = (v: ConformanceView) => v.samples.filter((s) => s.name.startsWith('segment B')).map((s) => s.depth!);
    onB(d.bent).forEach((z, i) => expect(onB(d.bind)[i] - z).toBeGreaterThan(0.05));
    // The bend's own geometry is not the bind's: without the pose, the bent expectations do not hold.
    expect(derived(d, d.bent).some((g, i) => Math.abs(g.depth - (d.bent.samples[i].depth ?? 1)) > 0.05)).toBe(true);
  });

  it('shared mesh: one skin1 mesh, two rows, each tilt moving its own row\'s depth and colour only', () => {
    const d = scene.sharedMesh;
    expect(new Set(d.world.create.meshes).size).toBe(1);
    agrees(d, d.before);
    agrees(d, d.tilted, d.pose);
    const both = { ...d.second, handles: Uint32Array.of(d.pose.handles[0], d.second.handles[0]), jointCounts: Uint16Array.of(2, 2), matrices: Float32Array.from([...d.pose.matrices, ...d.second.matrices]), boundsRadii: Float32Array.of(1, 1) };
    agrees(d, d.after, both);
    const [l0, , r0] = d.before.samples;
    const [l1, , r1] = d.tilted.samples;
    const [l2, , r2] = d.after.samples;
    expect(l1.color).not.toEqual(l0.color);
    expect(l1.depth).not.toBe(l0.depth);
    expect([r1.color, r1.depth]).toEqual([r0.color, r0.depth]);
    expect([l2.color, l2.depth]).toEqual([l1.color, l1.depth]);
    expect(r2.color).not.toEqual(r1.color);
  });

  it('bounds: the rest-pose sphere is wholly outside the frustum, the pose\'s holds the raised arm, and only the posed figure covers the samples', () => {
    const d = scene.bounds;
    const vp = multiply(ortho(-2, 2, -2, 2, 1, 11), identity());
    expect(sphereInFrustum(vp, ...d.centre, d.restRadius)).toBe(false);
    expect(sphereInFrustum(vp, ...d.centre, effectiveBoundsRadius(d.restRadius, d.poseRadius))).toBe(true);
    expect(d.world.create.boundsRadii[0]).toBeCloseTo(d.restRadius, 6);
    expect(d.pose.boundsRadii[0]).toBeCloseTo(d.poseRadius, 6);
    // Every vertex is inside its sphere: the rest pose in the rest radius, the raised one in the pose's.
    const mesh = meshOf(d, 5);
    const rest = positionsOf(mesh);
    const raised = new Float64Array(rest.length);
    skinPositions(rest, jointsOf(mesh), weightsOf(mesh), d.pose.matrices, raised);
    for (let v = 0; v < rest.length / 3; v++) {
      expect(Math.hypot(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2])).toBeLessThanOrEqual(d.restRadius + 1e-6);
      expect(Math.hypot(raised[v * 3], raised[v * 3 + 1], raised[v * 3 + 2])).toBeLessThanOrEqual(d.poseRadius + 1e-6);
    }
    agrees(d, d.rest);
    agrees(d, d.raised, d.pose);
  });

  it('shadow: the receiver is shadowed under the bent segment only once posed, lit where the straight one was, and the caster is listed but not drawn', () => {
    const d = scene.shadow;
    const at = (part: string) => d.bind.samples.findIndex((s) => s.name.includes(part));
    expect(['bent segment B', 'straight segment B', 'under segment A', 'in the open'].map(at).every((i) => i >= 0)).toBe(true);
    expect(d.posed.samples[at('bent segment B')].color).not.toEqual(d.bind.samples[at('bent segment B')].color);
    expect(d.posed.samples[at('straight segment B')].color).not.toEqual(d.bind.samples[at('straight segment B')].color);
    expect(d.posed.samples[at('under segment A')].color).toEqual(d.bind.samples[at('under segment A')].color);
    expect(d.posed.samples[at('in the open')].color).toEqual(d.bind.samples[at('in the open')].color);
    const caster = d.world.create.handles[1];
    expect(Array.from(d.posed.frame.shadow!.draw.handles)).toEqual([caster]);
    expect(Array.from(d.posed.frame.draw!.handles)).not.toContain(caster);
    expect(d.pose.handles[0]).toBe(caster);
  });

  it('pose refusals: each batch is refused as the step says by the pose rules, after the destroy, and the next is taken', () => {
    const d = scene.poseRefusals;
    const t = createPoseTable();
    expect(t.apply(d.pose, targets(d))).toEqual({ ok: true });
    const after = targets(d, Array.from(d.destroy.destroy.handles));
    for (const r of d.refused) expect(t.apply(r.batch, after), r.name).toEqual({ ok: false, refusal: { reason: r.reason, index: r.index } });
    expect(new Set(d.refused.map((r) => r.reason))).toEqual(new Set(['non-finite', 'negative-bounds', 'joint-count', 'not-skinned', 'stale-handle', 'duplicate-handle', 'seq-gap', 'malformed']));
    expect(t.apply(d.next, after)).toEqual({ ok: true });
    agrees(d, d.view, d.pose);
    agrees(d, d.straight, d.next);
  });

  it('unsupported: the named command is the batch\'s skin1 mesh, and the plain batch is the same with its pms1 twin', () => {
    const d = scene.unsupported;
    const c = d.skinned.commands[d.index];
    expect(c.op === 'createMesh' && c.layout).toBe('skin1');
    expect(commandViolation(c, d.index, { maxTextureSize: 8192 })).toMatch(/^command 1: unsupported-layout: /);
    const p = d.plain.commands[d.index];
    expect(p.op === 'createMesh' && p.layout).toBe('pms1');
    expect(d.plain.commands.map((x) => commandViolation(x, 0, { maxTextureSize: 8192 }))).toEqual([undefined, undefined]);
  });
});
