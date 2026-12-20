/** Poof's per-instance packing of a draw plan, its draw ranges by LOD and part, and its material flags. */
import { describe, expect, it, vi } from 'vitest';
import {
  defaultLights, defaultTints, buildProbeScene, createRenderWorld, emptyBatch, flatMaterial, identity, maskedMaterial, ortho, planDraw, srgbToLinear, translateScale,
} from '@pof-std/engine-render3d';
import type { FrameRequest, MaterialCommand } from '@pof-std/engine-render3d';
import {
  FLAG, INSTANCE_BYTES, INSTANCE_OFFSETS, NORMAL_SPACE_CODE, drawRange, materialEntry, materialFlags, meshEntry, packInstances, packShadowInstances, poofMaterial,
  type PoofMaterial,
} from '../src/drawGroups.ts';

const COLORS = new Map<number, PoofMaterial>([1, 2, 3, 4].map((id) => {
  const c: [number, number, number, number][] = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]];
  return [id, poofMaterial(flatMaterial(id, c[id - 1]))];
}));
const quad = { layout: 'pms1' as const, lods: [{ parts: Uint32Array.of(0, 6) }] };
const meshOf = (id: number) => meshEntry(id === 1 ? quad : undefined);
const colorOf = (id: number) => materialEntry(COLORS.get(id), new Map());

function probeWorld() {
  const s = buildProbeScene();
  const world = createRenderWorld(256);
  expect(world.apply(s.world).ok).toBe(true);
  return { s, world };
}

describe('drawGroups', () => {
  it('packs each instance as model matrix, entity id and base colour at its group offset', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const p = planDraw(v, s.frame, meshOf, colorOf);
    const staging = new ArrayBuffer(128 * INSTANCE_BYTES);
    expect(packInstances(v, p, staging)).toBe(104 * INSTANCE_BYTES);
    // Instance 102 is entity 104 (material 4, white) at translate (0, -3, -6) scale 2.
    const o = 102 * INSTANCE_BYTES;
    expect(Array.from(new Float32Array(staging, o, 16))).toEqual(Array.from(translateScale(0, -3, -6, 2)));
    expect(new DataView(staging).getUint32(o + 64, true)).toBe(104);
    expect(Array.from(new Uint8Array(staging, o + 68, 4))).toEqual([255, 255, 255, 255]);
  });

  it('packs every instance exactly as the world holds it, without a typed-array view per row', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const p = planDraw(v, s.frame, meshOf, colorOf);
    const staging = new ArrayBuffer(128 * INSTANCE_BYTES);
    const views = vi.spyOn(Float32Array.prototype, 'subarray');
    try {
      packInstances(v, p, staging);
      expect(views).not.toHaveBeenCalled();
    } finally {
      views.mockRestore();
    }
    // Every row of every group: its 16 matrix floats bit for bit, its entity id, its material's colour.
    const [f32, u32, u8] = [new Float32Array(staging), new Uint32Array(staging), new Uint8Array(staging)];
    let checked = 0;
    for (const g of p.groups) {
      g.rows.forEach((r, i) => {
        const o = (g.first + i) * (INSTANCE_BYTES / 4);
        expect(Array.from(f32.subarray(o, o + 16))).toEqual(Array.from(v.transforms.subarray(r * 16, r * 16 + 16)));
        expect(u32[o + 16]).toBe(v.entityIds[r]);
        expect(Array.from(u8.subarray((o + 17) * 4, (o + 18) * 4))).toEqual([...g.material.color]);
        checked++;
      });
    }
    expect(checked).toBe(104);
  });

  it('makes no array and no object per group a frame: a second frame into the same staging buffer makes none at all, and another buffer or world is followed', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const p = planDraw(v, s.frame, meshOf, colorOf);
    const a = new ArrayBuffer(128 * INSTANCE_BYTES);
    packInstances(v, p, a);
    const want = new Uint8Array(a.slice(0));
    // The same buffer and world again: no typed-array view and no array is made (map and from are the per-group ones).
    const made = [vi.spyOn(Array.prototype, 'map'), vi.spyOn(Uint32Array, 'from'), vi.spyOn(Array.prototype, 'slice')];
    const u32 = Object.getOwnPropertyDescriptor(globalThis, 'Uint32Array')!;
    let views = 0;
    const Real = Uint32Array;
    Object.defineProperty(globalThis, 'Uint32Array', { ...u32, value: new Proxy(Real, { construct: (T, args) => (views++, Reflect.construct(T, args)) }) });
    try {
      packInstances(v, p, a);
      packShadowInstances(v, { groups: [], instances: 0 } as never, a, p.instances);
    } finally {
      Object.defineProperty(globalThis, 'Uint32Array', u32);
      for (const m of made) m.mockRestore();
    }
    for (const m of made) expect(m).not.toHaveBeenCalled();
    expect(views).toBe(0);
    expect(new Uint8Array(a)).toEqual(want);
    // Another staging buffer, then the first again, then another world: each is packed the same.
    const b = new ArrayBuffer(128 * INSTANCE_BYTES);
    packInstances(v, p, b);
    expect(new Uint8Array(b, 0, 104 * INSTANCE_BYTES)).toEqual(want.subarray(0, 104 * INSTANCE_BYTES));
    new Uint8Array(a).fill(0);
    packInstances(v, p, a);
    expect(new Uint8Array(a)).toEqual(want);
    const other = probeWorld();
    const c = new ArrayBuffer(128 * INSTANCE_BYTES);
    packInstances(other.world.view(), planDraw(other.world.view(), other.s.frame, meshOf, colorOf), c);
    expect(new Uint8Array(c)).toEqual(want);
  });

  it('draws each row\'s part at the frame\'s LOD (past the last draws the last), skips a part the mesh lacks, groups by mesh, LOD, part and material', () => {
    // Two LODs of two parts: LOD 0 parts at 0 (6 indices) and 6 (12), LOD 1 parts at 0 (3) and 3 (3).
    const mesh = { layout: 'pms1' as const, lods: [{ parts: Uint32Array.of(0, 6, 6, 12) }, { parts: Uint32Array.of(0, 3, 3, 3) }] };
    const world = createRenderWorld(16);
    const b = emptyBatch(1);
    const rows = [
      { part: 0, material: 1 }, { part: 1, material: 1 }, { part: 0, material: 1 }, { part: 1, material: 2 }, { part: 2, material: 1 }, { part: 1, material: 1 },
    ];
    b.create = {
      handles: Uint32Array.from(rows, (_, i) => i + 1),
      entityIds: Uint32Array.from(rows, (_, i) => 41 + i),
      meshes: Uint32Array.from(rows, () => 1),
      materials: Uint32Array.from(rows, (r) => r.material),
      parts: Uint32Array.from(rows, (r) => r.part),
      boundsRadii: Float32Array.from(rows, () => 1), tints: defaultTints(rows.length), lights: defaultLights(rows.length),
      transforms: Float32Array.from(rows.flatMap(() => [...identity()])),
    };
    expect(world.apply(b).ok).toBe(true);
    const f: FrameRequest = {
      frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-1, 1, -1, 1, 0, 1), viewport: { width: 8, height: 8 }, resetHistory: true,
      draw: { handles: Uint32Array.of(1, 2, 3, 4, 5, 6), lods: Uint8Array.of(0, 0, 1, 5, 0, 1) },
    };
    const plan = planDraw(world.view(), f, () => meshEntry(mesh), colorOf);
    expect([plan.instances, plan.skipped]).toEqual([5, 1]);
    const calls = plan.groups.map((g) => ({ lod: g.lod, part: g.part, material: g.materialId, rows: g.rows.length, first: g.first, ...drawRange(g.mesh, g.lod, g.part) }));
    expect(calls).toEqual([
      { lod: 0, part: 0, material: 1, rows: 1, first: 0, from: 0, count: 6 },
      { lod: 0, part: 1, material: 1, rows: 1, first: 1, from: 6, count: 12 },
      { lod: 1, part: 0, material: 1, rows: 1, first: 2, from: 0, count: 3 },
      { lod: 1, part: 1, material: 2, rows: 1, first: 3, from: 3, count: 3 },
      { lod: 1, part: 1, material: 1, rows: 1, first: 4, from: 3, count: 3 },
    ]);
    expect(meshEntry(undefined)).toBeUndefined();
  });

  it('a material naming a texture is ready only when the texture is held; the shadow plan reads its coverage and whether its base colour is held', () => {
    const named = poofMaterial({ ...flatMaterial(5, [1, 2, 3, 255]), textures: [9, 0, 0, 0, 0] });
    expect(materialEntry(named, new Map())).toEqual({ material: named, ready: false, needsTangent: false, masked: false, baseColorReady: false });
    expect(materialEntry(named, new Map([[9, {}]]))).toEqual({ material: named, ready: true, needsTangent: false, masked: false, baseColorReady: true });
    const cut = poofMaterial({ ...maskedMaterial(6, [255, 255, 255, 255], 9, 0.5), textures: [9, 4, 0, 0, 0] });
    // A masked caster needs its base colour only: the shadow pass reads no other texture.
    expect(materialEntry(cut, new Map([[9, {}]]))).toMatchObject({ ready: false, masked: true, baseColorReady: true });
    expect(materialEntry(poofMaterial(flatMaterial(7, [1, 2, 3, 255])), new Map())).toMatchObject({ masked: false, baseColorReady: false });
    expect(materialEntry(undefined, new Map())).toBeUndefined();
  });

  it('keeps the material\'s colour, textures, uv transform, wrap and tint, and flags tint, the roles it fills and which are sRGB', () => {
    const c: MaterialCommand = {
      op: 'createMaterial', id: 3, baseColor: [10, 20, 30, 255], textures: [4, 0, 6, 7, 0], uv: [2, 3, 0.5, 0.25], wrap: 'clamp', vertexColor: 'tint', normalSpace: 'none', kind: 'standard', coverage: 'opaque',
    };
    const m = poofMaterial(c);
    expect(m).toEqual({
      color: [10, 20, 30, 255], textures: [4, 0, 6, 7, 0], uv: [2, 3, 0.5, 0.25], wrap: 'clamp', tint: true, needsTangent: false,
      masked: false, alphaCutoff: 0, normalSpace: NORMAL_SPACE_CODE.none, family: 0, water: false,
    });
    // Coverage, family and normal space travel with the material; the family is its slot in a look's per-family tables.
    expect(poofMaterial({ ...c, coverage: 'masked', alphaCutoff: 0.5, family: 'stone', normalSpace: 'world' })).toMatchObject({
      masked: true, alphaCutoff: 0.5, family: 2, normalSpace: NORMAL_SPACE_CODE.world,
    });
    // A tangent-space normal texture needs the mesh's tangents: planDraw skips such a row on a terrain mesh.
    expect(poofMaterial({ ...c, normalSpace: 'tangent', textures: [4, 5, 6, 7, 0] }).needsTangent).toBe(true);
    expect(poofMaterial({ ...c, normalSpace: 'tangent' }).needsTangent).toBe(false); // no normal texture: nothing reads a tangent
    expect(meshEntry({ layout: 'terrain', lods: [{ parts: Uint32Array.of(0, 3) }] })).toMatchObject({ lods: 1, parts: 1, tangents: false });
    expect(meshEntry({ layout: 'pms1', lods: [{ parts: Uint32Array.of(0, 3) }] })).toMatchObject({ tangents: true });
    const srgb = new Map([[4, true], [6, false], [7, true]]);
    expect(materialFlags(m, (id) => srgb.get(id))).toBe(FLAG.tint | FLAG.present(0) | FLAG.present(2) | FLAG.present(3) | FLAG.srgb(0) | FLAG.srgb(3));
    expect(materialFlags(poofMaterial(flatMaterial(1, [1, 1, 1, 255])), () => true)).toBe(0);
    expect([FLAG.tint, FLAG.present(0), FLAG.present(4), FLAG.srgb(0), FLAG.srgb(4)]).toEqual([1, 2, 32, 64, 1024]);
    // The normal space in bits 11..12 and the family's slot in bits 13..16.
    const stone = poofMaterial({ ...c, textures: [0, 5, 0, 0, 0], vertexColor: 'none', normalSpace: 'tangent', family: 'painted' });
    expect(materialFlags(stone, () => false)).toBe(FLAG.present(1) | FLAG.normalSpace(2) | FLAG.family(8));
    expect([FLAG.normalSpace(3), FLAG.family(15)]).toEqual([3 << 11, 15 << 13]);
  });

  it('packs each row\'s tint as decoded floats (white exactly 1) and its tint alpha and light sample as bytes', () => {
    const { s, world } = probeWorld();
    const b = emptyBatch(2);
    // Entity 104's row gets a tint and a light sample.
    const c = s.world.create!;
    const handle = c.handles[c.entityIds.indexOf(104)];
    b.setAttributes = { handles: Uint32Array.of(handle), tints: Uint8Array.of(255, 128, 0, 200), lights: Uint8Array.of(40, 210) };
    expect(world.apply(b).ok).toBe(true);
    const v = world.view();
    const p = planDraw(v, s.frame, meshOf, colorOf);
    const staging = new ArrayBuffer(128 * INSTANCE_BYTES);
    const n = packInstances(v, p, staging) / INSTANCE_BYTES;
    const at = (i: number) => i * INSTANCE_BYTES;
    const dv = new DataView(staging);
    const i104 = Array.from({ length: n }, (_, i) => i).find((i) => dv.getUint32(at(i) + INSTANCE_OFFSETS.entity, true) === 104)!;
    expect(Array.from(new Float32Array(staging, at(i104) + INSTANCE_OFFSETS.tint, 3))).toEqual([1, Math.fround(srgbToLinear(128)), 0]);
    expect(Array.from(new Uint8Array(staging, at(i104) + INSTANCE_OFFSETS.light, 4))).toEqual([200, 40, 210, 0]);
    // A row with the default attributes: white (exactly 1, so it multiplies nothing away), opaque, full sun and sky.
    expect(Array.from(new Float32Array(staging, at(0) + INSTANCE_OFFSETS.tint, 3))).toEqual([1, 1, 1]);
    expect(Array.from(new Uint8Array(staging, at(0) + INSTANCE_OFFSETS.light, 4))).toEqual([255, 255, 255, 0]);
  });

  it('a water material is marked and ready like any other: it takes the water path in a lit frame', () => {
    const water = poofMaterial({ ...flatMaterial(6, [20, 60, 80, 255]), kind: 'water' });
    expect(water.water).toBe(true);
    expect(materialEntry(water, new Map())?.ready).toBe(true);
  });


  it('packs the shadow plan\'s casters after the colour instances: white for an opaque group, the material\'s factor for a masked one', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const handles = s.world.create!.handles;
    const masked = new Map(COLORS);
    masked.set(2, { ...COLORS.get(2)!, masked: true, alphaCutoff: 0.5, color: [10, 20, 30, 128] });
    const frame: FrameRequest = { ...s.frame, shadow: {
      viewProjection: ortho(-2, 2, -2, 2, 1, 11), mapSize: 64, texelWorld: 4 / 64, depthBias: 0, normalBias: 0, fadeStart: 0.5,
      draw: { handles: handles.slice(0, 4), lods: new Uint8Array(4), parts: new Uint16Array(4).fill(0xffff) },
    } };
    const p = planDraw(v, frame, meshOf, (id) => ({ ...materialEntry(masked.get(id), new Map())!, baseColorReady: true }));
    const shadow = p.shadow!;
    const staging = new ArrayBuffer((p.instances + shadow.instances) * INSTANCE_BYTES);
    expect(packShadowInstances(v, shadow, staging, p.instances)).toBe(shadow.instances * INSTANCE_BYTES);
    const dv = new DataView(staging);
    for (const g of shadow.groups) {
      for (const [k, r] of g.rows.entries()) {
        const at = (p.instances + g.first + k) * INSTANCE_BYTES;
        expect(dv.getUint32(at + INSTANCE_OFFSETS.entity, true)).toBe(v.entityIds[r]);
        expect(Array.from(new Uint8Array(staging, at + INSTANCE_OFFSETS.factor, 4))).toEqual(g.masked ? [10, 20, 30, 128] : [255, 255, 255, 255]);
      }
    }
    expect(shadow.groups.some((g) => g.masked) && shadow.groups.some((g) => !g.masked)).toBe(true);
  });
});
