import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { InstanceRecord, RuntimeTrace } from '@pof-std/engine-stream';
import { verifyCoverage, type CoverageProblem } from '../src/coverage.ts';
import { buildWorld, correctTrace, frameOf, inputOf, RES, type Radii } from './coverageWorld.ts';

const RADII: Radii = { detailCells: 1, cellShards: 1, coarseShards: 2 };
const CAMERA = { x: 3, z: 3 };
const built = buildWorld({ cellsX: 8, cellsZ: 8, shardCells: 2, placementsPerCell: 1, roomCells: [{ x: 3, z: 4 }, { x: 7, z: 7 }] });

const fresh = (camera = CAMERA) => correctTrace(built, RADII, camera);
const rules = (p: CoverageProblem[]): string[] => [...new Set(p.map((x) => x.rule))];
const without = (t: RuntimeTrace, drop: (i: InstanceRecord) => boolean): RuntimeTrace => ({ ...t, instances: t.instances.filter((i) => !drop(i)) });
const isPlacement = (i: InstanceRecord): i is Extract<InstanceRecord, { kind: 'placement' }> => i.kind === 'placement';
const nextHandle = (t: RuntimeTrace): number => Math.max(...t.instances.map((i) => i.handle)) + 1;

describe('verifyCoverage on a hand-built 8 x 8 world of 2 x 2-cell shards, radii (1, 1, 2)', () => {
  it('a correct settled trace passes', () => {
    const { trace, lods } = fresh();
    expect(verifyCoverage(inputOf(built, RADII, trace, lods))).toEqual([]);
  });

  it('a correct trace with the camera in a grid corner passes', () => {
    for (const cam of [{ x: 0, z: 0 }, { x: 7, z: 7 }, { x: 0, z: 7 }]) {
      const { trace, lods } = fresh(cam);
      expect(verifyCoverage(inputOf(built, RADII, trace, lods))).toEqual([]);
    }
  });

  it('removing one cell-detail instance gives terrain-hole', () => {
    const { trace, lods } = fresh();
    const t = without(trace, (i) => i.kind === 'terrain' && i.level === 'cell-detail' && i.x === 3 && i.z === 3);
    const p = verifyCoverage(inputOf(built, RADII, t, lods));
    expect(rules(p)).toEqual(['terrain-hole']);
    expect(p).toHaveLength(1);
    expect(p[0]!.detail).toContain('(3, 3)');
  });

  it('a cell the catalog gives no terrain at the level the rule draws there is uncooked-terrain, not terrain-hole (a partial cook)', () => {
    const { trace, lods } = fresh();
    // Cell (3, 3) is in the detail ring: a catalog without its detail terrain cannot cover it, whatever the runtime does.
    const t = without(trace, (i) => i.kind === 'terrain' && i.level === 'cell-detail' && i.x === 3 && i.z === 3);
    const partial = structuredClone(built);
    const cell = partial.shards.flatMap((x) => x.cells).find((c) => c.x === 3 && c.z === 3)!;
    delete (cell.detail as { terrain?: unknown }).terrain;
    const p = verifyCoverage(inputOf(partial, RADII, t, lods));
    expect(p.map((x) => x.rule)).toEqual(['uncooked-terrain']);
    expect(p[0]!.detail).toContain('(3, 3)');
    // In the shard ring it is the shard's coarse terrain the rule draws: without it, each of the shard's cells is uncooked.
    const far = without(trace, (i) => i.kind === 'terrain' && i.level === 'shard' && i.x === 3 && i.z === 0);
    const noShard = structuredClone(built);
    delete (noShard.shards.find((x) => x.x === 3 && x.z === 0)!.coarse as { terrain?: unknown }).terrain;
    const q = verifyCoverage(inputOf(noShard, RADII, far, lods));
    expect([...new Set(q.map((x) => x.rule))]).toEqual(['uncooked-terrain']);
    expect(q).toHaveLength(4);
    // With the catalog whole, the same traces are holes of the runtime.
    expect(rules(verifyCoverage(inputOf(built, RADII, t, lods)))).toEqual(['terrain-hole']);
    expect(rules(verifyCoverage(inputOf(built, RADII, far, lods)))).toEqual(['terrain-hole']);
  });

  it('adding the shard instance beside its cells gives terrain-overlap', () => {
    const { trace, lods } = fresh();
    const shard = built.shards.find((s) => s.x === 1 && s.z === 1)!;
    const h = nextHandle(trace);
    trace.instances.push({ handle: h, entity: shard.coarse.terrain!.entity, kind: 'terrain', level: 'shard', x: 1, z: 1, mesh: RES.terrainMesh, part: 0, material: RES.material });
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['terrain-overlap']);
    expect(p).toHaveLength(4);
  });

  it('dropping one slot of a three-slot placement gives placement-partial', () => {
    const { trace, lods } = fresh();
    const victim = trace.instances.find((i) => isPlacement(i) && i.slots === 3 && i.slot === 1)!;
    const p = verifyCoverage(inputOf(built, RADII, without(trace, (i) => i === victim), lods));
    expect(rules(p)).toEqual(['placement-partial']);
    expect(p).toHaveLength(1);
  });

  it('a second instance of one slot gives placement-duplicate', () => {
    const { trace, lods } = fresh();
    const src = trace.instances.find((i) => isPlacement(i) && i.slots === 3 && i.slot === 2)!;
    const h = nextHandle(trace);
    trace.instances.push({ ...src, handle: h });
    lods.set(h, lods.get(src.handle)!);
    expect(rules(verifyCoverage(inputOf(built, RADII, trace, lods)))).toEqual(['placement-duplicate']);
  });

  it('a settled trace with a coarse LOD in the detail ring gives wrong-lod', () => {
    const { trace, lods } = fresh();
    for (const i of trace.instances) if (isPlacement(i) && i.cellX === 3 && i.cellZ === 3) lods.set(i.handle, 2);
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['wrong-lod']);
    expect(p).toHaveLength(1);
  });

  it('a drawn LOD past the mesh LOD count is clamped before comparing', () => {
    const { trace, lods } = fresh();
    // Cell (6, 6) is outside the detail ring in a coarse-ring shard: required lod 2 of 3; drawn 9 clamps to 2.
    for (const i of trace.instances) if (isPlacement(i) && i.cellX === 6 && i.cellZ === 6) lods.set(i.handle, 9);
    expect(verifyCoverage(inputOf(built, RADII, trace, lods))).toEqual([]);
  });

  it('the clamp uses the catalog mesh LOD count, not the record: lods 1 drawn at LOD 2 in the detail ring is wrong-lod and wrong-entity', () => {
    const { trace, lods } = fresh();
    for (const i of trace.instances) {
      if (isPlacement(i) && i.cellX === 3 && i.cellZ === 3 && i.slots === 3) {
        i.lods = 1;
        lods.set(i.handle, 2);
      }
    }
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p).sort()).toEqual(['wrong-entity', 'wrong-lod']);
    expect(p.find((x) => x.rule === 'wrong-entity')!.detail).toContain('1 lods');
  });

  it('a truthful lods: 3 drawn at LOD 2 in the detail ring gives wrong-lod alone', () => {
    const { trace, lods } = fresh();
    for (const i of trace.instances) if (isPlacement(i) && i.cellX === 3 && i.cellZ === 3 && i.slots === 3) lods.set(i.handle, 2);
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['wrong-lod']);
    expect(p).toHaveLength(1);
  });

  it('a record whose slot count disagrees with the catalog mesh gives wrong-entity', () => {
    const { trace, lods } = fresh();
    const victim = trace.instances.find((i) => isPlacement(i) && i.slots === 3)!;
    if (isPlacement(victim)) victim.slots = 4;
    expect(rules(verifyCoverage(inputOf(built, RADII, trace, lods)))).toEqual(['wrong-entity']);
  });

  describe('a catalog placement whose mesh index names no mesh', () => {
    const cellOf = (b: typeof built, x: number, z: number) => b.shards.flatMap((s) => s.cells).find((c) => c.x === x && c.z === z)!;

    it('an out-of-range index is one dependency and nothing else, even with a lying lods in the trace', () => {
      const b = structuredClone(built);
      const p = cellOf(b, 3, 3).detail.placements[0]!;
      p.mesh = 99;
      const { trace, lods } = correctTrace(b, RADII, CAMERA);
      for (const i of trace.instances) {
        if (isPlacement(i) && i.entity === p.entity) {
          i.lods = 1; // a lying record: drawn at LOD 2 would pass a clamp that trusted it
          lods.set(i.handle, 2);
        }
      }
      const out = verifyCoverage(inputOf(b, RADII, trace, lods));
      expect(out).toHaveLength(1);
      expect(out[0]!.rule).toBe('dependency');
      expect(out[0]!.detail).toContain(`entity ${p.entity} in cell (3, 3)`);
      expect(out[0]!.detail).toContain('mesh index 99 names nothing');
    });

    it('an index naming a texture is one dependency and nothing else', () => {
      const b = structuredClone(built);
      const shard = b.shards.find((s) => s.cells.some((c) => c.x === 3 && c.z === 3))!;
      shard.resources.push({
        kind: 'texture', sha256: 'f'.repeat(64), bytes: 64, codecVersion: 1, codec: 'ktx2-uastc', width: 4, height: 4,
        supercompression: 'none', channels: 'rgb', transfer: 'srgb', role: 'baseColor', gutter: 0,
        levels: [{ offset: 0, bytes: 16, sha256: 'e'.repeat(64) }],
      });
      const p = cellOf(b, 3, 3).detail.placements[0]!;
      p.mesh = shard.resources.length - 1;
      const { trace, lods } = correctTrace(b, RADII, CAMERA);
      const out = verifyCoverage(inputOf(b, RADII, trace, lods));
      expect(out).toHaveLength(1);
      expect(out[0]!.rule).toBe('dependency');
      expect(out[0]!.detail).toContain(`names a texture`);
    });

    it('is reported even when the placement has no live instance', () => {
      const b = structuredClone(built);
      // Cell (6, 6) is outside the detail ring: only its coarse entry is drawn; its detail entry is broken.
      cellOf(b, 6, 6).detail.placements[0]!.mesh = 99;
      const { trace, lods } = correctTrace(b, RADII, CAMERA);
      const out = verifyCoverage(inputOf(b, RADII, trace, lods));
      expect(rules(out)).toEqual(['dependency']);
      expect(out).toHaveLength(1);
      expect(out[0]!.detail).toContain('detail entry');
    });
  });

  it('coarse and detail entries naming different meshes: counts come from the entry the rule requires', () => {
    const b = structuredClone(built);
    // Cell (6, 6), outside the detail ring: its coarse entry is a one-slot, one-LOD mesh; its detail entry stays three-slot.
    const c = b.shards.flatMap((s) => s.cells).find((x) => x.x === 6 && x.z === 6)!;
    const p = c.coarse.placements[0]!;
    p.mesh = 2;
    p.lod = 0;
    p.materials = [0];
    const { trace, lods } = correctTrace(b, RADII, CAMERA);
    expect(trace.instances.filter((i) => i.entity === p.entity)).toHaveLength(1);
    expect(verifyCoverage(inputOf(b, RADII, trace, lods))).toEqual([]);
    expect(verifyCoverage(inputOf(b, RADII, { ...trace, settled: false }, lods))).toEqual([]);
  });

  it('a material naming a texture not in resources gives dependency', () => {
    const { trace, lods } = fresh();
    trace.resources.find((r) => r.kind === 'material')!.textures = [RES.texture, 99];
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['dependency']);
    expect(p[0]!.detail).toContain('99');
  });

  it('a mesh id not live as a mesh gives dependency', () => {
    const { trace, lods } = fresh();
    trace.resources = trace.resources.filter((r) => r.id !== RES.mesh1);
    expect(rules(verifyCoverage(inputOf(built, RADII, trace, lods)))).toEqual(['dependency']);
  });

  it('ignoredHandles: 1 gives draw-account', () => {
    const { trace, lods } = fresh();
    const input = inputOf(built, RADII, trace, lods);
    input.stats.ignoredHandles = 1;
    expect(rules(verifyCoverage(input))).toEqual(['draw-account']);
  });

  it('skipped instances, a count off by one, a missing draw list and a handle listed twice are draw-account', () => {
    const { trace, lods } = fresh();
    const a = inputOf(built, RADII, trace, lods);
    a.stats.skippedInstances = 2;
    expect(rules(verifyCoverage(a))).toEqual(['draw-account']);
    const b = inputOf(built, RADII, trace, lods);
    b.stats.instances += 1;
    expect(rules(verifyCoverage(b))).toEqual(['draw-account']);
    const c = inputOf(built, RADII, trace, lods);
    delete c.frame.draw;
    expect(rules(verifyCoverage(c))).toEqual(['draw-account']);
    const handles = trace.instances.map((i) => i.handle);
    const d = inputOf(built, RADII, trace, lods);
    d.frame = frameOf([...handles, handles[0]!], lods);
    d.stats.instances = handles.length + 1;
    expect(rules(verifyCoverage(d))).toEqual(['draw-account']);
  });

  it('a list handle that is not in the trace gives draw-account', () => {
    const { trace, lods } = fresh();
    const input = inputOf(built, RADII, trace, lods);
    input.frame = frameOf([...trace.instances.map((i) => i.handle), 9999], lods);
    input.stats.instances += 1;
    const p = verifyCoverage(input);
    expect(rules(p)).toEqual(['draw-account']);
    expect(p[0]!.detail).toContain('9999');
  });

  it('an unsettled trace may show a shard coarse while its cells load; settled, the same trace is wrong-lod', () => {
    const { trace, lods } = fresh();
    const shard = built.shards.find((s) => s.x === 1 && s.z === 1)!;
    const t = without(trace, (i) => i.kind === 'terrain' && i.level.startsWith('cell') && i.x >= 2 && i.x < 4 && i.z >= 2 && i.z < 4);
    t.instances.push({ handle: nextHandle(trace), entity: shard.coarse.terrain!.entity, kind: 'terrain', level: 'shard', x: 1, z: 1, mesh: RES.terrainMesh, part: 0, material: RES.material });
    expect(verifyCoverage(inputOf(built, RADII, { ...t, settled: false }, lods))).toEqual([]);
    const p = verifyCoverage(inputOf(built, RADII, { ...t, settled: true }, lods));
    expect(rules(p)).toEqual(['wrong-lod']);
    expect(p).toHaveLength(4);
    expect(p.find((x) => x.detail.includes('(3, 3)'))!.detail).toMatch(/cell-detail.*shard/);
  });

  it('a room placement drawn outside the detail ring when settled is wrong-lod', () => {
    const { trace, lods } = fresh();
    const room = built.shards.flatMap((s) => s.cells).find((c) => c.x === 7 && c.z === 7)!.rooms![0]!.detail.placements[0]!;
    const h = nextHandle(trace);
    trace.instances.push({ handle: h, entity: room.entity, kind: 'placement', cellX: 7, cellZ: 7, slot: 0, slots: 1, lods: 1, meshSha: 'x', mesh: RES.mesh1, part: 0, material: RES.material });
    lods.set(h, 0);
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['wrong-lod']);
    expect(p[0]!.detail).toContain('should not be drawn');
    expect(verifyCoverage(inputOf(built, RADII, { ...trace, settled: false }, lods))).toEqual([]);
  });

  it('a placement in a shard past coarseShards when settled is wrong-lod', () => {
    // Camera at (0, 0): shard (0, 0); shards with x or z = 3 are past coarseShards 2.
    const { trace, lods } = fresh({ x: 0, z: 0 });
    const cell = built.shards.flatMap((s) => s.cells).find((c) => c.x === 7 && c.z === 7)!;
    const p0 = cell.coarse.placements[0]!;
    let h = nextHandle(trace);
    for (let s = 0; s < 3; s++) {
      trace.instances.push({ handle: h, entity: p0.entity, kind: 'placement', cellX: 7, cellZ: 7, slot: s, slots: 3, lods: 3, meshSha: 'x', mesh: RES.mesh3, part: s, material: RES.material });
      lods.set(h++, 2);
    }
    const p = verifyCoverage(inputOf(built, RADII, trace, lods));
    expect(rules(p)).toEqual(['wrong-lod']);
    expect(p).toHaveLength(1);
  });

  it('a settled trace without a required placement gives placement-missing; unsettled it passes', () => {
    const { trace, lods } = fresh();
    const victim = trace.instances.find((i) => isPlacement(i) && i.cellX === 0 && i.cellZ === 0)!;
    const t = without(trace, (i) => i.entity === victim.entity);
    const p = verifyCoverage(inputOf(built, RADII, t, lods));
    expect(rules(p)).toEqual(['placement-missing']);
    expect(p).toHaveLength(1);
    expect(verifyCoverage(inputOf(built, RADII, { ...t, settled: false }, lods))).toEqual([]);
  });

  it('coarse and detail of one placement both live give placement-duplicate', () => {
    const { trace, lods } = fresh();
    let h = nextHandle(trace);
    for (const i of trace.instances.filter((x) => isPlacement(x) && x.cellX === 3 && x.cellZ === 3 && x.slots === 3)) {
      trace.instances.push({ ...i, handle: h });
      lods.set(h++, 2);
    }
    expect(rules(verifyCoverage(inputOf(built, RADII, { ...trace, settled: false }, lods)))).toEqual(['placement-duplicate']);
  });

  it('a wrong terrain entity or a placement entity foreign to its cell gives wrong-entity', () => {
    const a = fresh();
    const t = a.trace.instances.find((i) => i.kind === 'terrain' && i.level === 'shard')!;
    t.entity = 424242;
    expect(rules(verifyCoverage(inputOf(built, RADII, a.trace, a.lods)))).toEqual(['wrong-entity']);
    const b = fresh();
    // Move every slot of one placement to a neighbouring cell's coordinates.
    const first = b.trace.instances.find((i) => isPlacement(i) && i.cellX === 3 && i.cellZ === 3)!;
    for (const i of b.trace.instances) if (isPlacement(i) && i.entity === first.entity) i.cellX = 2;
    const p = verifyCoverage(inputOf(built, RADII, { ...b.trace, settled: false }, b.lods));
    expect(rules(p)).toEqual(['wrong-entity']);
  });

  it('culled: true with one slot of a three-slot placement missing from the list gives placement-partial; all three missing, no problem', () => {
    const { trace, lods } = fresh();
    const victim = trace.instances.find((i) => isPlacement(i) && i.slots === 3 && i.cellX === 3 && i.cellZ === 3)!;
    const slotsOf = trace.instances.filter((i) => i.entity === victim.entity);
    expect(slotsOf).toHaveLength(3);
    const listWithout = (drop: InstanceRecord[]) => {
      const kept = trace.instances.filter((i) => !drop.includes(i)).map((i) => i.handle);
      const input = inputOf(built, RADII, trace, lods, true);
      input.frame = frameOf(kept, lods);
      input.stats.instances = kept.length;
      return input;
    };
    const p = verifyCoverage(listWithout([slotsOf[1]!]));
    expect(rules(p)).toEqual(['placement-partial']);
    expect(p).toHaveLength(1);
    expect(p[0]!.detail).toContain(`entity ${victim.entity}`);
    expect(p[0]!.detail).toContain('slots 0, 2');
    expect(verifyCoverage(listWithout(slotsOf))).toEqual([]);
  });

  it('culled: true with half the terrain and half the placements culled whole passes; culled: false names them', () => {
    const { trace, lods } = fresh();
    const entities = [...new Set(trace.instances.map((i) => i.entity))];
    const keptEntities = new Set(entities.filter((_, k) => k % 2 === 0));
    const kept = trace.instances.filter((i) => keptEntities.has(i.entity)).map((i) => i.handle);
    expect(kept.length).toBeLessThan(trace.instances.length * 0.75);
    const input = inputOf(built, RADII, trace, lods, true);
    input.frame = frameOf(kept, lods);
    input.stats.instances = kept.length;
    expect(verifyCoverage(input)).toEqual([]);
    const strict = { ...input, culled: false };
    expect(rules(verifyCoverage(strict)).sort()).toEqual(['placement-missing', 'terrain-hole']);
  });

  it('an empty trace over the grid is one terrain-hole per cell, not a pass', () => {
    const empty: RuntimeTrace = { revision: 1, cameraCell: CAMERA, settled: false, instances: [], resources: [] };
    const p = verifyCoverage(inputOf(built, RADII, empty, new Map()));
    expect(p).toHaveLength(64);
    expect(rules(p)).toEqual(['terrain-hole']);
    const settled = verifyCoverage(inputOf(built, RADII, { ...empty, settled: true }, new Map()));
    expect(rules(settled)).toEqual(['terrain-hole', 'placement-missing']);
  });

  it('a malformed trace is reported, never thrown', () => {
    const { trace, lods } = fresh();
    trace.instances.push({ handle: trace.instances[0]!.handle, entity: 1, kind: 'terrain', level: 'root', x: 99, z: -1, mesh: 0, part: 0, material: 0 });
    trace.instances.push({ handle: 5000, entity: 1, kind: 'bogus' } as unknown as InstanceRecord);
    trace.cameraCell = { x: NaN, z: 3 };
    const input = inputOf(built, RADII, trace, lods);
    expect(() => verifyCoverage(input)).not.toThrow();
    expect(verifyCoverage(input).length).toBeGreaterThan(0);
  });

  it('problems are sorted by rule, then by detail', () => {
    const { trace, lods } = fresh();
    const t = without(trace, (i) => i.kind === 'terrain' && i.level === 'cell-detail');
    t.resources = t.resources.filter((r) => r.kind !== 'texture');
    const input = inputOf(built, RADII, t, lods);
    input.stats.ignoredHandles = 3;
    const p = verifyCoverage(input);
    const order = ['terrain-hole', 'uncooked-terrain', 'terrain-overlap', 'placement-partial', 'placement-duplicate', 'placement-missing', 'wrong-entity', 'wrong-lod', 'dependency', 'draw-account'];
    const sorted = [...p].sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule) || (a.detail < b.detail ? -1 : a.detail > b.detail ? 1 : 0));
    expect(p).toEqual(sorted);
    expect(rules(p)).toEqual(['terrain-hole', 'dependency', 'draw-account']);
  });

  it('runs in well under a second on a world the size of the 1 km trial world', () => {
    const big = buildWorld({ cellsX: 32, cellsZ: 32, shardCells: 4, placementsPerCell: 7, roomCells: [] });
    const radii = { detailCells: 2, cellShards: 1, coarseShards: 3 };
    const { trace, lods } = correctTrace(big, radii, { x: 16, z: 16 });
    const input = inputOf(big, radii, trace, lods);
    expect(trace.instances.length).toBeGreaterThan(9000);
    verifyCoverage(input);
    const t0 = performance.now();
    const p = verifyCoverage(input);
    const ms = performance.now() - t0;
    expect(p).toEqual([]);
    expect(ms).toBeLessThan(1000);
  });
});

describe('root-layer placements (ledger R19): required at every camera, whatever the shards are', () => {
  const rooted = buildWorld({ cellsX: 8, cellsZ: 8, shardCells: 2, placementsPerCell: 1, roomCells: [], rootPlacements: 1 });
  const entity = rooted.catalog.root.placements[0].entity;
  const isRoot = (i: InstanceRecord): boolean => i.kind === 'root-placement';

  it('a correct trace with the root placement passes, near it or far from it', () => {
    for (const cam of [{ x: 0, z: 0 }, { x: 3, z: 3 }, { x: 7, z: 7 }]) {
      const { trace, lods } = correctTrace(rooted, RADII, cam);
      expect(trace.instances.filter(isRoot)).toHaveLength(3);
      expect(verifyCoverage(inputOf(rooted, RADII, trace, lods))).toEqual([]);
      expect(verifyCoverage(inputOf(rooted, RADII, trace, lods, true))).toEqual([]);
    }
  });

  it('settled without the root placement gives placement-missing, at a camera whose shards draw no root piece too; unsettled it passes', () => {
    const { trace, lods } = correctTrace(rooted, RADII, { x: 0, z: 0 });
    const t = without(trace, isRoot);
    const p = verifyCoverage(inputOf(rooted, RADII, t, lods));
    expect(p).toEqual([{ rule: 'placement-missing', detail: `root placement entity ${entity} is required and has no instance` }]);
    expect(verifyCoverage(inputOf(rooted, RADII, { ...t, settled: false }, lods))).toEqual([]);
  });

  it('one slot missing is placement-partial, a slot twice placement-duplicate, a wrong lod wrong-lod', () => {
    const { trace, lods } = correctTrace(rooted, RADII, CAMERA);
    const slot1 = trace.instances.find((i) => isRoot(i) && (i as { slot: number }).slot === 1)!;
    expect(rules(verifyCoverage(inputOf(rooted, RADII, without(trace, (i) => i === slot1), lods)))).toEqual(['placement-partial']);
    const twice = { ...trace, instances: [...trace.instances, { ...slot1, handle: nextHandle(trace) }] };
    expect(rules(verifyCoverage(inputOf(rooted, RADII, twice, lods)))).toEqual(['placement-duplicate']);
    const wrongLod = new Map(lods);
    for (const i of trace.instances) if (isRoot(i)) wrongLod.set(i.handle, 1);
    expect(rules(verifyCoverage(inputOf(rooted, RADII, trace, wrongLod)))).toEqual(['wrong-lod']);
  });

  it('a root-placement record naming an entity the root layer does not place is wrong-entity', () => {
    const { trace, lods } = correctTrace(rooted, RADII, CAMERA);
    const t = { ...trace, instances: trace.instances.map((i) => (isRoot(i) ? { ...i, entity: entity + 1000 } : i)) };
    expect(rules(verifyCoverage(inputOf(rooted, RADII, t, lods)))).toEqual(['placement-missing', 'wrong-entity']);
  });

  it('live but left out of an unculled list is placement-missing; culled, it may be left out whole but not in part', () => {
    const { trace, lods } = correctTrace(rooted, RADII, CAMERA);
    const rootHandles = new Set(trace.instances.filter(isRoot).map((i) => i.handle));
    const listOf = (keep: (h: number) => boolean, culled: boolean) => {
      const handles = trace.instances.map((i) => i.handle).filter(keep);
      return { ...inputOf(rooted, RADII, trace, lods, culled), frame: frameOf(handles, lods), stats: { instances: handles.length, skippedInstances: 0, ignoredHandles: 0 } };
    };
    expect(rules(verifyCoverage(listOf((h) => !rootHandles.has(h), false)))).toEqual(['placement-missing']);
    expect(verifyCoverage(listOf((h) => !rootHandles.has(h), true))).toEqual([]);
    const oneOut = Math.min(...rootHandles);
    expect(rules(verifyCoverage(listOf((h) => h !== oneOut, true)))).toEqual(['placement-partial']);
  });

  it('its mesh and material are dependencies like any instance', () => {
    const { trace, lods } = correctTrace(rooted, RADII, CAMERA);
    const t = { ...trace, instances: trace.instances.map((i) => (isRoot(i) ? { ...i, mesh: 999 } : i)) };
    expect(rules(verifyCoverage(inputOf(rooted, RADII, t, lods)))).toEqual(['dependency']);
  });
});

describe('independence from the planner', () => {
  const src = readFileSync(fileURLToPath(new URL('../src/coverage.ts', import.meta.url)), 'utf8');
  const imports = [...src.matchAll(/^\s*import\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]/gms)].map((m) => ({ typeOnly: !!m[1], spec: m[2]! }));
  const dynamic = [...src.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it('coverage.ts imports nothing named levels or forecast', () => {
    expect(imports.length).toBeGreaterThan(0);
    for (const s of [...imports.map((i) => i.spec), ...dynamic]) expect(s).not.toMatch(/levels|forecast/);
  });

  it('coverage.ts takes only types from engine-stream, through the package entry', () => {
    const stream = imports.filter((i) => i.spec.includes('engine-stream'));
    expect(stream.length).toBeGreaterThan(0);
    for (const i of stream) {
      expect(i.spec).toBe('@pof-std/engine-stream');
      expect(i.typeOnly).toBe(true);
    }
    expect(dynamic.filter((s) => s.includes('engine-stream'))).toEqual([]);
  });

  it('coverage.ts imports no engine-world module', () => {
    for (const s of [...imports.map((i) => i.spec), ...dynamic]) expect(s).not.toMatch(/engine-world/);
  });
});
