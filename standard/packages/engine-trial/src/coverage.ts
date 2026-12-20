/**
 * The coverage verifier: for one frame of a streamed world, is everything that must be drawn in the draw
 * list, exactly once? It derives what must be drawn from the cooked catalog, the camera's cell and the
 * runtime's trace, and shares no code with the planner: a reference renderer that draws the planner's own
 * list cannot notice what the planner left out, so this check is written from the streaming rule in words
 * and imports only types from the runtime (`@pof-std/engine-stream`'s trace).
 *
 * The rule (Chebyshev distances; the camera's shard holds `trace.cameraCell`):
 *  - a shard within `cellShards` of the camera's shard draws its cells: cell detail terrain within
 *    `detailCells` of the camera's cell, else cell coarse;
 *  - a farther shard within `coarseShards` draws its shard coarse terrain; a shard beyond draws its root piece;
 *  - a detail-ring cell draws its placements at the detail entry's lod and its rooms' placements at theirs;
 *    any other cell of a shard within `coarseShards` draws its placements at the coarse entry's lod, no rooms;
 *    cells of farther shards draw no placements;
 *  - every placement of the catalog's root layer is drawn at its entry's lod, at every camera (ledger R19: a
 *    revision 2 world's river fallback lies under every shard state). The trace names them `root-placement`.
 *
 * Checks: (1) every grid cell is covered by exactly one live terrain instance (`terrain-hole`,
 * `terrain-overlap`; a cell with none that the loaded catalog gives no terrain at the level the rule draws there, as a
 * partial cook leaves it, is `uncooked-terrain` instead, which a caller that knows its world is a partial cook may set
 * aside); (2) every placement with a live instance has exactly one per material slot
 * (`placement-partial`, `placement-duplicate`) and belongs to its cell (`wrong-entity`); (3) when the trace
 * is settled, levels and lods equal what the rule requires (`wrong-lod`) and every required placement is
 * live (`placement-missing`); (4) every mesh, material and named texture is live (`dependency`); (5) the
 * executor's account matches the list (`draw-account`). With `culled: false` every trace instance must also
 * be in the list (a missing one is `terrain-hole` or `placement-missing`); with `culled: true` the planner's
 * frustum culling may leave instances out, but a placement is culled whole (one bounding sphere for all its
 * slots), so a placement with some slots listed and others not is `placement-partial`. Slot and LOD counts
 * come from the catalog mesh of the entry the rule requires for the cell (detail or room in the ring, coarse
 * outside), never the trace (a record that disagrees is `wrong-entity`), and a drawn LOD is clamped to that
 * mesh's last LOD before comparing, as executors clamp. A catalog placement whose mesh index names no mesh is
 * one `dependency` problem, live or not, and gets no slot or LOD judgement from the trace. An empty trace over a grid gives one `terrain-hole` per cell,
 * never a pass. A malformed trace is reported under the nearest rule; this function does not throw.
 */
import type { Catalog, CatalogShard, CellEntry, Placement, ResourceDescriptor, World } from '@pof-std/contracts';
import type { FrameRequest } from '@pof-std/engine-render3d';
import type { InstanceRecord, ResourceRecord, RuntimeTrace, TerrainLevel } from '@pof-std/engine-stream';

export type CoverageRule =
  | 'terrain-hole'
  | 'uncooked-terrain'
  | 'terrain-overlap'
  | 'placement-partial'
  | 'placement-duplicate'
  | 'placement-missing'
  | 'wrong-entity'
  | 'wrong-lod'
  | 'dependency'
  | 'draw-account';

export interface CoverageProblem {
  rule: CoverageRule;
  detail: string;
}

export interface CoverageInput {
  world: World;
  catalog: Catalog;
  shards: CatalogShard[];
  radii: { detailCells: number; cellShards: number; coarseShards: number };
  trace: RuntimeTrace;
  frame: FrameRequest;
  /** What the executor counted for this frame. */
  stats: { instances: number; skippedInstances: number; ignoredHandles: number };
  culled: boolean;
}

const RULE_ORDER: readonly CoverageRule[] = [
  'terrain-hole',
  'uncooked-terrain',
  'terrain-overlap',
  'placement-partial',
  'placement-duplicate',
  'placement-missing',
  'wrong-entity',
  'wrong-lod',
  'dependency',
  'draw-account',
];

type TerrainRecord = Extract<InstanceRecord, { kind: 'terrain' }>;
type PlacementRecord = Extract<InstanceRecord, { kind: 'placement' }>;
type RootPlacementRecord = Extract<InstanceRecord, { kind: 'root-placement' }>;

/** One catalog entry of a placement: its lod and its mesh's counts (undefined when its mesh index names no mesh). */
interface CatalogEntry {
  lod: number;
  mesh: { slots: number; lods: number } | undefined;
}

/** A placement of a cell in the catalog: its coarse entry and its detail or room entry, either may be absent. */
interface CatalogPlacement {
  coarse?: CatalogEntry;
  fine?: CatalogEntry & { room: boolean };
}

const ENTITY_SPAN = 4_294_967_296;
const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);
const cheb = (ax: number, az: number, bx: number, bz: number): number => Math.max(Math.abs(ax - bx), Math.abs(az - bz));

export function verifyCoverage(input: CoverageInput): CoverageProblem[] {
  const problems: CoverageProblem[] = [];
  const report = (rule: CoverageRule, detail: string): void => {
    problems.push({ rule, detail });
  };
  try {
    check(input, report);
  } catch (e) {
    // The checks guard every field they read; this is a last resort so a malformed input is a problem, not a throw.
    report('draw-account', `the verifier could not read the input: ${e instanceof Error ? e.message : String(e)}`);
  }
  return problems.sort(
    (a, b) => RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule) || (a.detail < b.detail ? -1 : a.detail > b.detail ? 1 : 0),
  );
}

function check(input: CoverageInput, report: (rule: CoverageRule, detail: string) => void): void {
  const { world, catalog, shards, radii, trace, frame, stats, culled } = input;
  const { cellsX, cellsZ, shardCells } = world.grid;
  const shardsX = Math.ceil(cellsX / shardCells);
  const shardsZ = Math.ceil(cellsZ / shardCells);
  const cellCount = cellsX * cellsZ;
  const inCells = (x: number, z: number): boolean => isInt(x) && isInt(z) && x >= 0 && z >= 0 && x < cellsX && z < cellsZ;
  const inShards = (x: number, z: number): boolean => isInt(x) && isInt(z) && x >= 0 && z >= 0 && x < shardsX && z < shardsZ;
  const cellName = (x: number, z: number): string => `cell (${x}, ${z})`;

  /* ---------------------------------------------------------------- catalog maps */

  const shardAt = new Map<number, CatalogShard>();
  const cellAt = new Map<number, CellEntry>();
  /** Key: cell index * 2^32 + entity. */
  const placementAt = new Map<number, CatalogPlacement>();
  /** Catalog entries whose mesh index names no mesh descriptor, by placement key: one `dependency` per placement. */
  const brokenMesh = new Map<number, { name: string; notes: string[] }>();
  for (const shard of shards) {
    if (inShards(shard.x, shard.z)) shardAt.set(shard.z * shardsX + shard.x, shard);
    for (const c of shard.cells) {
      if (!inCells(c.x, c.z)) continue;
      const ci = c.z * cellsX + c.x;
      cellAt.set(ci, c);
      const add = (p: Placement, layer: 'coarse' | 'detail' | 'room'): void => {
        const key = ci * ENTITY_SPAN + p.entity;
        const found: ResourceDescriptor | undefined = shard.resources[p.mesh];
        const mesh = found && found.kind === 'mesh' ? { slots: found.slots.length, lods: found.lods.length } : undefined;
        if (!mesh) {
          const what = found ? `a ${found.kind}` : `nothing (the shard has ${shard.resources.length} resources)`;
          const b = brokenMesh.get(key) ?? { name: `catalog placement entity ${p.entity} in ${cellName(c.x, c.z)}`, notes: [] };
          b.notes.push(`its ${layer} entry's mesh index ${p.mesh} names ${what}`);
          brokenMesh.set(key, b);
        }
        const at = placementAt.get(key) ?? {};
        if (layer === 'coarse') at.coarse ??= { lod: p.lod, mesh };
        else at.fine ??= { lod: p.lod, mesh, room: layer === 'room' };
        placementAt.set(key, at);
      };
      for (const p of c.coarse.placements) add(p, 'coarse');
      for (const p of c.detail.placements) add(p, 'detail');
      for (const room of c.rooms ?? []) for (const p of room.detail.placements) add(p, 'room');
    }
  }
  /** The root layer's placements by entity: the entry's lod and its mesh's counts. */
  const rootAt = new Map<number, CatalogEntry>();
  for (const p of catalog.root.placements) {
    const found: ResourceDescriptor | undefined = catalog.resources[p.mesh];
    const mesh = found && found.kind === 'mesh' ? { slots: found.slots.length, lods: found.lods.length } : undefined;
    if (!mesh) report('dependency', `catalog root placement entity ${p.entity}: its mesh index ${p.mesh} names ${found ? `a ${found.kind}` : `nothing (the catalog has ${catalog.resources.length} resources)`}`);
    if (!rootAt.has(p.entity)) rootAt.set(p.entity, { lod: p.lod, mesh });
  }
  // A broken catalog must not pass silently, live instances or not; the verifier makes no judgement from the
  // trace's own counts for such an entry, so this problem stands for it.
  for (const b of brokenMesh.values()) report('dependency', `${b.name}: ${b.notes.join('; ')}`);

  /* ------------------------------------------------------------ the camera rule */

  const cam = trace.cameraCell;
  const camOk = !!cam && inCells(cam.x, cam.z);
  const camSx = camOk ? Math.floor(cam.x / shardCells) : 0;
  const camSz = camOk ? Math.floor(cam.z / shardCells) : 0;
  const shardDist = (cx: number, cz: number): number => cheb(Math.floor(cx / shardCells), Math.floor(cz / shardCells), camSx, camSz);
  const inDetail = (cx: number, cz: number): boolean => camOk && cheb(cx, cz, cam.x, cam.z) <= radii.detailCells;
  /**
   * The catalog entry the rule requires for a placement of cell (cx, cz): the detail or room entry in the
   * detail ring, the coarse entry (never a room) in other cells of shards within `coarseShards`. `none`: it must
   * not be drawn. Undefined: not a placement of that cell, or no valid camera cell.
   */
  const requiredEntry = (key: number, cx: number, cz: number): CatalogEntry | 'none' | undefined => {
    const at = placementAt.get(key);
    if (!at || !camOk) return undefined;
    if (inDetail(cx, cz)) return at.fine ?? 'none';
    if (shardDist(cx, cz) > radii.coarseShards) return 'none';
    return at.coarse ?? 'none';
  };

  /* ------------------------------------------------------------- the draw list */

  const draw = frame.draw;
  const listedLod = new Map<number, number>();
  if (!draw) {
    report('draw-account', 'the frame has no locked draw list');
  } else {
    if (draw.lods.length !== draw.handles.length) {
      report('draw-account', `the draw list has ${draw.handles.length} handles but ${draw.lods.length} lods`);
    }
    for (let k = 0; k < draw.handles.length; k++) {
      const h = draw.handles[k]!;
      if (listedLod.has(h)) report('draw-account', `handle ${h} is listed more than once`);
      else listedLod.set(h, draw.lods[k] ?? 0);
    }
  }
  const listed = (h: number): boolean => !draw || listedLod.has(h);

  /* ------------------------------------------------------------- trace instances */

  const traceHandles = new Set<number>();
  const terrains: TerrainRecord[] = [];
  const placements: PlacementRecord[] = [];
  const rootPlacements: RootPlacementRecord[] = [];
  for (const inst of trace.instances) {
    if (traceHandles.has(inst.handle)) report('draw-account', `handle ${inst.handle} names two live instances in the trace`);
    traceHandles.add(inst.handle);
    if (inst.kind === 'terrain') terrains.push(inst);
    else if (inst.kind === 'placement') placements.push(inst);
    else if (inst.kind === 'root-placement') rootPlacements.push(inst);
    else report('wrong-entity', `handle ${String((inst as { handle: unknown }).handle)} has an unknown kind`);
  }
  if (draw) {
    for (const h of listedLod.keys()) if (!traceHandles.has(h)) report('draw-account', `listed handle ${h} is not a live instance in the trace`);
  }

  /* ----------------------------------------------------------- rule 1: terrain */

  const cover = new Int32Array(cellCount);
  /** Index into `terrains` of the first instance covering a cell, -1 for none. */
  const coverBy = new Int32Array(cellCount).fill(-1);
  const terrainEntity = (t: TerrainRecord): number | undefined => {
    switch (t.level) {
      case 'root':
        return inShards(t.x, t.z) ? catalog.root.terrain?.entity : undefined;
      case 'shard':
        return inShards(t.x, t.z) ? shardAt.get(t.z * shardsX + t.x)?.coarse.terrain?.entity : undefined;
      case 'cell-coarse':
        return inCells(t.x, t.z) ? cellAt.get(t.z * cellsX + t.x)?.coarse.terrain?.entity : undefined;
      case 'cell-detail':
        return inCells(t.x, t.z) ? cellAt.get(t.z * cellsX + t.x)?.detail.terrain?.entity : undefined;
      default:
        return undefined;
    }
  };
  terrains.forEach((t, k) => {
    const where = `${t.level} terrain (${t.x}, ${t.z}), handle ${t.handle}`;
    const shardLevel = t.level === 'root' || t.level === 'shard';
    const cellLevel = t.level === 'cell-coarse' || t.level === 'cell-detail';
    if (!(shardLevel ? inShards(t.x, t.z) : cellLevel && inCells(t.x, t.z))) {
      report('wrong-entity', `${where}: no such place in the grid`);
      return;
    }
    const want = terrainEntity(t);
    if (want === undefined) report('wrong-entity', `${where}: the catalog has no terrain there`);
    else if (want !== t.entity) report('wrong-entity', `${where}: entity ${t.entity}, the catalog's is ${want}`);
    if (!culled && !listed(t.handle)) {
      report('terrain-hole', `${where} is live but not in the draw list`);
      return;
    }
    const x0 = shardLevel ? t.x * shardCells : t.x;
    const z0 = shardLevel ? t.z * shardCells : t.z;
    const x1 = shardLevel ? Math.min(x0 + shardCells, cellsX) : x0 + 1;
    const z1 = shardLevel ? Math.min(z0 + shardCells, cellsZ) : z0 + 1;
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const ci = z * cellsX + x;
        cover[ci]! += 1;
        if (coverBy[ci] === -1) coverBy[ci] = k;
      }
    }
  });
  for (let ci = 0; ci < cellCount; ci++) {
    const x = ci % cellsX;
    const z = (ci - x) / cellsX;
    if (cover[ci] === 0) {
      // A cell the loaded catalog gives no terrain at the level the rule draws for it (its shard's coarse terrain in a
      // shard ring, its own coarse or detail terrain in a cell ring) cannot be covered whatever the runtime does: a partial
      // cook, such as a pilot's, not a streaming fault. The root ring always has the root's piece.
      const shard = shardAt.get(Math.floor(z / shardCells) * shardsX + Math.floor(x / shardCells));
      const cell = cellAt.get(ci);
      const sd = camOk ? shardDist(x, z) : Infinity;
      const offered = sd <= radii.cellShards ? (inDetail(x, z) ? cell?.detail.terrain : cell?.coarse.terrain) : sd <= radii.coarseShards ? shard?.coarse.terrain : catalog.root.terrain;
      const uncooked = shard !== undefined && offered === undefined;
      if (uncooked) report('uncooked-terrain', `${cellName(x, z)} has no terrain, and the catalog gives it none at the level the rule draws there`);
      else report('terrain-hole', `${cellName(x, z)} has no terrain`);
    }
    else if (cover[ci]! > 1) report('terrain-overlap', `${cellName(x, z)} has ${cover[ci]} terrain instances`);
  }

  /* -------------------------------------------------------- rule 2: placements */

  const groups = new Map<number, PlacementRecord[]>();
  for (const p of placements) {
    if (!inCells(p.cellX, p.cellZ)) {
      report('wrong-entity', `placement entity ${p.entity}, handle ${p.handle}: ${cellName(p.cellX, p.cellZ)} is outside the grid`);
      continue;
    }
    const key = (p.cellZ * cellsX + p.cellX) * ENTITY_SPAN + p.entity;
    if (!placementAt.has(key)) {
      report('wrong-entity', `placement entity ${p.entity}, handle ${p.handle}: not a placement of ${cellName(p.cellX, p.cellZ)}`);
    }
    const g = groups.get(key);
    if (g) g.push(p);
    else groups.set(key, [p]);
    if (!culled && !listed(p.handle)) {
      report('placement-missing', `placement entity ${p.entity} slot ${p.slot}, handle ${p.handle}, is live but not in the draw list`);
    }
  }
  /**
   * The catalog entry whose mesh a live placement is judged against: settled, the entry the rule requires
   * for its cell; otherwise (levels may lag) the detail/room or coarse entry whose mesh has the records'
   * slot count, else the detail/room entry. Undefined when the placement is not in the catalog.
   */
  const judgedEntry = (key: number, g: PlacementRecord[]): CatalogEntry | undefined => {
    const at = placementAt.get(key);
    if (!at) return undefined;
    const first = g[0]!;
    if (trace.settled) {
      const r = requiredEntry(key, first.cellX, first.cellZ);
      if (r && r !== 'none') return r;
    }
    const candidates = [at.fine, at.coarse].filter((e): e is CatalogEntry => e !== undefined);
    return candidates.find((e) => e.mesh?.slots === first.slots) ?? candidates[0];
  };
  for (const [key, g] of groups) {
    const first = g[0]!;
    const name = `placement entity ${first.entity} in ${cellName(first.cellX, first.cellZ)}`;
    if (culled && draw) {
      // The planner culls a placement by one sphere for all its slots, so the list holds every slot or none.
      const inList = g.filter((p) => listedLod.has(p.handle));
      if (inList.length > 0 && inList.length < g.length) {
        const listedSlots = inList.map((p) => p.slot).sort((a, b) => a - b);
        report('placement-partial', `${name}: culled in part, only slots ${listedSlots.join(', ')} of its ${g.length} live instances are in the draw list`);
      }
    }
    const entry = judgedEntry(key, g);
    // The trace's mesh counts are the runtime's belief; the catalog's are the truth the slot and LOD checks use.
    // A placement whose judged entry has no valid mesh gets no count judgement: its `dependency` problem stands.
    const mesh = entry?.mesh;
    if (entry && !mesh) continue;
    if (mesh) {
      const off = g.filter((p) => p.slots !== mesh.slots || p.lods !== mesh.lods);
      if (off.length > 0) {
        const o = off[0]!;
        report('wrong-entity', `${name}: handle ${o.handle} records ${o.slots} slots and ${o.lods} lods, the catalog mesh has ${mesh.slots} and ${mesh.lods}${off.length > 1 ? ` (${off.length} records disagree)` : ''}`);
      }
    }
    // No catalog entry (already wrong-entity): the trace's own count is all there is to check wholeness against.
    const slots = mesh ? mesh.slots : first.slots;
    if (!isInt(slots) || slots < 1) {
      report('placement-partial', `${name}: slot count ${String(slots)} is not a positive integer`);
      continue;
    }
    const seen = new Uint32Array(slots);
    for (const p of g) {
      if (isInt(p.slot) && p.slot >= 0 && p.slot < slots) seen[p.slot]! += 1;
      else report('placement-partial', `${name}: slot ${p.slot} of handle ${p.handle} is outside its ${slots} slots`);
    }
    const missing: number[] = [];
    const doubled: number[] = [];
    seen.forEach((n, s) => {
      if (n === 0) missing.push(s);
      else if (n > 1) doubled.push(s);
    });
    if (missing.length > 0) report('placement-partial', `${name}: slots ${missing.join(', ')} of ${slots} have no instance`);
    if (doubled.length > 0) report('placement-duplicate', `${name}: slots ${doubled.join(', ')} have more than one instance`);
  }

  /* ---------------------------------------------- rule 2, root layer: root placements */

  const rootGroups = new Map<number, RootPlacementRecord[]>();
  for (const p of rootPlacements) {
    if (!rootAt.has(p.entity)) report('wrong-entity', `root placement entity ${p.entity}, handle ${p.handle}: not a placement of the root layer`);
    const g = rootGroups.get(p.entity);
    if (g) g.push(p);
    else rootGroups.set(p.entity, [p]);
    if (!culled && !listed(p.handle)) {
      report('placement-missing', `root placement entity ${p.entity} slot ${p.slot}, handle ${p.handle}, is live but not in the draw list`);
    }
  }
  for (const [entity, g] of rootGroups) {
    const name = `root placement entity ${entity}`;
    if (culled && draw) {
      const inList = g.filter((p) => listedLod.has(p.handle));
      if (inList.length > 0 && inList.length < g.length) {
        report('placement-partial', `${name}: culled in part, only slots ${inList.map((p) => p.slot).sort((a, b) => a - b).join(', ')} of its ${g.length} live instances are in the draw list`);
      }
    }
    const entry = rootAt.get(entity);
    const mesh = entry?.mesh;
    if (entry && !mesh) continue;
    if (mesh) {
      const off = g.filter((p) => p.slots !== mesh.slots || p.lods !== mesh.lods);
      if (off.length > 0) report('wrong-entity', `${name}: handle ${off[0]!.handle} records ${off[0]!.slots} slots and ${off[0]!.lods} lods, the catalog mesh has ${mesh.slots} and ${mesh.lods}`);
    }
    const slots = mesh ? mesh.slots : g[0]!.slots;
    if (!isInt(slots) || slots < 1) {
      report('placement-partial', `${name}: slot count ${String(slots)} is not a positive integer`);
      continue;
    }
    const seen = new Uint32Array(slots);
    for (const p of g) {
      if (isInt(p.slot) && p.slot >= 0 && p.slot < slots) seen[p.slot]! += 1;
      else report('placement-partial', `${name}: slot ${p.slot} of handle ${p.handle} is outside its ${slots} slots`);
    }
    const missingSlots = [...seen.keys()].filter((s) => seen[s] === 0);
    const doubled = [...seen.keys()].filter((s) => seen[s]! > 1);
    if (missingSlots.length > 0) report('placement-partial', `${name}: slots ${missingSlots.join(', ')} of ${slots} have no instance`);
    if (doubled.length > 0) report('placement-duplicate', `${name}: slots ${doubled.join(', ')} have more than one instance`);
    // Settled, it is drawn at its entry's lod, clamped to the catalog mesh's last LOD as executors clamp.
    if (trace.settled && entry && mesh) {
      const wrong = new Set<number>();
      for (const p of g) {
        const drawn = listedLod.get(p.handle);
        if (drawn !== undefined && Math.min(drawn, mesh.lods - 1) !== entry.lod) wrong.add(Math.min(drawn, mesh.lods - 1));
      }
      if (wrong.size > 0) report('wrong-lod', `${name} is drawn at lod ${[...wrong].sort((a, b) => a - b).join(', ')}, the rule requires ${entry.lod}`);
    }
  }
  if (trace.settled) {
    for (const entity of rootAt.keys()) if (!rootGroups.has(entity)) report('placement-missing', `root placement entity ${entity} is required and has no instance`);
  }

  /* ------------------------------------------------- rule 3: settled levels and lods */

  if (trace.settled) {
    if (!camOk) {
      report('wrong-lod', `the camera cell (${String(cam?.x)}, ${String(cam?.z)}) is outside the grid, so no level can be checked`);
    } else {
      const requiredLevel = (cx: number, cz: number): TerrainLevel => {
        const sd = shardDist(cx, cz);
        if (sd <= radii.cellShards) return inDetail(cx, cz) ? 'cell-detail' : 'cell-coarse';
        return sd <= radii.coarseShards ? 'shard' : 'root';
      };
      for (let ci = 0; ci < cellCount; ci++) {
        if (cover[ci] !== 1) continue;
        const x = ci % cellsX;
        const z = (ci - x) / cellsX;
        const found = terrains[coverBy[ci]!]!.level;
        const want = requiredLevel(x, z);
        if (found !== want) report('wrong-lod', `${cellName(x, z)} requires ${want} terrain, found ${found}`);
      }

      for (const [key, g] of groups) {
        const first = g[0]!;
        const want = requiredEntry(key, first.cellX, first.cellZ);
        if (want === undefined) continue; // not in the catalog: already wrong-entity
        const name = `placement entity ${first.entity} in ${cellName(first.cellX, first.cellZ)}`;
        if (want === 'none') {
          report('wrong-lod', `${name} is drawn but should not be drawn at this camera`);
          continue;
        }
        // No valid catalog mesh: no LOD judgement; the entry's `dependency` problem stands for it.
        const mesh = want.mesh;
        if (!mesh) continue;
        const wrong = new Set<number>();
        for (const p of g) {
          const drawn = listedLod.get(p.handle);
          if (drawn === undefined) continue;
          const clamped = Math.min(drawn, mesh.lods - 1);
          if (clamped !== want.lod) wrong.add(clamped);
        }
        if (wrong.size > 0) report('wrong-lod', `${name} is drawn at lod ${[...wrong].sort((a, b) => a - b).join(', ')}, the rule requires ${want.lod}`);
      }
      for (const c of cellAt.values()) {
        const ci = c.z * cellsX + c.x;
        const need = (p: Placement): void => {
          const key = ci * ENTITY_SPAN + p.entity;
          const r = groups.has(key) ? undefined : requiredEntry(key, c.x, c.z);
          if (r !== undefined && r !== 'none') {
            report('placement-missing', `placement entity ${p.entity} in ${cellName(c.x, c.z)} is required and has no instance`);
          }
        };
        if (inDetail(c.x, c.z)) {
          for (const p of c.detail.placements) need(p);
          for (const room of c.rooms ?? []) for (const p of room.detail.placements) need(p);
        } else if (shardDist(c.x, c.z) <= radii.coarseShards) {
          for (const p of c.coarse.placements) need(p);
        }
      }
    }
  }

  /* -------------------------------------------------------- rule 4: dependencies */

  const resources = new Map<number, ResourceRecord>();
  for (const r of trace.resources) {
    if (resources.has(r.id)) report('dependency', `resource id ${r.id} is listed twice`);
    else resources.set(r.id, r);
  }
  /** One problem per missing (kind, id), naming the first instance that needs it and how many do. */
  const missing = new Map<string, { what: string; first: number; count: number }>();
  const need = (kind: ResourceRecord['kind'], id: number, handle: number, via: string): void => {
    const r = resources.get(id);
    if (r && r.kind === kind) return;
    const key = `${kind} ${id}`;
    const m = missing.get(key);
    if (m) m.count += 1;
    else missing.set(key, { what: `${via}${kind} ${id} is not live${r ? ` (id ${id} is a ${r.kind})` : ''}`, first: handle, count: 1 });
  };
  for (const inst of [...terrains, ...placements, ...rootPlacements]) {
    need('mesh', inst.mesh, inst.handle, '');
    need('material', inst.material, inst.handle, '');
    const mat = resources.get(inst.material);
    if (mat && mat.kind === 'material') {
      for (const tex of mat.textures ?? []) if (tex !== 0) need('texture', tex, inst.handle, `material ${inst.material} names `);
    }
  }
  for (const m of missing.values()) report('dependency', `${m.what}: needed by handle ${m.first}${m.count > 1 ? ` and ${m.count - 1} more` : ''}`);

  /* -------------------------------------------------------- rule 5: draw account */

  if (stats.skippedInstances !== 0) report('draw-account', `the executor skipped ${stats.skippedInstances} instances`);
  if (stats.ignoredHandles !== 0) report('draw-account', `the executor ignored ${stats.ignoredHandles} handles`);
  const listLength = draw ? draw.handles.length : 0;
  if (draw && stats.instances !== listLength) {
    report('draw-account', `the executor drew ${stats.instances} instances for a list of ${listLength}`);
  }
}
