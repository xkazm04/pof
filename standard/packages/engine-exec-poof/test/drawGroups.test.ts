/** Poof's per-instance packing of a draw plan, and the backends' matrix multiply. */
import { describe, expect, it } from 'vitest';
import { buildProbeScene, createRenderWorld, identity, planDraw, translateScale } from '@pof-std/engine-render3d';
import type { Rgba } from '@pof-std/engine-render3d';
import { INSTANCE_BYTES, mul, packInstances } from '../src/drawGroups.ts';

const COLORS = new Map<number, Rgba>([[1, [255, 0, 0, 255]], [2, [0, 255, 0, 255]], [3, [0, 0, 255, 255]], [4, [255, 255, 255, 255]]]);
const meshOf = (id: number) => (id === 1 ? { mesh: 'quad', lods: 1, parts: 1 } : undefined);
const colorOf = (id: number) => {
  const c = COLORS.get(id);
  return c && { material: c, ready: true };
};

function probeWorld() {
  const s = buildProbeScene();
  const world = createRenderWorld(256);
  expect(world.apply(s.world).ok).toBe(true);
  return { s, world };
}

describe('drawGroups', () => {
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
