/** The backend-neutral draw plan both backends draw from: rows, grouping, skip counting and the instance bytes. */
import { describe, expect, it } from 'vitest';
import { buildProbeScene, createRenderWorld, identity, probeDestroyStep, translateScale } from '@pof-std/engine-render3d';
import type { FrameRequest } from '@pof-std/engine-render3d';
import { INSTANCE_BYTES, mul, packInstances, planDraw, rowsToDraw, type Rgba } from '../src/drawGroups.ts';

const COLORS = new Map<number, Rgba>([[1, [255, 0, 0, 255]], [2, [0, 255, 0, 255]], [3, [0, 0, 255, 255]], [4, [255, 255, 255, 255]]]);
const MESHES = new Map<number, string>([[1, 'quad']]);
const meshOf = (id: number) => MESHES.get(id);
const colorOf = (id: number) => COLORS.get(id);

function probeWorld() {
  const s = buildProbeScene();
  const world = createRenderWorld(256);
  expect(world.apply(s.world).ok).toBe(true);
  return { s, world };
}

const withList = (f: FrameRequest, handles: number[]): FrameRequest =>
  ({ ...f, draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) } });

const summary = (p: ReturnType<typeof planDraw<string>>) =>
  p.groups.map((g) => ({ material: g.material, first: g.first, count: g.rows.length }));

describe('drawGroups', () => {
  it('groups the probe scene by mesh then material in first-seen order: 4 groups, 104 instances', () => {
    const { s, world } = probeWorld();
    const p = planDraw(world.view(), s.frame, meshOf, colorOf);
    expect(summary(p)).toEqual([
      { material: 1, first: 0, count: 1 },
      { material: 2, first: 1, count: 101 },
      { material: 4, first: 102, count: 1 },
      { material: 3, first: 103, count: 1 },
    ]);
    expect(p).toMatchObject({ instances: 104, skipped: 0 });
  });

  it('after the destroy step: 3 groups, the destroyed handle still in the list is ignored and not counted', () => {
    const { s, world } = probeWorld();
    expect(world.apply(probeDestroyStep(s).world).ok).toBe(true);
    const p = planDraw(world.view(), s.frame, meshOf, colorOf);
    expect(summary(p)).toEqual([
      { material: 2, first: 0, count: 101 },
      { material: 4, first: 101, count: 1 },
      { material: 3, first: 102, count: 1 },
    ]);
    expect(p).toMatchObject({ instances: 103, skipped: 0 });
  });

  it('a list naming a strict subset draws exactly that subset, in list order; no list draws every live row', () => {
    const { s, world } = probeWorld();
    const v = world.view();
    const h = s.frame.draw!.handles;
    const rows = rowsToDraw(v, withList(s.frame, [h[3], h[0], 99_999]));
    expect(Array.from(rows, (r) => v.entityIds[r])).toEqual([103, 101]); // 99_999 is not live: ignored
    const p = planDraw(v, withList(s.frame, [h[3], h[0], 99_999]), meshOf, colorOf);
    expect(p).toMatchObject({ instances: 2, skipped: 0 });
    expect(rowsToDraw(v, { ...s.frame, draw: undefined })).toHaveLength(104);
  });

  it('skips and counts an instance whose mesh or material is absent', () => {
    const { s, world } = probeWorld();
    const noMaterial4 = planDraw(world.view(), s.frame, meshOf, (id) => (id === 4 ? undefined : COLORS.get(id)));
    expect(noMaterial4).toMatchObject({ instances: 103, skipped: 1 });
    expect(noMaterial4.groups).toHaveLength(3);
    const noMesh = planDraw(world.view(), s.frame, () => undefined, colorOf);
    expect(noMesh).toMatchObject({ groups: [], instances: 0, skipped: 104 });
  });

  it('packs each instance as model matrix, entity id and colour at its group offset', () => {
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

  it('mul multiplies column-major 4x4 matrices', () => {
    const out = new Float32Array(16);
    const m = translateScale(1, 2, 3, 4);
    mul(out, identity(), m);
    expect(Array.from(out)).toEqual(Array.from(m));
    mul(out, translateScale(1, 0, 0, 1), translateScale(0, 2, 0, 3)); // translate after scale-translate
    expect([out[0], out[12], out[13]]).toEqual([3, 1, 2]);
  });
});
