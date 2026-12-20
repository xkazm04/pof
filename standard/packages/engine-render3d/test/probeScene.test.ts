import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildProbeScene, checkCapture, createRenderWorld, decodeBatch, decodeFrame, decodeResources, encodeBatch,
  encodeFrame, encodeResources, identity, ortho, positionsOf, probeDestroyStep, translateScale,
  type Capture, type ProbeScene,
} from '../src/index.ts';
import { screenAreas } from './winding.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** Writes the fixture when POF_UPDATE_FIXTURE=1, then returns what is on disk. */
function fixture(name: string, bytes: Uint8Array): Uint8Array {
  const path = join(dir, name);
  if (process.env.POF_UPDATE_FIXTURE === '1') {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, bytes);
  }
  if (!existsSync(path)) throw new Error(`missing fixture ${name}; run with POF_UPDATE_FIXTURE=1`);
  return new Uint8Array(readFileSync(path));
}

/** Fills the rectangles from the probe table, far to near, so D shows over C. */
function paintExpected(scene: ProbeScene): Capture {
  const N = 256;
  const color = new Uint8Array(N * N * 4);
  const entityIds = new Uint32Array(N * N);
  const depth = new Float32Array(N * N).fill(1);
  for (let p = 0; p < N * N; p++) color[p * 4 + 3] = 255;
  const fill = (x0: number, x1: number, y0: number, y1: number, rgb: number[], id: number, d: number) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const p = y * N + x;
        if (d >= depth[p]) continue;
        color.set(rgb, p * 4);
        entityIds[p] = id;
        depth[p] = d;
      }
    }
  };
  fill(80, 176, 128, 224, [0, 0, 255], 103, 0.75); // C
  fill(160, 224, 32, 96, [0, 255, 0], 102, 0.5); // B
  fill(112, 144, 160, 192, [255, 255, 255], 104, 0.375); // D
  fill(32, 96, 32, 96, [255, 0, 0], 101, 0.25); // A
  for (let j = 0; j < 10; j++) {
    for (let i = 0; i < 10; i++) {
      const cx = 4.2 + 0.4 * i;
      const cy = -4.2 - 0.4 * j;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const wx = (x + 0.5) / 16 - 8;
          const wy = 8 - (y + 0.5) / 16;
          if (Math.abs(wx - cx) <= 0.1 && Math.abs(wy - cy) <= 0.1) fill(x, x + 1, y, y + 1, [0, 255, 0], 1000 + 10 * j + i, 0.125);
        }
      }
    }
  }
  return { width: N, height: N, color, entityIds, depth };
}

function flipRows(c: Capture): Capture {
  const { width: w, height: h } = c;
  const color = new Uint8Array(c.color.length);
  const entityIds = new Uint32Array(c.entityIds.length);
  const depth = new Float32Array(c.depth.length);
  for (let y = 0; y < h; y++) {
    const s = (h - 1 - y) * w;
    color.set(c.color.subarray(s * 4, (s + w) * 4), y * w * 4);
    entityIds.set(c.entityIds.subarray(s, s + w), y * w);
    depth.set(c.depth.subarray(s, s + w), y * w);
  }
  return { width: w, height: h, color, entityIds, depth };
}

describe('mat4', () => {
  it('ortho maps -near to depth 0 and -far to depth 1, and the box corners to clip -1..1', () => {
    const m = ortho(-8, 8, -8, 8, 0, 16);
    expect(m[10] * -16 + m[14]).toBeCloseTo(1, 6);
    expect(m[14]).toBeCloseTo(0, 6);
    expect(m[0]).toBeCloseTo(0.125, 6);
    const m2 = ortho(0, 4, 0, 2, 1, 5);
    expect(m2[0] * 4 + m2[12]).toBeCloseTo(1, 6);
    expect(m2[5] * 0 + m2[13]).toBeCloseTo(-1, 6);
    expect(m2[10] * -1 + m2[14]).toBeCloseTo(0, 6);
    expect(m2[10] * -5 + m2[14]).toBeCloseTo(1, 6);
  });
  it('identity and translateScale are column-major', () => {
    expect(Array.from(identity())).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(Array.from(translateScale(1, 2, 3, 4))).toEqual([4, 0, 0, 0, 0, 4, 0, 0, 0, 0, 4, 0, 1, 2, 3, 1]);
  });
});

describe('probe scene', () => {
  // The version 2 files beside these (probe-world-pwc2.bin and its two siblings) are no longer written by any encoder: the
  // kernel's Rust tests read them until the kernel is ported to boundary version 3 (the phase 3 plan's Task 13).
  it('is deterministic and matches the committed fixtures byte for byte', () => {
    const s = buildProbeScene();
    expect(new Uint8Array(encodeBatch(s.world))).toEqual(fixture('probe-world-pwc3.bin', new Uint8Array(encodeBatch(s.world))));
    expect(new Uint8Array(encodeResources(s.resources))).toEqual(fixture('probe-resources-prs3.bin', new Uint8Array(encodeResources(s.resources))));
    expect(new Uint8Array(encodeFrame(s.frame))).toEqual(fixture('probe-frame-pfr3.bin', new Uint8Array(encodeFrame(s.frame))));
    expect(s.world.create.handles.length).toBe(104);
    expect(encodeBatch(s.world).byteLength).toBe(24 + 104 * (88 + 4 + 2)); // 104 rows: 88 bytes as in version 2, a tint and a light sample
    const again = buildProbeScene();
    expect(new Uint8Array(encodeBatch(again.world))).toEqual(new Uint8Array(encodeBatch(s.world)));
  });

  it('has the exact table: entities, creation order, materials, triangles', () => {
    const s = buildProbeScene();
    const c = s.world.create;
    expect(Array.from(c.entityIds.slice(0, 5))).toEqual([101, 102, 104, 103, 1000]);
    expect(c.entityIds[103]).toBe(1099);
    expect(Array.from(c.materials.slice(0, 4))).toEqual([1, 2, 4, 3]);
    expect(new Set(c.handles).size).toBe(104);
    expect(c.boundsRadii[0]).toBe(Math.fround(4 * Math.SQRT1_2));
    const mesh = s.resources.commands[0];
    expect(mesh.op === 'createMesh' && mesh.layout).toBe('pms1');
    expect(mesh.op === 'createMesh' && mesh.lods.map((l) => Array.from(l.parts))).toEqual([[0, 6]]); // one LOD, one part
    expect(mesh.op === 'createMesh' && (mesh.lods[0].indices.length / 3) * 104).toBe(s.expectedTriangles);
    expect(mesh.op === 'createMesh' && Array.from(positionsOf(mesh))).toEqual([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
    expect(Array.from(c.parts).every((p) => p === 0)).toBe(true);
    expect(s.expectedInstances).toBe(104);
    expect(s.frame.draw?.handles.length).toBe(104);
    expect(Array.from(s.frame.draw?.lods ?? []).every((l) => l === 0)).toBe(true);
    expect(s.samples.map((x) => x.name)).toEqual(['A', 'B', 'C', 'D-over-C', 'background', 'grid-first', 'grid-last']);
  });

  it('every quad is counter-clockwise seen from the camera (front-facing), so back-face culling keeps it', () => {
    const s = buildProbeScene();
    const areas = screenAreas(s.resources, s.world, s.frame);
    expect(areas).toHaveLength(208);
    expect(areas.every((a) => a > 0)).toBe(true);
  });

  it('the fixtures decode back to the scene and the world applies', () => {
    const s = buildProbeScene();
    const w = decodeBatch(encodeBatch(s.world).slice(0));
    const r = decodeResources(encodeResources(s.resources));
    const f = decodeFrame(encodeFrame(s.frame));
    expect(w.ok && r.ok && f.ok).toBe(true);
    const world = createRenderWorld(256);
    expect(world.apply(s.world)).toEqual({ ok: true, revision: 1 });
    expect(world.view().count).toBe(104);
  });

  it('checkCapture passes a capture painted from the table and names each kind of failure', () => {
    const s = buildProbeScene();
    const good = paintExpected(s);
    expect(checkCapture(good, s.samples)).toEqual([]);
    expect(checkCapture({ ...good, width: 128 }, s.samples)[0].field).toBe('size');

    const p = 64 * 256 + 64; // sample A
    const color = good.color.slice();
    color[p * 4] = 250;
    expect(checkCapture({ ...good, color }, s.samples)).toEqual([{ sample: 'A', field: 'color', expected: '255,0,0', actual: '250,0,0' }]);
    const nearColor = good.color.slice();
    nearColor[p * 4] = 253;
    expect(checkCapture({ ...good, color: nearColor }, s.samples)).toEqual([]);
    const ids = good.entityIds.slice();
    ids[p] = 7;
    expect(checkCapture({ ...good, entityIds: ids }, s.samples)[0]).toMatchObject({ sample: 'A', field: 'entityId' });
    const depth = good.depth.slice();
    depth[p] = 0.26;
    expect(checkCapture({ ...good, depth }, s.samples)[0]).toMatchObject({ sample: 'A', field: 'depth' });
    depth[p] = 0.251;
    expect(checkCapture({ ...good, depth }, s.samples)).toEqual([]);
  });

  it('a vertically flipped capture fails by name', () => {
    const s = buildProbeScene();
    const names = checkCapture(flipRows(paintExpected(s)), s.samples).map((f) => f.sample);
    expect(names).toContain('A');
    expect(names).toContain('D-over-C');
  });

  it('the destroy step is revision 2, removes only entity 101, and turns sample A to background', () => {
    const s = buildProbeScene();
    const step = probeDestroyStep(s);
    expect(step.world.revision).toBe(2);
    expect(Array.from(step.world.destroy.handles)).toEqual([s.world.create.handles[0]]);
    const world = createRenderWorld(256);
    world.apply(s.world);
    expect(world.apply(step.world)).toEqual({ ok: true, revision: 2 });
    expect(world.view().count).toBe(103);
    const a = step.samples.find((x) => x.name === 'A');
    expect(a).toMatchObject({ color: [0, 0, 0], entityId: 0, depth: 1 });
    expect(step.samples.filter((x) => x.name !== 'A')).toEqual(s.samples.filter((x) => x.name !== 'A'));
    // A capture painted without A's rectangle passes the new samples.
    const painted = paintExpected(s);
    for (let y = 32; y < 96; y++) for (let x = 32; x < 96; x++) {
      const q = y * 256 + x;
      painted.color.set([0, 0, 0, 255], q * 4);
      painted.entityIds[q] = 0;
      painted.depth[q] = 1;
    }
    expect(checkCapture(painted, step.samples)).toEqual([]);
  });
});
