import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGateLog } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import { loadKits } from '../src/generate.ts';
import { DEFAULT_KITS_ROOT } from '../src/groundSets.ts';
import { ROOM_HOSTS } from '../src/townPlan.ts';
import { buildInterior } from '../src/interior.ts';
import type { KitAsset } from '../src/kits/kitTypes.ts';
import { planLayout, type Site } from '../src/layout.ts';
import { parseRecipe, type Recipe } from '../src/recipe.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { syntheticAssets } from './syntheticAssets.ts';
import { FOUR, KM, MINI } from './testRecipes.ts';

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether the segment p -> q passes through the triangle (Moller-Trumbore). */
function hits(p: V3, q: V3, a: V3, b: V3, c: V3): boolean {
  const d = sub(q, p);
  const e1 = sub(b, a), e2 = sub(c, a);
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-12) return false;
  const s = sub(p, a);
  const u = dot(s, h) / det;
  if (u < 0 || u > 1) return false;
  const qv = cross(s, e1);
  const v = dot(d, qv) / det;
  if (v < 0 || u + v > 1) return false;
  const t = dot(e2, qv) / det;
  return t >= 0 && t <= 1;
}

const yawOf = (s: { r: number[] }): number => 2 * Math.atan2(s.r[1], s.r[3]);
/** A world point in the building's own frame (x, z). */
function toLocal(b: Site, x: number, z: number): [number, number] {
  const y = yawOf(b), c = Math.cos(y), s = Math.sin(y);
  const dx = (x - b.t[0]) / b.s, dz = (z - b.t[2]) / b.s;
  return [dx * c - dz * s, dx * s + dz * c];
}

const ASSETS = syntheticAssets();
const byId = new Map(ASSETS.map((a) => [a.id, a]));

describe.each([
  ['1 km', KM],
  ['four-cell', FOUR],
  ['miniature', MINI],
])('buildInterior on the %s world', (_name, recipe: Recipe) => {
  const fn = createWorldFn(recipe);
  const layout = planLayout(recipe, fn, ASSETS);
  const building = layout.town.buildings.find((b) => b.asset === layout.town.interiorOf) as Site;
  const asset = byId.get(building.asset) as KitAsset;
  const room = buildInterior(recipe, building, ASSETS);
  const x0 = asset.footprint.min[0] + 0.4, x1 = asset.footprint.max[0] - 0.4;
  const z0 = asset.footprint.min[1] + 0.4, z1 = asset.footprint.max[1] - 0.4;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const centre: V3 = [cx, 0.1 + 1.3, cz];
  const tris: { v: [V3, V3, V3]; n: V3[] }[] = room.mesh.primitives.flatMap((p) => {
    const at = (i: number): V3 => [p.positions[i * 3], p.positions[i * 3 + 1], p.positions[i * 3 + 2]];
    const nAt = (i: number): V3 => [p.normals?.[i * 3] ?? 0, p.normals?.[i * 3 + 1] ?? 0, p.normals?.[i * 3 + 2] ?? 0];
    const out = [];
    for (let k = 0; k < p.indices.length; k += 3) {
      const [i, j, l] = [p.indices[k], p.indices[k + 1], p.indices[k + 2]];
      out.push({ v: [at(i), at(j), at(l)] as [V3, V3, V3], n: [nAt(i), nAt(j), nAt(l)] });
    }
    return out;
  });
  const blocked = (p: V3, q: V3): boolean => tris.some((t) => hits(p, q, ...t.v));

  it('builds floor, walls and ceiling inset 0.4 m, 2.6 m high, the floor 0.1 m up, with flat-colour materials', () => {
    expect(room.mesh.primitives.map((p) => p.slot).sort()).toEqual(['ceiling', 'floor', 'wall']);
    for (const p of room.mesh.primitives) {
      for (let i = 0; i < p.positions.length; i += 3) {
        expect(p.positions[i]).toBeGreaterThanOrEqual(x0 - 1e-5);
        expect(p.positions[i]).toBeLessThanOrEqual(x1 + 1e-5);
        expect(p.positions[i + 1]).toBeGreaterThanOrEqual(0.1 - 1e-5);
        expect(p.positions[i + 1]).toBeLessThanOrEqual(2.7 + 1e-5);
        expect(p.positions[i + 2]).toBeGreaterThanOrEqual(z0 - 1e-5);
        expect(p.positions[i + 2]).toBeLessThanOrEqual(z1 + 1e-5);
      }
      expect(p.normals?.length).toBe(p.positions.length);
      expect(p.uvs?.length).toBe((p.positions.length / 3) * 2);
    }
    const floor = room.mesh.primitives.find((p) => p.slot === 'floor');
    for (let i = 0; i < (floor?.positions.length ?? 0) / 3; i++) {
      expect(floor?.positions[i * 3 + 1]).toBeCloseTo(0.1, 5);
      expect(floor?.uvs?.[i * 2]).toBeCloseTo(floor?.positions[i * 3] ?? NaN, 5); // metres
      expect(floor?.uvs?.[i * 2 + 1]).toBeCloseTo(floor?.positions[i * 3 + 2] ?? NaN, 5);
    }
    for (const slot of ['floor', 'wall', 'ceiling']) {
      const m = room.materials[slot];
      expect(m.baseColor?.width).toBe(16);
      expect(m.baseColor?.height).toBe(16);
      expect(m.normal ?? m.orm ?? m.emissive).toBeUndefined();
      expect(m.wrap).toBe('repeat');
    }
  });

  it('points every face inward, normals and winding alike', () => {
    for (const t of tris) {
      const g = cross(sub(t.v[1], t.v[0]), sub(t.v[2], t.v[0]));
      const mid: V3 = [(t.v[0][0] + t.v[1][0] + t.v[2][0]) / 3, (t.v[0][1] + t.v[1][1] + t.v[2][1]) / 3, (t.v[0][2] + t.v[1][2] + t.v[2][2]) / 3];
      expect(dot(g, sub(centre, mid))).toBeGreaterThan(0);
      for (const n of t.n) expect(dot(n, g)).toBeGreaterThan(0);
    }
  });

  it('cuts one open doorway 1.0 x 2.1 m into the road-facing (+z) wall, and closes everything else', () => {
    for (let x = cx - 0.48; x <= cx + 0.48; x += 0.08) {
      for (let y = 0.15; y <= 2.15; y += 0.1) expect(blocked([x, y, z1 - 0.2], [x, y, z1 + 0.2]), `${x}, ${y}`).toBe(false);
    }
    expect(blocked([cx - 0.55, 1, z1 - 0.2], [cx - 0.55, 1, z1 + 0.2])).toBe(true);
    expect(blocked([cx + 0.55, 1, z1 - 0.2], [cx + 0.55, 1, z1 + 0.2])).toBe(true);
    expect(blocked([cx, 2.25, z1 - 0.2], [cx, 2.25, z1 + 0.2])).toBe(true);
    // From the centre, every other direction meets a face.
    for (const q of [[x0 - 1, 1.4, cz], [x1 + 1, 1.4, cz], [cx, 1.4, z0 - 1], [cx, -1, cz], [cx, 4, cz], [cx + (x1 - cx) * 0.9, 1.4, z1 + 1]] as V3[]) {
      expect(blocked(centre, q), q.join(',')).toBe(true);
    }
    // The road-facing side: the door's outside point is nearer a road than the building is.
    const roadDist = (x: number, z: number): number => Math.min(...fn.roads.flatMap((r) => r.points.map((p, i) => {
      const q = r.points[(i + 1) % r.points.length];
      const vx = q[0] - p[0], vz = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (z - p[1]) * vz) / (vx * vx + vz * vz || 1)));
      return Math.hypot(p[0] + vx * t - x, p[1] + vz * t - z);
    })));
    expect(roadDist(room.door.at[0], room.door.at[2])).toBeLessThan(roadDist(building.t[0], building.t[2]));
  });

  it('places four to eight small furniture props on the floor, inside the room, apart, clear of the doorway', () => {
    expect(room.props.length).toBeGreaterThanOrEqual(4);
    expect(room.props.length).toBeLessThanOrEqual(8);
    const rects = room.props.map((p, k) => {
      const a = byId.get(p.asset) as KitAsset;
      expect(a.kind).toBe('furniture');
      expect(a.provenance.kit).toBe('crpg-fallout');
      expect(p.entity).toBe(building.entity + 1 + k);
      expect(p.t[1]).toBeCloseTo(building.t[1] + 0.1, 6);
      const rel = yawOf(p) - yawOf(building);
      const c = Math.cos(rel), s = Math.sin(rel);
      const [lx, lz] = toLocal(building, p.t[0], p.t[2]);
      const pts = ([[a.footprint.min[0], a.footprint.min[1]], [a.footprint.max[0], a.footprint.min[1]], [a.footprint.max[0], a.footprint.max[1]], [a.footprint.min[0], a.footprint.max[1]]] as [number, number][])
        .map(([x, z]) => [lx + x * c + z * s, lz - x * s + z * c]);
      const r = { minX: Math.min(...pts.map((q) => q[0])), maxX: Math.max(...pts.map((q) => q[0])), minZ: Math.min(...pts.map((q) => q[1])), maxZ: Math.max(...pts.map((q) => q[1])) };
      expect(r.minX).toBeGreaterThanOrEqual(x0 - 1e-6);
      expect(r.maxX).toBeLessThanOrEqual(x1 + 1e-6);
      expect(r.minZ).toBeGreaterThanOrEqual(z0 - 1e-6);
      expect(r.maxZ).toBeLessThanOrEqual(z1 + 1e-6);
      // Not in front of the doorway.
      expect(r.maxX <= cx - 0.5 || r.minX >= cx + 0.5 || r.maxZ <= z1 - 0.8).toBe(true);
      return r;
    });
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i], rects[j]];
        expect(a.maxX <= b.minX + 1e-6 || b.maxX <= a.minX + 1e-6 || a.maxZ <= b.minZ + 1e-6 || b.maxZ <= a.minZ + 1e-6, `${i} - ${j}`).toBe(true);
      }
    }
  });

  it('puts the door 1 m outside the doorway on the ground and the teleport on the floor at the centre, looking in', () => {
    const [dx, dz] = toLocal(building, room.door.at[0], room.door.at[2]);
    expect(dx).toBeCloseTo(cx, 6);
    expect(dz).toBeCloseTo(z1 + 1, 6);
    expect(room.door.at[1]).toBeCloseTo(building.t[1], 6);
    const tp = room.door.teleport;
    expect(tp.id).toBe('interior');
    expect(Math.abs(tp.y - (building.t[1] + 0.1))).toBeLessThan(0.01);
    const [tx, tz] = toLocal(building, tp.x, tp.z);
    expect(tx).toBeCloseTo(cx, 6);
    expect(tz).toBeCloseTo(cz, 6);
    const look = [Math.sin(tp.yaw), Math.cos(tp.yaw)];
    const toDoor = [room.door.at[0] - tp.x, room.door.at[2] - tp.z];
    expect(look[0] * toDoor[0] + look[1] * toDoor[1]).toBeLessThan(0);
    expect(room.roomId).toMatch(/^[a-z0-9][a-z0-9-]{1,62}$/);
  });

  it('is deterministic', () => {
    const again = buildInterior(recipe, building, ASSETS);
    expect(JSON.stringify({ ...again, mesh: again.mesh.primitives.map((p) => [...p.positions]) }))
      .toBe(JSON.stringify({ ...room, mesh: room.mesh.primitives.map((p) => [...p.positions]) }));
  });
});

/*
 * Task 12 (R48): on the r2 pilot with the real kits, the room is fitted to a building it fits inside. The shell must
 * never show through a wall (shadow-threshold showed it around an open fish stall), and its doorway must sit behind
 * the building's own door.
 */
const KITS = DEFAULT_KITS_ROOT;
const KITS_PRESENT = existsSync(KITS);
describe.skipIf(!KITS_PRESENT)(`the r2 room in its host building${KITS_PRESENT ? '' : ` (skipped: the kits root ${KITS} is absent)`}`, async () => {
  const pilot = (() => {
    const r = parseRecipe(JSON.parse(readFileSync(fileURLToPath(new URL('../recipes/pilot-r2.json', import.meta.url)), 'utf8')));
    if (!r.ok) throw new Error('pilot-r2 does not parse');
    return r.value;
  })();
  const kit = KITS_PRESENT ? await loadKits(KITS, createGateLog()) : [];
  const fn = createWorldFn(pilot);
  const layout = KITS_PRESENT ? planLayout(pilot, fn, kit) : undefined;
  const plan = layout?.town.plan;

  it('is held by the first lot whose asset is a room host (walls on four sides, the door in the middle of the front)', () => {
    expect(ROOM_HOSTS).toEqual(['Country_House']);
    const first = plan!.lots.findIndex((l) => ROOM_HOSTS.includes(l.asset));
    expect(first).toBeGreaterThan(0);
    expect(plan!.interior).toBe(first);
    expect(layout!.town.interiorOf).toBe('Country_House');
  });

  it("lies inside the host's walls and under its roof, its doorway right behind the host's door", () => {
    const site = layout!.town.buildings.find((b) => b.asset === layout!.town.interiorOf)!;
    const asset = kit.find((a) => a.id === site.asset)!;
    const room = buildInterior(pilot, site, kit);
    const tris: [V3, V3, V3][] = [];
    for (const p of asset.mesh.primitives) {
      for (let i = 0; i < p.indices.length; i += 3) {
        tris.push([0, 1, 2].map((e) => [p.positions[p.indices[i + e] * 3], p.positions[p.indices[i + e] * 3 + 1], p.positions[p.indices[i + e] * 3 + 2]]) as [V3, V3, V3]);
      }
    }
    const crosses = (p: V3, q: V3): boolean => tris.some(([a, b, c]) => hits(p, q, a, b, c));
    let top = 0;
    for (const p of asset.mesh.primitives) for (let i = 1; i < p.positions.length; i += 3) top = Math.max(top, p.positions[i]);
    const verts: V3[] = room.mesh.primitives.flatMap((p) => Array.from({ length: p.positions.length / 3 }, (_, i): V3 => [p.positions[i * 3], p.positions[i * 3 + 1], p.positions[i * 3 + 2]]));
    const xs = verts.map((v) => v[0]), zs = verts.map((v) => v[2]), ys = verts.map((v) => v[1]);
    const c: V3 = [(Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2];
    for (const v of verts) {
      // From the room's middle, at the vertex's height, to the vertex (1 cm short): no wall of the host in between.
      const from: V3 = [c[0], Math.min(Math.max(v[1], 0.2), 2.5), c[2]];
      const d = Math.hypot(v[0] - from[0], v[2] - from[2]);
      const to: V3 = [v[0] - ((v[0] - from[0]) / d) * 0.01, from[1], v[2] - ((v[2] - from[2]) / d) * 0.01];
      expect(crosses(from, to), `room vertex ${v.join(', ')} is beyond a wall`).toBe(false);
      expect(v[0] > asset.footprint.min[0] && v[0] < asset.footprint.max[0] && v[2] > asset.footprint.min[1] && v[2] < asset.footprint.max[1]).toBe(true);
    }
    // A roof over every corner of the ceiling.
    const y1 = Math.max(...ys);
    for (const v of verts.filter((p) => p[1] === y1)) expect(crosses([v[0], y1 + 0.01, v[2]], [v[0], top + 1, v[2]]), `no roof over ${v.join(', ')}`).toBe(true);
    // The doorway: in the front wall (+z) on the host's door axis (x 0); from outside, the first thing on that axis is
    // the host's door, less than 0.25 m in front of the room's doorway.
    const z1 = Math.max(...zs);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 6);
    const zf = asset.footprint.max[1] + 1;
    let first = Infinity;
    for (const [a, b, cc] of tris) {
      // The nearest crossing along -z from outside, by bisection on the segment.
      if (!hits([0, 1, zf], [0, 1, z1 + 0.001], a, b, cc)) continue;
      let lo = z1 + 0.001, hi = zf;
      for (let k = 0; k < 30; k++) {
        const m = (lo + hi) / 2;
        if (hits([0, 1, zf], [0, 1, m], a, b, cc)) lo = m;
        else hi = m;
      }
      first = Math.min(first, zf - lo);
    }
    const doorAt = zf - first;
    expect(doorAt - z1).toBeGreaterThan(0);
    expect(doorAt - z1).toBeLessThan(0.25);
  });
});
