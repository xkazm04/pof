/**
 * `buildInterior`: one walkable room for a placed building.
 *
 * The room is a mesh in the building asset's own frame (it is placed with the building's
 * transform): floor, four walls and a ceiling inset 0.4 m from the footprint, 2.6 m high, the floor
 * 0.1 m above the asset's base, every face pointing inward, normals given, UVs in metres for
 * `wrap: 'repeat'`. A doorway 1.0 m wide and 2.1 m high is cut into the wall on the building's
 * road-facing side (local +z, the side the layout turns towards the road). Slots `floor`, `wall` and
 * `ceiling` each get a 16 x 16 flat-colour base image and no other map.
 *
 * The room's box. Revision 1 (a recipe without a town plan): the footprint inset ROOM_INSET, the floor FLOOR_LIFT up,
 * ROOM_HEIGHT high. The street town (R48): fitted inside the building's own walls (`fittedRoom`), because a footprint
 * includes the eaves and an inset from it put the shell outside the walls of every kit house.
 *
 * Props: four to eight `furniture` assets whose longest side is at most 2.5 m (crpg-fallout ones
 * first), standing on the floor inside the walls, square to them, apart from each other, off the
 * doorway's approach and off the room's centre (where the teleport lands). Entities follow the
 * building's: `building.entity + 1 + k`.
 */
import type { World } from '@pof-std/contracts';
import type { RawImage, SourceMesh, SourcePrimitive } from '@pof-std/engine-cook';
import { cellAt } from '@pof-std/engine-world';
import { quatYaw, rotate, wrapAngle, yawQuat } from './geometry2d.ts';
import { assetSize, type KitAsset, type KitMaterial } from './kits/kitTypes.ts';
import type { Site } from './layout.ts';
import type { Recipe } from './recipe.ts';
import { rng } from './rng.ts';

export interface Interior {
  roomId: string;
  mesh: SourceMesh;
  materials: Record<string, KitMaterial>;
  props: Site[];
  door: { at: [number, number, number]; teleport: World['teleports'][number] };
}

export const ROOM_INSET = 0.4;
export const ROOM_HEIGHT = 2.6;
export const FLOOR_LIFT = 0.1;
export const DOOR_WIDTH = 1.0;
export const DOOR_HEIGHT = 2.1;
const PROP_MAX = 2.5;
/** How far the fitted room stands inside the walls and under the ceiling it measures. */
export const ROOM_GAP = 0.08;
const PROP_GAP = 0.1;

type V3 = [number, number, number];

function flatMaterial(r: number, g: number, b: number): KitMaterial {
  const rgba = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) rgba.set([r, g, b, 255], i * 4);
  const baseColor: RawImage = { width: 16, height: 16, rgba };
  return { baseColor, vertexColor: 'none', alpha: 'opaque', wrap: 'repeat', flipV: false };
}

/** Accumulates quads into one primitive per slot. */
function meshBuilder() {
  const parts = new Map<string, { pos: number[]; nrm: number[]; uv: number[]; idx: number[] }>();
  /** A quad whose front faces along `n`; `uv` maps a corner to metres. */
  const quad = (slot: string, corners: V3[], n: V3, uv: (p: V3) => [number, number]): void => {
    const part = parts.get(slot) ?? { pos: [], nrm: [], uv: [], idx: [] };
    parts.set(slot, part);
    const [a, b, c] = corners;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ordered = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0 ? corners : [...corners].reverse();
    const first = part.pos.length / 3;
    for (const p of ordered) {
      part.pos.push(...p);
      part.nrm.push(...n);
      part.uv.push(...uv(p));
    }
    part.idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const build = (name: string): SourceMesh => ({
    name,
    primitives: [...parts].map(([slot, p]): SourcePrimitive => ({
      slot,
      positions: new Float32Array(p.pos),
      normals: new Float32Array(p.nrm),
      uvs: new Float32Array(p.uv),
      indices: new Uint32Array(p.idx),
    })),
  });
  return { quad, build };
}

function slug(s: string): string {
  const out = `interior-${s}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/-$/, '');
  return out.slice(0, 63);
}

/** The nearest crossing of the ray o + t d (t > 0) with the mesh's triangles, or Infinity (Moller-Trumbore, both faces). */
function rayHit(mesh: SourceMesh, o: V3, d: V3): number {
  let best = Infinity;
  for (const p of mesh.primitives) {
    const v = p.positions;
    for (let i = 0; i < p.indices.length; i += 3) {
      const a = p.indices[i] * 3, b = p.indices[i + 1] * 3, c = p.indices[i + 2] * 3;
      const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2];
      const e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det;
      const sx = o[0] - v[a], sy = o[1] - v[a + 1], sz = o[2] - v[a + 2];
      const u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const w = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
      if (w < 0 || u + w > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 1e-6 && t < best) best = t;
    }
  }
  return best;
}

/**
 * The room inside a building's own walls (R48): from the footprint's centre, rays along +-x and +-z at 0.2 (a skirting
 * stands there), 0.6, 1.2, 1.8 and 2.4 m, each also 0.6 m either side of the axis, find the nearest wall on each side; rays up from nine points of
 * the floor find the ceiling. The room stands ROOM_GAP inside those, its floor FLOOR_LIFT up and at most ROOM_HEIGHT
 * high. A side no ray hits inside the footprint keeps the footprint inset (an open side has no wall to stay behind).
 */
export function fittedRoom(asset: KitAsset): { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number } {
  const f = asset.footprint;
  const cx = (f.min[0] + f.max[0]) / 2, cz = (f.min[1] + f.max[1]) / 2;
  const wall = (dx: number, dz: number, reach: number): number => {
    let near = reach - ROOM_INSET;
    for (const y of [0.2, 0.6, 1.2, 1.8, 2.4]) {
      for (const k of [-0.6, 0, 0.6]) {
        const t = rayHit(asset.mesh, [cx + Math.abs(dz) * k, y, cz + Math.abs(dx) * k], [dx, 0, dz]);
        if (t < reach) near = Math.min(near, t - ROOM_GAP);
      }
    }
    return near;
  };
  const x1 = cx + wall(1, 0, f.max[0] - cx), x0 = cx - wall(-1, 0, cx - f.min[0]);
  const z1 = cz + wall(0, 1, f.max[1] - cz), z0 = cz - wall(0, -1, cz - f.min[1]);
  let ceiling = Infinity;
  for (const a of [-0.5, 0, 0.5]) {
    for (const b of [-0.5, 0, 0.5]) ceiling = Math.min(ceiling, FLOOR_LIFT + rayHit(asset.mesh, [cx + a * (x1 - cx), FLOOR_LIFT, cz + b * (z1 - cz)], [0, 1, 0]));
  }
  return { x0, x1, z0, z1, y0: FLOOR_LIFT, y1: Math.min(FLOOR_LIFT + ROOM_HEIGHT, ceiling - ROOM_GAP) };
}

export function buildInterior(recipe: Recipe, building: Site, assets: KitAsset[]): Interior {
  const asset = assets.find((a) => a.id === building.asset);
  if (asset === undefined) throw new Error(`buildInterior: no asset ${building.asset}`);
  const box = recipe.town.plan === undefined
    ? {
      x0: asset.footprint.min[0] + ROOM_INSET, x1: asset.footprint.max[0] - ROOM_INSET,
      z0: asset.footprint.min[1] + ROOM_INSET, z1: asset.footprint.max[1] - ROOM_INSET, y0: FLOOR_LIFT, y1: FLOOR_LIFT + ROOM_HEIGHT,
    }
    : fittedRoom(asset);
  const { x0, x1, z0, z1, y0, y1 } = box;
  const yd = Math.min(FLOOR_LIFT + DOOR_HEIGHT, y1 - 0.1);
  if (x1 - x0 < DOOR_WIDTH + 0.4 || z1 - z0 < 1.5) {
    throw new Error(`buildInterior: ${asset.id} (${(x1 - x0).toFixed(2)} x ${(z1 - z0).toFixed(2)} m inside) is too small for a room`);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const dl = cx - DOOR_WIDTH / 2, dr = cx + DOOR_WIDTH / 2;

  /* -- the room */
  const m = meshBuilder();
  const flat = (p: V3): [number, number] => [p[0], p[2]];
  m.quad('floor', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, 1, 0], flat);
  m.quad('ceiling', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, -1, 0], flat);
  const alongZ = (p: V3): [number, number] => [p[2], y1 - p[1]];
  const alongX = (p: V3): [number, number] => [p[0], y1 - p[1]];
  m.quad('wall', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [1, 0, 0], alongZ);
  m.quad('wall', [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [-1, 0, 0], alongZ);
  m.quad('wall', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, 1], alongX);
  // The road-facing wall, around the doorway: left, right and the lintel.
  m.quad('wall', [[x0, y0, z1], [dl, y0, z1], [dl, y1, z1], [x0, y1, z1]], [0, 0, -1], alongX);
  m.quad('wall', [[dr, y0, z1], [x1, y0, z1], [x1, y1, z1], [dr, y1, z1]], [0, 0, -1], alongX);
  m.quad('wall', [[dl, yd, z1], [dr, yd, z1], [dr, y1, z1], [dl, y1, z1]], [0, 0, -1], alongX);
  const roomId = slug(asset.id);
  const materials: Record<string, KitMaterial> = {
    floor: flatMaterial(122, 94, 66),
    wall: flatMaterial(196, 184, 160),
    ceiling: flatMaterial(150, 138, 120),
  };

  /* -- placement in the world */
  const by = quatYaw(building.r);
  const s = building.s;
  const toWorld = (lx: number, ly: number, lz: number): V3 => {
    const [wx, wz] = rotate(lx * s, lz * s, by);
    return [building.t[0] + wx, building.t[1] + ly * s, building.t[2] + wz];
  };

  /* -- props, in the room's frame */
  const fits = (a: KitAsset): boolean => Math.max(...assetSize(a)) <= PROP_MAX;
  const furniture = assets.filter((a) => a.kind === 'furniture' && fits(a));
  const preferred = furniture.filter((a) => a.provenance.kit === 'crpg-fallout');
  const r = rng(recipe.seed, 300);
  const target = 4 + Math.floor(r() * 5);
  type Placed = { a: KitAsset; x: number; z: number; quarter: number; hx: number; hz: number };
  const placed: Placed[] = [];
  const free = (x: number, z: number, hx: number, hz: number): boolean => {
    if (x - hx < x0 + PROP_GAP || x + hx > x1 - PROP_GAP || z - hz < z0 + PROP_GAP || z + hz > z1 - PROP_GAP) return false;
    // The doorway's approach: 0.3 m either side of the opening, 1.0 m deep.
    if (x + hx > dl - 0.3 && x - hx < dr + 0.3 && z + hz > z1 - 1.0) return false;
    // The centre, where the teleport lands.
    if (x + hx > cx - 0.4 && x - hx < cx + 0.4 && z + hz > cz - 0.4 && z - hz < cz + 0.4) return false;
    return placed.every((o) => x + hx + PROP_GAP <= o.x - o.hx || x - hx - PROP_GAP >= o.x + o.hx || z + hz + PROP_GAP <= o.z - o.hz || z - hz - PROP_GAP >= o.z + o.hz);
  };
  for (const pool of [preferred, furniture]) {
    if (pool.length === 0) continue;
    for (let attempt = 0; attempt < 2000 && placed.length < target; attempt++) {
      const a = pool[Math.min(pool.length - 1, Math.floor(r() * pool.length))];
      const quarter = Math.floor(r() * 4);
      const fx = r(), fz = r();
      const w = a.footprint.max[0] - a.footprint.min[0];
      const d = a.footprint.max[1] - a.footprint.min[1];
      const [hx, hz] = quarter % 2 === 0 ? [w / 2, d / 2] : [d / 2, w / 2];
      const x = x0 + PROP_GAP + hx + fx * Math.max(0, x1 - x0 - 2 * (PROP_GAP + hx));
      const z = z0 + PROP_GAP + hz + fz * Math.max(0, z1 - z0 - 2 * (PROP_GAP + hz));
      if (free(x, z, hx, hz)) placed.push({ a, x, z, quarter, hx, hz });
    }
    if (placed.length >= 4) break;
  }
  if (placed.length < 4) throw new Error(`buildInterior: only ${placed.length} props fit in ${asset.id}, at least 4 are needed`);

  const g = recipe.grid;
  const props: Site[] = placed.map((p, k) => {
    const t = toWorld(p.x, y0, p.z);
    const cell = cellAt(g, t[0], t[2]);
    if (cell === undefined) throw new Error(`buildInterior: a prop at ${t[0]}, ${t[2]} is outside the grid`);
    return { entity: building.entity + 1 + k, asset: p.a.id, t, r: yawQuat(wrapAngle(by + (p.quarter * Math.PI) / 2)), s: 1, cell };
  });

  /* -- the door and the teleport */
  const at = toWorld(cx, 0, z1 + 1);
  const centre = toWorld(cx, y0, cz);
  return {
    roomId,
    mesh: m.build(roomId),
    materials,
    props,
    door: {
      at: [at[0], building.t[1], at[2]],
      // Looking away from the doorway: local -z.
      teleport: { id: 'interior', x: centre[0], y: centre[1], z: centre[2], yaw: wrapAngle(by + Math.PI) },
    },
  };
}
