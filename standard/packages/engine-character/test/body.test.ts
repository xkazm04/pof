import { JOINT_INDEX, rigFor, type JointName, type RigInstance, type Vec3 } from '@pof-std/engine-motion';
import { describe, expect, it } from 'vitest';
import {
  APPRENTICE,
  BODY_TOPOLOGY,
  GROUP_NAMES,
  LABELS,
  MILLER,
  buildBody,
  checkSkinnedMesh,
  scaled,
  surfaceAttachments,
  type BodyMeasurements,
  type SkinnedMesh,
} from '../src/index.ts';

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
const jointAt = (r: RigInstance, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
};
const labelOf = (name: string): number => LABELS.indexOf(name as (typeof LABELS)[number]);

/** Undirected edge key. */
const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

/** Each undirected edge of the triangles with how many triangles use it, and each directed edge's count. */
function edges(indices: ArrayLike<number>, triangles: Iterable<number>): { undirected: Map<string, number>; directed: Map<string, number> } {
  const undirected = new Map<string, number>();
  const directed = new Map<string, number>();
  for (const t of triangles) {
    for (let k = 0; k < 3; k++) {
      const a = indices[t * 3 + k];
      const b = indices[t * 3 + ((k + 1) % 3)];
      undirected.set(edgeKey(a, b), (undirected.get(edgeKey(a, b)) ?? 0) + 1);
      directed.set(`${a}>${b}`, (directed.get(`${a}>${b}`) ?? 0) + 1);
    }
  }
  return { undirected, directed };
}

/** The boundary edges (used by one triangle) chained into closed loops of vertex ids. */
function boundaryLoops(indices: ArrayLike<number>, triangles: Iterable<number>): number[][] {
  const { undirected } = edges(indices, triangles);
  const next = new Map<number, number[]>();
  for (const [k, n] of undirected) {
    if (n !== 1) continue;
    const [a, b] = k.split(',').map(Number);
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const seen = new Set<number>();
  const loops: number[][] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [start];
    seen.add(start);
    let prev = -1;
    let cur = start;
    for (;;) {
      const nb = next.get(cur)!.filter((v) => v !== prev);
      const go = nb.find((v) => !seen.has(v));
      if (go === undefined) break;
      prev = cur;
      cur = go;
      seen.add(cur);
      loop.push(cur);
    }
    loops.push(loop);
  }
  return loops;
}

function groupTriangles(mesh: SkinnedMesh, names: readonly string[]): number[] {
  return mesh.groups.filter((g) => names.includes(g.name)).flatMap((g) => Array.from({ length: g.count / 3 }, (_, i) => g.first / 3 + i));
}

const centroid = (P: ArrayLike<number>, ids: readonly number[]): Vec3 => {
  const c: Vec3 = [0, 0, 0];
  for (const v of ids) for (let k = 0; k < 3; k++) c[k] += P[v * 3 + k] / ids.length;
  return c;
};
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The tape-measure girth of the triangles cut by the plane y = h: the perimeter of the convex hull of the cut, in x-z. */
function girth(mesh: SkinnedMesh, triangles: readonly number[], h: number): number {
  const P = mesh.positions;
  const pts: [number, number][] = [];
  for (const t of triangles) {
    const v = [0, 1, 2].map((k) => mesh.indices[t * 3 + k]);
    for (let k = 0; k < 3; k++) {
      const a = v[k] * 3;
      const b = v[(k + 1) % 3] * 3;
      const ya = P[a + 1] - h;
      const yb = P[b + 1] - h;
      if ((ya < 0) === (yb < 0)) continue;
      const s = ya / (ya - yb);
      pts.push([P[a] + s * (P[b] - P[a]), P[a + 2] + s * (P[b + 2] - P[a + 2])]);
    }
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const crossZ = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const hull: [number, number][] = [];
  for (const pass of [pts, [...pts].reverse()]) {
    const start = hull.length;
    for (const p of pass) {
      while (hull.length >= start + 2 && crossZ(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    hull.pop();
  }
  let per = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    per += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return per;
}

describe('the fixed topology', () => {
  it('gives the miller, the apprentice and the 10 % taller miller the same vertices, triangles, labels and groups', () => {
    const [a, b, c] = BODIES.map(([n]) => body(n).mesh);
    for (const m of [b, c]) {
      expect(m.positions.length).toBe(a.positions.length);
      expect(m.indices).toEqual(a.indices);
      expect(m.labels).toEqual(a.labels);
      expect(m.groups).toEqual(a.groups);
    }
    // The first cage-vertex-count vertices of every body are its cage vertices, smoothed.
    expect(a.positions.length / 3).toBeGreaterThan(BODY_TOPOLOGY.vertices.length);
  });

  it('has no absolute length: the 10 % taller miller is the miller scaled by 1.1, vertex for vertex', () => {
    const a = body('miller').mesh.positions;
    const b = body('miller x1.1').mesh.positions;
    let worst = 0;
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(b[i] - 1.1 * a[i]));
    expect(worst).toBeLessThan(1e-4);
  });

  it('stays inside the bare body budget (8,000-16,000 triangles with the placeholders) and passes the mesh checks', () => {
    for (const [n] of BODIES) {
      const { mesh } = body(n);
      expect(checkSkinnedMesh(mesh), n).toEqual([]);
      const triangles = mesh.indices.length / 3;
      expect(triangles).toBeGreaterThanOrEqual(8000);
      expect(triangles).toBeLessThanOrEqual(16000);
    }
  });

  it('declares its groups in order: the skin, then the placeholders Tasks 7 and 8 replace', () => {
    expect(GROUP_NAMES).toEqual(['skin', 'placeholder-head', 'placeholder-hand.l', 'placeholder-hand.r', 'placeholder-foot.l', 'placeholder-foot.r']);
    const { mesh } = body('miller');
    expect(mesh.groups.map((g) => g.name)).toEqual([...GROUP_NAMES]);
    let at = 0;
    for (const g of mesh.groups) {
      expect(g.first).toBe(at);
      expect(g.count % 3).toBe(0);
      at += g.count;
    }
    expect(at).toBe(mesh.indices.length);
  });

  it('is closed and wound outward with the placeholders, and the skin alone opens only at the neck, the wrists and the ankles', () => {
    const { mesh, rig } = body('miller');
    const all = Array.from({ length: mesh.indices.length / 3 }, (_, i) => i);
    const e = edges(mesh.indices, all);
    expect([...e.undirected.values()].every((n) => n === 2)).toBe(true);
    // Consistent winding: every directed edge once.
    expect([...e.directed.values()].every((n) => n === 1)).toBe(true);
    // Outward: positive signed volume.
    const P = mesh.positions;
    let vol = 0;
    for (const t of all) {
      const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[t * 3 + k] * 3);
      vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
    }
    expect(vol).toBeGreaterThan(0.05);

    const loops = boundaryLoops(mesh.indices, groupTriangles(mesh, ['skin']));
    expect(loops).toHaveLength(5);
    // Each loop sits at its declared joint: the neck under the head, each wrist above its hand, each ankle above its foot.
    const where: [JointName, number][] = [['head', 0.12], ['hand.l', 0.05], ['hand.r', 0.05], ['foot.l', 0.08], ['foot.r', 0.08]];
    const centres = loops.map((l) => centroid(P, l));
    for (const [j, tol] of where) {
      const near = centres.filter((c) => dist(c, jointAt(rig, j)) < tol);
      expect(near, j).toHaveLength(1);
    }
    // The declared openings are those loops.
    expect(BODY_TOPOLOGY.openings.map((o) => o.name)).toEqual(['neck', 'wrist.l', 'wrist.r', 'ankle.l', 'ankle.r']);
    for (const o of BODY_TOPOLOGY.openings) {
      const ring = BODY_TOPOLOGY.rings.get(o.ring)!;
      const c = centroid(P, ring);
      expect(centres.some((x) => dist(x, c) < 0.02), o.name).toBe(true);
    }
  });

  it('is mirror-symmetric: every vertex has a twin at -x with the mirrored label', () => {
    const { mesh } = body('miller');
    const P = mesh.positions;
    const key = (x: number, y: number, z: number): string => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    const at = new Map<string, number>();
    for (let v = 0; v < P.length / 3; v++) at.set(key(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), v);
    const mirror = (name: string): string => (name.endsWith('.l') ? `${name.slice(0, -2)}.r` : name.endsWith('.r') ? `${name.slice(0, -2)}.l` : name);
    let missing = 0;
    for (let v = 0; v < P.length / 3; v++) {
      const twin = at.get(key(-P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) ?? at.get(key(-P[v * 3] + 1e-5, P[v * 3 + 1], P[v * 3 + 2])) ?? at.get(key(-P[v * 3] - 1e-5, P[v * 3 + 1], P[v * 3 + 2]));
      if (twin === undefined) missing++;
      else expect(LABELS[mesh.labels[twin]]).toBe(mirror(LABELS[mesh.labels[v]]));
    }
    expect(missing).toBe(0);
  });
});

describe('the shape', () => {
  it('matches the chest, waist and hip girths within 3 %, measured on the skin as a tape would, by its own definitions', () => {
    // Independent of the generator's own cut heights: the chest at its fullest between the lower ribs and the armpit,
    // the waist at its narrowest between the pelvis and the ribs, the hips at their fullest round the trunk and both
    // thighs between the crotch and the hip joints; 40 levels each.
    const pick = (lo: number, hi: number, of: (y: number) => number, most: boolean): number => {
      let best = most ? 0 : Infinity;
      for (let i = 0; i < 40; i++) {
        const g = of(lo + ((hi - lo) * (i + 0.5)) / 40);
        best = most ? Math.max(best, g) : Math.min(best, g);
      }
      return best;
    };
    for (const [n, m] of BODIES) {
      const { mesh, rig } = body(n);
      const by = (labels: readonly string[]): number[] =>
        groupTriangles(mesh, ['skin']).filter((t) => [0, 1, 2].every((k) => labels.includes(LABELS[mesh.labels[mesh.indices[t * 3 + k]]])));
      const trunk = by(['pelvis', 'abdomen', 'chest']);
      const hips = by(['pelvis', 'thigh.l', 'thigh.r']);
      const y = (j: JointName): number => jointAt(rig, j)[1];
      const H = m.height;
      const chest = pick(y('spine2'), y('upperarm.l') - 0.05 * H, (h) => girth(mesh, trunk, h), true);
      const waist = pick(y('pelvis') + 0.03 * H, y('spine2'), (h) => girth(mesh, trunk, h), false);
      const hip = pick(rig.landmarks.crotch.rest[1], y('thigh.l'), (h) => girth(mesh, hips, h), true);
      console.log(`[girths] ${n}: chest ${chest.toFixed(4)} / ${m.chestGirth}, waist ${waist.toFixed(4)} / ${m.waistGirth}, hip ${hip.toFixed(4)} / ${m.hipGirth}`);
      expect(Math.abs(chest / m.chestGirth - 1), `${n} chest`).toBeLessThan(0.03);
      expect(Math.abs(waist / m.waistGirth - 1), `${n} waist`).toBeLessThan(0.03);
      expect(Math.abs(hip / m.hipGirth - 1), `${n} hip`).toBeLessThan(0.03);
    }
  });

  it('stands on the floor at its stature: soles near y = 0, the crown near the height', () => {
    for (const [n, m] of BODIES) {
      const P = body(n).mesh.positions;
      let lo = Infinity;
      let hi = -Infinity;
      for (let v = 1; v < P.length; v += 3) {
        lo = Math.min(lo, P[v]);
        hi = Math.max(hi, P[v]);
      }
      expect(Math.abs(lo), n).toBeLessThan(0.01 * m.height);
      expect(Math.abs(hi - m.height), n).toBeLessThan(0.02 * m.height);
    }
  });

  it('puts the extra bend rings at the elbows, the knees and the shoulders, closer together than the rest of the limb', () => {
    const { mesh, rig } = body('miller');
    expect(BODY_TOPOLOGY.bendRings.map((b) => b.joint)).toEqual(['upperarm.l', 'upperarm.r', 'forearm.l', 'forearm.r', 'shin.l', 'shin.r']);
    // The bone that bends at each joint, whose length sets how near "at the joint" is.
    const child: Record<string, string> = { upperarm: 'forearm', forearm: 'hand', shin: 'foot' };
    for (const b of BODY_TOPOLOGY.bendRings) {
      const j = jointAt(rig, b.joint);
      const [base, side] = b.joint.split('.');
      const bone = dist(j, jointAt(rig, `${child[base]}.${side}` as JointName));
      const cs = b.rings.map((r) => centroid(mesh.positions, BODY_TOPOLOGY.rings.get(r)!));
      // Every bend ring's centre lies within a quarter of the bending bone's length of its joint, and the bend rings
      // are closer together than the limb's mean ring spacing.
      for (const c of cs) expect(dist(c, j), `${b.joint}`).toBeLessThan(0.25 * bone);
      const limb = BODY_TOPOLOGY.limbRings.get(b.limb)!.map((r) => centroid(mesh.positions, BODY_TOPOLOGY.rings.get(r)!));
      let total = 0;
      for (let i = 1; i < limb.length; i++) total += dist(limb[i - 1], limb[i]);
      const mean = total / (limb.length - 1);
      for (let i = 1; i < cs.length; i++) expect(dist(cs[i - 1], cs[i]), `${b.joint} spacing`).toBeLessThan(mean);
    }
  });
});

describe('the surface anchors', () => {
  it('re-anchors the abdomen socket and the navel on the generated belly, keeping the rig as the owner of the names', () => {
    for (const [n] of BODIES) {
      const { mesh, rig } = body(n);
      const s = surfaceAttachments(mesh, rig);
      expect(Object.keys(s.sockets).sort()).toEqual(Object.keys(rig.sockets).sort());
      expect(Object.keys(s.landmarks).sort()).toEqual(Object.keys(rig.landmarks).sort());
      expect(s.sockets.abdomen.joint).toBe(rig.sockets.abdomen.joint);
      expect(s.landmarks.navel.joint).toBe(rig.landmarks.navel.joint);
      // On the midline, in front of the spine, at the rig's heights.
      for (const a of [s.sockets.abdomen, s.landmarks.navel]) {
        expect(Math.abs(a.rest[0])).toBeLessThan(1e-6);
        expect(a.rest[2]).toBeGreaterThan(0.08);
      }
      expect(s.sockets.abdomen.rest[1]).toBeCloseTo(rig.sockets.abdomen.rest[1], 9);
      // Untouched attachments are the rig's own.
      expect(s.sockets['grip.l']).toBe(rig.sockets['grip.l']);
    }
    // The miller's belly: the rig's estimate sat 0.12 m forward; the surface is further out.
    const { mesh, rig } = body('miller');
    const s = surfaceAttachments(mesh, rig);
    expect(s.sockets.abdomen.rest[2]).toBeGreaterThan(rig.sockets.abdomen.rest[2] + 0.02);
    expect(s.sockets.abdomen.rest[2]).toBeLessThan(0.2);
  });
});

describe('the labels', () => {
  it('name every region, placeholders included', () => {
    for (const name of ['pelvis', 'abdomen', 'chest', 'neck', 'shoulder.l', 'upperarm.l', 'elbow.l', 'forearm.l', 'thigh.l', 'knee.l', 'shin.l', 'placeholder-head', 'placeholder-hand.l', 'placeholder-foot.r']) {
      expect(labelOf(name), name).toBeGreaterThanOrEqual(0);
    }
    const { mesh } = body('miller');
    for (let v = 0; v < mesh.labels.length; v++) expect(mesh.labels[v]).toBeLessThan(LABELS.length);
  });
});
