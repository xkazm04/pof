/**
 * CPU reference captures of a cooked world (Task 11). A reference is the CPU executor's capture of the frame the
 * stream runtime plans after it settles at a pose, run in Node with the world's folder as the `ChunkSource`. Phase 2's
 * exit check compares every GPU executor's capture of the same pose with it (`compare.ts`).
 *
 * The run (rulings 1 and 2): textures decode with `fakeCodec()`, because the reference never reads a texel and ids
 * and depth do not depend on texels; meshes and heightfields decode for real. Target `bc7` (block-aligned texture
 * levels), a ledger of 800 MiB with 64 MiB headroom, the CPU retention, the executor's default capacity. After each
 * settle the runtime's camera cell must be the pose's, and `verifyCoverage` of the culled frame, over shards this file
 * loads from disk on its own (never the runtime's), must find nothing; a reference capture must have no terrain hole
 * (`terrainHoles`, ruling R24: enclosed background bordered only by terrain). Any of these failing throws, naming the
 * pose. Each entry records its `holes` (all enclosed background, for information) and its `terrainEntities`, the ids
 * of every terrain instance live at that pose, which a comparison needs to find terrain holes in another capture.
 *
 * Files (ruling 5), an interface the browser harness reads through its reference service:
 * `<worldDir>/.refs/<policy id>/<id>.bin` holds the capture's entity ids (u32 little-endian, row 0 first) followed by
 * its depth (f32 little-endian), and `index.json` the `ReferenceIndex`. A run is written into a sibling temporary
 * folder renamed into place at the end, so a run that fails leaves the previous references whole, and the same command
 * on the same world writes the same bytes. `drawHash` is the sha256 of the frame's
 * draw list as (entity id u32, LOD u32) little-endian pairs in list order; handles are not part of it.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCatalog, parseCatalogShard, parseWorld, type Catalog, type CatalogShard, type World } from '@pof-std/contracts';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import type { Capture, Executor, FrameRequest, TextureTarget } from '@pof-std/engine-render3d';
import {
  chunkError, createDecodeService, createMemoryLedger, createWorldRuntime, fakeCodec, type CameraPose, type ChunkSource, type DecodeService, type LedgerCounters,
  type MemoryLedger, type RuntimeTrace, type WorldRuntime,
} from '@pof-std/engine-stream';
import { catalogShardMismatch, cellAt, decodePhf1, groundHeightAt, shardCounts, type Heightfield, type LevelPolicy } from '@pof-std/engine-world';
import { holes, terrainHoleComponents } from './compare.ts';
import { drawListBytes, encodeReference } from './referenceFormat.ts';
import { verifyCoverage } from './coverage.ts';
import { pilotViews, resolveReviewViews, type AnchorPose, type ReviewSet } from './reviewSet.ts';
import { REFERENCE_SIZE, VIEW_IDS, outdoorViews, routePoses, type NamedView } from './views.ts';

export const REFERENCE_LEDGER = { ceilingBytes: 838_860_800, headroomBytes: 67_108_864 } as const;
const CPU_RETENTION = { gpu: false, meshCpu: true, textureCpu: true };
/** Ticks of our own loop before `settle(1)` is asked to say what is still pending. */
const TICK_CAP = 50_000;

export interface ReferenceEntry {
  id: string;
  /** The file name inside `.refs/<policy id>/`. */
  file: string;
  sha256: string;
  pose: CameraPose;
  cameraCell: { x: number; z: number };
  submitted: { instances: number; triangles: number };
  resident: { instances: number; triangles: number };
  drawHash: string;
  /** Enclosed background pixels: information, not a condition. */
  holes: number;
  /** Entity ids of every terrain instance live at this pose, sorted, without duplicates. */
  terrainEntities: number[];
  /** A partial cook's reference only (`isPartialCook`): its terrain-hole pixels, which the cook leaves and a complete cook's reference may not have. */
  terrainHoles?: number;
}

export interface ReferenceIndex {
  catalogSha256: string; policy: string; size: { width: number; height: number };
  /**
   * Whether the world is a partial cook (`isPartialCook`, decided from the catalog, never by the caller): only then may an
   * entry carry terrain-hole pixels. Absent in an index written before it was recorded.
   */
  partial?: boolean;
  entries: ReferenceEntry[];
}

/** What one settle and capture cost and met, for the command line and the report; never written to the index. */
export interface ReferenceObservation {
  id: string;
  /** Ticks this settle took. */
  ticks: number;
  settleMs: number;
  captureMs: number;
  /** Every distinct problem the runtime reported during this settle, with how many ticks reported it. */
  problems: { text: string; ticks: number }[];
  ledgerPeak: number;
  ledgerTotal: number;
  counters: LedgerCounters;
  resident: { instances: number; triangles: number };
  submitted: { instances: number; triangles: number };
  handles: { pool: number; live: number };
  /** Cells the coverage verifier found uncovered because the catalog gives them no terrain below the root (a partial cook), when the run sets them aside. */
  uncookedCells?: number;
}

export { encodeReference, readReference } from './referenceFormat.ts';

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }, what: string): T {
  if (!r.ok) throw new Error(`${what} does not parse: ${JSON.stringify(r.issues).slice(0, 400)}`);
  return r.value;
}

/** Blobs from `<worldDir>/blobs/<sha256[0..2]>/<sha256>`, a whole blob verified by its sha256, a range level by level, as the host page does. */
export function diskChunks(worldDir: string): ChunkSource {
  const path = (sha: string): string => join(worldDir, 'blobs', sha.slice(0, 2), sha);
  return {
    async get(sha, range) {
      if (!/^[0-9a-f]{64}$/.test(sha)) throw chunkError('missing', `${sha} is not a blob name`);
      if (range === undefined) {
        let bytes: Uint8Array;
        try {
          bytes = new Uint8Array(await readFile(path(sha)));
        } catch (e) {
          throw chunkError('missing', `${sha}: ${message(e)}`);
        }
        const got = sha256(bytes);
        if (got !== sha) throw chunkError('hash', `${sha}: the blob hashes to ${got}`);
        return bytes;
      }
      let f;
      try {
        f = await open(path(sha), 'r');
      } catch (e) {
        throw chunkError('missing', `${sha}: ${message(e)}`);
      }
      try {
        const bytes = new Uint8Array(range.bytes);
        const { bytesRead } = await f.read(bytes, 0, range.bytes, range.offset);
        if (bytesRead !== range.bytes) throw chunkError('range', `${sha}: asked for ${range.bytes} bytes at ${range.offset}, read ${bytesRead}`);
        for (const l of range.levels) {
          if (l.offset < range.offset || l.offset + l.bytes > range.offset + range.bytes) throw chunkError('range', `${sha}: level at ${l.offset} lies outside the range`);
          const got = sha256(bytes.subarray(l.offset - range.offset, l.offset - range.offset + l.bytes));
          if (got !== l.sha256) throw chunkError('hash', `${sha}: the level at ${l.offset} hashes to ${got}, not ${l.sha256}`);
        }
        return bytes;
      } finally {
        await f.close();
      }
    },
  };
}

export interface ReferenceWorld {
  dir: string;
  world: World;
  catalog: Catalog;
  catalogSha256: string;
  chunks: ChunkSource;
  /** A fresh loader of catalog shards from disk, each file verified by the catalog's sha256 and cached by this loader only. */
  shardLoader(): { load(sx: number, sz: number): Promise<CatalogShard> };
}

/** Reads `world.json` and the catalog; refuses a catalog that does not hash to `world.json`'s `catalog.sha256`. */
export async function openReferenceWorld(dir: string): Promise<ReferenceWorld> {
  const world = ok(parseWorld(JSON.parse(await readFile(join(dir, 'world.json'), 'utf8'))), `${dir}/world.json`);
  const catalogBytes = new Uint8Array(await readFile(join(dir, world.catalog.path)));
  const catalogSha256 = sha256(catalogBytes);
  if (catalogSha256 !== world.catalog.sha256) {
    throw new Error(`the catalog ${world.catalog.path} hashes to ${catalogSha256}, but world.json records ${world.catalog.sha256}: refusing a world that is not the one it says`);
  }
  const catalog = ok(parseCatalog(JSON.parse(new TextDecoder().decode(catalogBytes))), `${dir}/${world.catalog.path}`);
  const shardLoader = () => {
    const cache = new Map<string, Promise<CatalogShard>>();
    return {
      load(sx: number, sz: number): Promise<CatalogShard> {
        const key = `${sx},${sz}`;
        let p = cache.get(key);
        if (!p) {
          p = (async () => {
            const entry = catalog.shards.find((s) => s.x === sx && s.z === sz);
            if (!entry) throw new Error(`the catalog names no shard (${sx}, ${sz})`);
            const bytes = new Uint8Array(await readFile(join(dir, entry.path)));
            const got = sha256(bytes);
            if (got !== entry.sha256) throw new Error(`shard ${entry.path} hashes to ${got}, the catalog says ${entry.sha256}`);
            const shard = ok(parseCatalogShard(JSON.parse(new TextDecoder().decode(bytes))), entry.path);
            const mixed = catalogShardMismatch(catalog, world.catalog.path, shard, entry.path);
            if (mixed !== undefined) throw new Error(mixed);
            return shard;
          })();
          cache.set(key, p);
        }
        return p;
      },
    };
  };
  return { dir, world, catalog, catalogSha256, chunks: diskChunks(dir), shardLoader };
}

/**
 * Runs `poses(ground)` twice: once with a ground that records the cells it is asked about, then, with those cells'
 * sim heightfields loaded, with the real ground (`groundHeightAt` from the cell's first sample).
 */
export async function withGround<T>(w: ReferenceWorld, poses: (ground: (x: number, z: number) => number) => T): Promise<T> {
  const g = w.world.grid;
  const cellOf = (x: number, z: number) => ({
    x: Math.min(g.cellsX - 1, Math.max(0, Math.floor((x - g.originX) / g.cellSize))),
    z: Math.min(g.cellsZ - 1, Math.max(0, Math.floor((z - g.originZ) / g.cellSize))),
  });
  const wanted = new Map<string, { x: number; z: number }>();
  poses((x, z) => {
    const c = cellOf(x, z);
    wanted.set(`${c.x},${c.z}`, c);
    return 0;
  });
  const shards = w.shardLoader();
  const fields = new Map<string, Heightfield>();
  for (const [key, c] of wanted) {
    const shard = await shards.load(Math.floor(c.x / g.shardCells), Math.floor(c.z / g.shardCells));
    const cell = shard.cells.find((e) => e.x === c.x && e.z === c.z);
    if (!cell) throw new Error(`shard (${shard.x}, ${shard.z}) has no cell (${c.x}, ${c.z})`);
    const h = decodePhf1(await w.chunks.get(shard.resources[cell.sim.heightfield].sha256));
    if (!h.ok) throw new Error(`the sim heightfield of cell (${c.x}, ${c.z}): ${h.reason}: ${h.detail}`);
    fields.set(key, h.value);
  }
  return poses((x, z) => {
    const c = cellOf(x, z);
    const h = fields.get(`${c.x},${c.z}`);
    if (!h) throw new Error(`ground: cell (${c.x}, ${c.z}) was not asked for on the first pass`);
    return groundHeightAt(h, x - (g.originX + c.x * g.cellSize), z - (g.originZ + c.z * g.cellSize));
  });
}

export interface ReferenceShot {
  capture: Capture;
  frame: FrameRequest;
  trace: RuntimeTrace;
  observation: ReferenceObservation;
}

export interface ReferenceRig {
  runtime: WorldRuntime;
  executor: Executor;
  ledger: MemoryLedger;
  /** Moves the camera, settles, checks the camera cell and coverage, and captures the culled frame; throws naming `id` on any failure. Holes are counted, not judged. */
  shoot(id: string, pose: CameraPose): Promise<ReferenceShot>;
  close(): Promise<void>;
}

/** One runtime over the world with the reference settings; the camera moves from shot to shot as in a traversal. */
/**
 * `partialCook`: the world is a partial cook (a pilot): the coverage verifier's `uncooked-terrain` cells, which the
 * catalog gives no terrain below the root, are counted in the observation instead of failing the shot; every other
 * problem still fails it.
 */
export async function referenceRig(w: ReferenceWorld, policy: LevelPolicy, target: TextureTarget, partialCook = false): Promise<ReferenceRig> {
  const executor = createCpuExecutor();
  const init = await executor.init({ api: 'cpu', width: REFERENCE_SIZE.width, height: REFERENCE_SIZE.height });
  if (!init.ok) throw new Error(`the cpu executor did not initialise: ${init.detail}`);
  const ledger = createMemoryLedger(REFERENCE_LEDGER);
  const decode: DecodeService = createDecodeService(fakeCodec());
  const runtime = createWorldRuntime({
    world: w.world, catalog: w.catalog, shards: w.shardLoader(), chunks: w.chunks, decode, executor, target, policy, ledger, retention: CPU_RETENTION,
  });
  const verifierShards = w.shardLoader();
  const n = shardCounts(w.world.grid);
  const coverageShards = (cell: { x: number; z: number }): Promise<CatalogShard[]> => {
    const cx = Math.floor(cell.x / w.world.grid.shardCells);
    const cz = Math.floor(cell.z / w.world.grid.shardCells);
    const r = policy.coarseRadiusShards;
    const all: Promise<CatalogShard>[] = [];
    for (let sz = Math.max(0, cz - r); sz <= Math.min(n.z - 1, cz + r); sz++) {
      for (let sx = Math.max(0, cx - r); sx <= Math.min(n.x - 1, cx + r); sx++) all.push(verifierShards.load(sx, sz));
    }
    return Promise.all(all);
  };

  async function settle(id: string): Promise<{ ticks: number; problems: Map<string, number> }> {
    const problems = new Map<string, number>();
    for (let i = 1; ; i++) {
      const r = await runtime.tick();
      for (const p of r.problems) problems.set(p, (problems.get(p) ?? 0) + 1);
      if (r.settled) return { ticks: i, problems };
      if (i >= TICK_CAP) {
        try {
          await runtime.settle(1);
          return { ticks: i + 1, problems };
        } catch (e) {
          throw new Error(`${id}: the runtime did not settle after ${i} ticks: ${message(e)}`);
        }
      }
    }
  }

  return {
    runtime, executor, ledger,
    async shoot(id, pose) {
      const t0 = performance.now();
      runtime.setCamera(pose);
      const s = await settle(id);
      const settleMs = performance.now() - t0;
      const trace = runtime.trace();
      const want = cellAt(w.world.grid, pose.x, pose.z);
      if (!want) throw new Error(`${id}: the pose (${pose.x}, ${pose.z}) lies outside the grid`);
      if (trace.cameraCell.x !== want.x || trace.cameraCell.z !== want.z) {
        throw new Error(`${id}: the runtime's camera cell is (${trace.cameraCell.x}, ${trace.cameraCell.z}), the pose's is (${want.x}, ${want.z})`);
      }
      const t1 = performance.now();
      const frame = runtime.frame(REFERENCE_SIZE, { cull: true });
      const capture = await executor.capture(frame);
      const captureMs = performance.now() - t1;
      const es = executor.stats();
      const found = verifyCoverage({
        world: w.world, catalog: w.catalog, shards: await coverageShards(trace.cameraCell), trace, frame, culled: true,
        radii: { detailCells: policy.detailRadiusCells, cellShards: policy.cellRadiusShards, coarseShards: policy.coarseRadiusShards },
        stats: { instances: es.instances, skippedInstances: es.skippedInstances, ignoredHandles: es.ignoredHandles },
      });
      const problems = partialCook ? found.filter((p) => p.rule !== 'uncooked-terrain') : found;
      const uncookedCells = found.length - problems.length;
      if (problems.length > 0) {
        throw new Error(`${id}: coverage found ${problems.length} problems: ${problems.slice(0, 5).map((p) => `${p.rule}: ${p.detail}`).join('; ')}`);
      }
      const st = runtime.stats();
      return {
        capture, frame, trace,
        observation: {
          id, ticks: s.ticks, settleMs, captureMs, problems: [...s.problems].map(([text, ticks]) => ({ text, ticks })),
          ledgerPeak: ledger.peak(), ledgerTotal: ledger.total(), counters: ledger.counters(),
          resident: { ...st.resident }, submitted: { instances: st.submitted.instances, triangles: st.submitted.triangles }, handles: { ...st.handles },
          ...(partialCook ? { uncookedCells } : {}),
        },
      };
    },
    async close() {
      try {
        await runtime.releaseAll();
      } finally {
        executor.destroy();
        decode.close();
      }
    },
  };
}

/** sha256 of the draw list as (entity id, LOD) u32 little-endian pairs in list order (`drawListBytes`). */
export function drawHash(frame: FrameRequest, trace: RuntimeTrace): string {
  return sha256(drawListBytes(frame, trace));
}

/** The entity ids of every live terrain instance, sorted, without duplicates. */
export function terrainEntitiesOf(trace: RuntimeTrace): number[] {
  return [...new Set(trace.instances.filter((i) => i.kind === 'terrain').map((i) => i.entity))].sort((a, b) => a - b);
}

/** Views first in their order, then everything else by id (`route-000` ..). */
function entryOrder(a: ReferenceEntry, b: ReferenceEntry): number {
  const ia = VIEW_IDS.indexOf(a.id);
  const ib = VIEW_IDS.indexOf(b.id);
  if (ia >= 0 || ib >= 0) return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Whether the world is a partial cook (a pilot, R10): some grid cell has no cooked terrain. That is the catalog's root
 * without terrain, a shard the catalog does not name, a shard without its coarse terrain, or a cell the shard does not
 * hold or holds without its coarse or its detail terrain. Read from the catalog and every shard, so no caller can mark a
 * complete cook partial and have its references keep the cracks R24 refuses.
 */
export async function isPartialCook(w: ReferenceWorld): Promise<boolean> {
  if (w.catalog.root.terrain === undefined) return true;
  const g = w.world.grid;
  const n = shardCounts(g);
  const shards = w.shardLoader();
  for (let sz = 0; sz < n.z; sz++) {
    for (let sx = 0; sx < n.x; sx++) {
      if (!w.catalog.shards.some((e) => e.x === sx && e.z === sz)) return true;
      const shard = await shards.load(sx, sz);
      if (shard.coarse.terrain === undefined) return true;
      for (let z = sz * g.shardCells; z < Math.min((sz + 1) * g.shardCells, g.cellsZ); z++) {
        for (let x = sx * g.shardCells; x < Math.min((sx + 1) * g.shardCells, g.cellsX); x++) {
          const cell = shard.cells.find((c) => c.x === x && c.z === z);
          if (cell === undefined || cell.coarse.terrain === undefined || cell.detail.terrain === undefined) return true;
        }
      }
    }
  }
  return false;
}

/** The poses a `what` names: the twelve views, or route poses 0..transitions of `rural-fast`. */
export async function referencePoses(w: ReferenceWorld, what: 'views' | 'route', transitions = 100): Promise<NamedView[]> {
  if (what === 'views') return withGround(w, (ground) => outdoorViews(w.world, ground));
  const poses = await withGround(w, (ground) => routePoses(w.world, 'rural-fast', ground));
  return poses.slice(0, transitions + 1).map((p) => ({ id: `route-${String(p.transition).padStart(3, '0')}`, pose: p.pose }));
}

/**
 * The poses of the review set's pilot views (`pilotViews`: every anchor of the view is one a pilot cook holds) in this
 * world, each resolved through `resolveReviewView` against the world's teleports and cooked ground, in the set's order;
 * a view that does not resolve here is answered in `failed` with why. Phase 3's geometry check on the pilot world
 * (ledger R10 and R11) references these.
 */
export async function reviewPoses(w: ReferenceWorld, set: ReviewSet): Promise<{ resolved: NamedView[]; failed: { id: string; reason: string }[] }> {
  const anchors = new Map<string, AnchorPose>(w.world.teleports.map((t) => [t.id, { x: t.x, y: t.y, z: t.z, yaw: t.yaw }]));
  return withGround(w, (ground) => resolveReviewViews(set, anchors, ground, pilotViews(set).map((v) => v.id)));
}

/** The cooked trial world's folder: `${POOF_TRIAL_WORLD_DIR ?? 'C:/Users/kazda/kiro/poof-trial-world'}/trial-1km`. */
export function worldDirFromEnv(): string {
  return join(process.env.POOF_TRIAL_WORLD_DIR || 'C:/Users/kazda/kiro/poof-trial-world', 'trial-1km');
}

/**
 * Writes the references of `what` (the twelve views, the route, or the review set's pilot views) under
 * `<worldDir>/.refs/<policy id>/` and merges them into its `index.json`
 * (entries of the other kind are kept when the index is for the same catalog, policy and size). `route` walks the
 * poses in order with one runtime; `views` uses one runtime and teleports between views. Resolves the index written.
 *
 * A run never leaves new files beside an old index: it writes into a sibling folder `<policy id>.tmp-<pid>` (the kept
 * entries' files copied in, the new ones written, then the index), and only when every pose has passed renames the
 * old folder aside, renames the new one into place and removes the old. A run that throws removes its temporary
 * folder and leaves the previous references as they were.
 *
 * Whether the world is a partial cook is decided from it (`isPartialCook`) and recorded in the index as `partial`: only
 * then are uncooked cells and terrain-hole pixels counted instead of failing the pose (R10); a complete cook's
 * reference with a terrain hole throws, whatever `what` is (R24).
 */
export async function writeReferences(o: {
  worldDir: string; policy: LevelPolicy; target: TextureTarget; what: 'views' | 'route' | 'review'; transitions?: number; observe?: (x: ReferenceObservation) => void;
  /**
   * `what: 'review'`: the review poses (`reviewPoses`), which the caller resolves with its review set. Otherwise tests
   * only: these poses instead of the twelve views (`what: 'views'`) or of the route poses (`what: 'route'`).
   */
  poses?: NamedView[];
}): Promise<ReferenceIndex> {
  const w = await openReferenceWorld(o.worldDir);
  if (o.what === 'review' && o.poses === undefined) throw new Error('writeReferences: what review needs the resolved review poses');
  const poses = o.poses ?? (await referencePoses(w, o.what === 'review' ? 'views' : o.what, o.transitions ?? 100));
  const refs = join(o.worldDir, '.refs');
  const out = join(refs, o.policy.id);
  const tmp = join(refs, `${o.policy.id}.tmp-${process.pid}`);
  const aside = join(refs, `${o.policy.id}.old-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    // A partial cook (R10, such as the pilot the review set's views are referenced on) has its uncooked cells and the
    // terrain holes they leave counted, not failed. Partiality is the world's (`isPartialCook`), never the `what`: a
    // complete cook's reference with a crack is refused whatever is referenced (R24).
    const partial = await isPartialCook(w);
    const rig = await referenceRig(w, o.policy, o.target, partial);
    const fresh: ReferenceEntry[] = [];
    try {
      for (const v of poses) {
        const shot = await rig.shoot(v.id, v.pose);
        const terrainEntities = terrainEntitiesOf(shot.trace);
        const cracks = terrainHoleComponents(shot.capture, new Set(terrainEntities));
        if (cracks.length > 0 && !partial) {
          const n = cracks.reduce((a, k) => a + k.pixels, 0);
          throw new Error(`${v.id}: the reference capture has ${n} terrain-hole pixels (enclosed background bordered only by terrain), one at (${cracks[0].x}, ${cracks[0].y})`);
        }
        const bytes = encodeReference(shot.capture);
        const file = `${v.id}.bin`;
        writeFileSync(join(tmp, file), bytes);
        fresh.push({
          id: v.id, file, sha256: sha256(bytes), pose: v.pose, cameraCell: { ...shot.trace.cameraCell }, submitted: shot.observation.submitted,
          resident: shot.observation.resident, drawHash: drawHash(shot.frame, shot.trace), holes: holes(shot.capture), terrainEntities,
          ...(partial ? { terrainHoles: cracks.reduce((a, k) => a + k.pixels, 0) } : {}),
        });
        o.observe?.(shot.observation);
      }
    } finally {
      await rig.close();
    }
    const indexPath = join(out, 'index.json');
    let kept: ReferenceEntry[] = [];
    if (existsSync(indexPath)) {
      const old = JSON.parse(await readFile(indexPath, 'utf8')) as ReferenceIndex;
      if (old.catalogSha256 === w.catalogSha256 && old.policy === o.policy.id && old.size?.width === REFERENCE_SIZE.width && old.size?.height === REFERENCE_SIZE.height) {
        const ids = new Set(fresh.map((e) => e.id));
        kept = old.entries.filter((e) => !ids.has(e.id) && !(o.what === 'route' && e.id.startsWith('route-')));
        for (const e of kept) {
          const bytes = new Uint8Array(await readFile(join(out, e.file)));
          if (sha256(bytes) !== e.sha256) throw new Error(`the kept reference ${e.file} no longer hashes to its index entry; run --what all`);
          copyFileSync(join(out, e.file), join(tmp, e.file));
        }
      }
    }
    const index: ReferenceIndex = {
      catalogSha256: w.catalogSha256, policy: o.policy.id, size: { width: REFERENCE_SIZE.width, height: REFERENCE_SIZE.height }, partial,
      entries: [...kept, ...fresh].sort(entryOrder),
    };
    writeFileSync(join(tmp, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
    rmSync(aside, { recursive: true, force: true });
    const replaced = existsSync(out);
    if (replaced) renameSync(out, aside);
    try {
      renameSync(tmp, out);
    } catch (e) {
      if (replaced) renameSync(aside, out);
      throw e;
    }
    rmSync(aside, { recursive: true, force: true });
    return index;
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}
