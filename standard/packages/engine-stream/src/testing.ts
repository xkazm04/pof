/**
 * Test doubles: a codec that loads no Basis, a chunk source over memory, an executor that records what it was given,
 * a small synthetic world the fake codec can serve, and the adversity kit of Task 9b: a chunk source that answers on
 * a script, an executor wrapper that refuses or loses on cue, the late-arrival script and its driver. No Node import:
 * they run in a page as well as in a test, so the browser harness can run the same script.
 */
import {
  CATALOG_FORMAT, CATALOG_SHARD_FORMAT,
  type Catalog, type CatalogShard, type CellEntry, type HeightfieldResource, type LayerEntry, type MaterialEntry, type MeshResource, type Placement,
  type TextureResource, type World,
} from '@pof-std/contracts';
import {
  BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, TEXTURE_TARGETS, createRenderWorld, createResourceLedger, layoutHasTangents, levelBytes, materialReady, needsTangent, notInitialised, planDraw, stageResources,
  type Capture, type Executor, type ExecutorStats, type MaterialCommand, type MeshCommand, type RenderWorld, type RenderWorldView, type ResourceBatch,
  type ResourceLedger, type TextureCommand, type WorldChangeBatch,
} from '@pof-std/engine-render3d';
import { PMS1_MAGIC, encodePhf1, shardCounts, wantedResources, type LevelPolicy } from '@pof-std/engine-world';
import { chunkError, isChunkRequest, type ChunkRequest, type ChunkSource } from './chunks.ts';
import type { TextureCodec } from './codec.ts';
import type { CameraPose } from './planner.ts';
import type { MemoryLedger } from './memoryLedger.ts';
import type { TickReport, WorldRuntime } from './runtime.ts';
import type { RuntimeTrace } from './trace.ts';

/** A TextureCodec of zero bytes of the right lengths: `uncompressedBytes` from inflate, `levelBytes` from transcode. */
export function fakeCodec(): TextureCodec {
  return {
    inflate: (_level, _supercompression, uncompressedBytes) => new Uint8Array(uncompressedBytes),
    transcode: (_uastc, width, height, target) => new Uint8Array(levelBytes(target, width, height, 0)),
  };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A ChunkSource over blobs held in memory, keyed by sha256. A whole request is verified against its key, a ranged
 * request level by level. Answers a copy, never a view of the stored blob.
 */
export function memoryChunks(blobs: Map<string, Uint8Array>): ChunkSource {
  return {
    async get(sha256, range) {
      const blob = blobs.get(sha256);
      if (blob === undefined) throw chunkError('missing', `no blob ${sha256}`);
      if (range === undefined) {
        const got = await sha256Hex(blob);
        if (got !== sha256) throw chunkError('hash', `blob ${sha256} hashes to ${got}`);
        return blob.slice();
      }
      if (!isChunkRequest({ kind: 'pof.chunk-request', id: 0, sha256, range }) || range.offset + range.bytes > blob.length) {
        throw chunkError('range', `range ${range.offset}+${range.bytes} is not a valid range of the ${blob.length}-byte blob ${sha256}`);
      }
      const bytes = blob.slice(range.offset, range.offset + range.bytes);
      for (const l of range.levels) {
        const got = await sha256Hex(bytes.subarray(l.offset - range.offset, l.offset - range.offset + l.bytes));
        if (got !== l.sha256) throw chunkError('hash', `level at ${l.offset} of blob ${sha256} hashes to ${got}, expected ${l.sha256}`);
      }
      return bytes;
    },
  };
}

/* ------------------------------------------------------------------ the recording executor */

export interface RecordingExecutor extends Executor {
  /** Every batch it accepted, in order. */
  readonly accepted: { resources: ResourceBatch[]; world: WorldChangeBatch[] };
  /** What it holds now, by boundary id. */
  held(): { meshes: Map<number, MeshCommand>; textures: Map<number, TextureCommand>; materials: Map<number, MaterialCommand> };
  view(): RenderWorldView;
}

interface Recording {
  world: RenderWorld;
  ledger: ResourceLedger;
  meshes: Map<number, MeshCommand>;
  textures: Map<number, TextureCommand>;
  materials: Map<number, MaterialCommand>;
  applying: boolean;
  lost: boolean;
  last: { drawCalls: number; triangles: number; instances: number; skipped: number; ignored: number };
}

/**
 * An Executor that draws nothing and keeps what it was given (R18: engine-stream's tests may not import an executor).
 * It enforces the batch sequence and revision rules through `createResourceLedger` and `createRenderWorld`, answers
 * `busy` like every executor, counts bytes as the CPU reference does (`meshCpu` vertex plus index bytes, `textureCpu`
 * the sum of level bytes; no GPU entries), counts a frame's instances, skipped rows and ignored handles with
 * `planDraw`, and answers `capture` with an empty capture. `onApply`, if given, runs inside every `applyResources` before
 * it settles, so a test can act while the runtime's step is suspended there.
 */
export function recordingExecutor(o: { onApply?: (b: ResourceBatch) => void } = {}): RecordingExecutor {
  let s: Recording | undefined;
  const accepted = { resources: [] as ResourceBatch[], world: [] as WorldChangeBatch[] };
  const live = (): Recording => {
    if (!s) throw notInitialised();
    return s;
  };
  const count = (st: Recording, f: Parameters<Executor['render']>[0]): void => {
    const plan = planDraw(st.world.view(), f, (id) => {
      const m = st.meshes.get(id);
      return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2, tangents: layoutHasTangents(m.layout) };
    }, (id) => {
      const m = st.materials.get(id);
      return m && { material: m, ready: materialReady(m.textures, st.textures), needsTangent: needsTangent(m) };
    });
    let triangles = 0;
    for (const g of plan.groups) triangles += (g.mesh.lods[g.lod].parts[g.part * 2 + 1] / 3) * g.rows.length;
    st.last = { drawCalls: plan.groups.length, triangles, instances: plan.instances, skipped: plan.skipped, ignored: plan.ignored };
  };
  return {
    accepted,
    async init(init) {
      if (s) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      s = {
        world: createRenderWorld(init.capacity ?? DEFAULT_EXECUTOR_CAPACITY), ledger: createResourceLedger(), meshes: new Map(), textures: new Map(), materials: new Map(),
        applying: false, lost: false, last: { drawCalls: 0, triangles: 0, instances: 0, skipped: 0, ignored: 0 },
      };
      return { ok: true, info: { executor: 'cpu', api: init.api, adapter: 'recording', features: ['recording'], textureTargets: [...TEXTURE_TARGETS], maxTextureSize: 8192, maxAnisotropy: 1, capabilities: { skinning: false } } };
    },
    async applyResources(b) {
      const st = live();
      if (st.applying) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      st.applying = true;
      try {
        o.onApply?.(b);
        await Promise.resolve();
        if (st.lost) return { ok: false, reason: 'failed', detail: 'the recording executor is lost' };
        const checked = st.ledger.check(b, { mesh: st.meshes.keys(), material: st.materials.keys(), texture: st.textures.keys() }, { maxTextureSize: 8192 });
        if (!checked.ok) return checked;
        const staged = stageResources(checked.commands, st, {
          createMesh: (c) => c, createMaterial: (c) => c, createTexture: (c) => c,
          destroyMesh: () => {}, destroyMaterial: () => {}, destroyTexture: () => {},
        });
        if (!staged.ok) return { ok: false, reason: 'failed', detail: staged.detail };
        staged.staged.commit();
        st.ledger.commit(b);
        accepted.resources.push(b);
        return { ok: true, seq: st.ledger.seq() };
      } finally {
        st.applying = false;
      }
    },
    applyWorld(b) {
      const r = live().world.apply(b);
      if (r.ok) accepted.world.push(b);
      return r;
    },
    render(f) {
      count(live(), f);
      return { drawn: false };
    },
    async capture(f): Promise<Capture> {
      const st = live();
      if (st.lost) throw new Error('capture failed: the recording executor is lost');
      count(st, f);
      return { width: 0, height: 0, color: new Uint8Array(0), entityIds: new Uint32Array(0), depth: new Float32Array(0) };
    },
    stats(): ExecutorStats {
      const st = live();
      let meshCpu = 0;
      for (const m of st.meshes.values()) meshCpu += m.vertices.byteLength + m.lods.reduce((n, l) => n + l.indices.byteLength, 0);
      let textureCpu = 0;
      for (const t of st.textures.values()) textureCpu += t.levels.reduce((n, l) => n + l.byteLength, 0);
      return {
        drawCalls: st.last.drawCalls, triangles: st.last.triangles, instances: st.last.instances, skippedInstances: st.last.skipped, ignoredHandles: st.last.ignored,
        passes: { colour: { drawCalls: st.last.drawCalls, triangles: st.last.triangles, instances: st.last.instances } },
        resourceBytes: { meshCpu, textureCpu, worldCpu: st.world.byteLength() }, appliedRevision: st.world.revision(), appliedResourceSeq: st.ledger.seq(),
      };
    },
    isLost: () => live().lost,
    forceLoss() {
      live().lost = true;
    },
    destroy() {
      s = undefined;
    },
    held() {
      const st = live();
      return { meshes: new Map(st.meshes), textures: new Map(st.textures), materials: new Map(st.materials) };
    },
    view: () => live().world.view(),
  };
}

/* ------------------------------------------------------------------ the synthetic world */

export interface SyntheticWorld {
  world: World;
  catalog: Catalog;
  shards: CatalogShard[];
  /** Every blob by sha256, for `memoryChunks`. */
  blobs: Map<string, Uint8Array>;
}

/** A shard source over in-memory shards, for `RuntimeOptions.shards`. */
export function shardLoader(shards: readonly CatalogShard[]): { load(sx: number, sz: number): Promise<CatalogShard> } {
  return {
    async load(sx, sz) {
      const s = shards.find((x) => x.x === sx && x.z === sz);
      if (!s) throw new Error(`no shard (${sx}, ${sz})`);
      return s;
    },
  };
}

const CELL_SIZE = 16;
const COARSE_SPACING = 8;
const CELL_SAMPLES = 17;
const CELL_COARSE_STRIDE = 4;
const ROOT_ENTITY = 200_000;
const SHARD_ENTITY = 100_000;

/** The PMS1 blob of a two-slot, two-LOD mesh: two facing quads, LOD 1 one triangle per slot. Positions only. */
async function twoSlotMesh(): Promise<{ bytes: Uint8Array; d: Omit<MeshResource, 'sha256'> }> {
  // Loaded on use, so a page that imports this package for its runtime does not carry the encoder.
  const { MeshoptEncoder } = await import('meshoptimizer/encoder');
  await MeshoptEncoder.ready;
  const positions = [-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0, -1, 0, 0.25, 1, 0, 0.25, 1, 2, 0.25, -1, 2, 0.25];
  const lods = [
    { indices: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6], ranges: [[0, 6], [6, 6]], error: 0 },
    { indices: [0, 1, 2, 4, 6, 5], ranges: [[0, 3], [3, 3]], error: 0.5 },
  ];
  const n = positions.length / 3;
  const min = [0, 1, 2].map((a) => Math.min(...positions.filter((_, i) => i % 3 === a)));
  const max = [0, 1, 2].map((a) => Math.max(...positions.filter((_, i) => i % 3 === a)));
  const vertices = new Uint8Array(n * 8);
  const vdv = new DataView(vertices.buffer);
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 3; a++) vdv.setUint16(v * 8 + a * 2, Math.round(((positions[v * 3 + a] - min[a]) / (max[a] - min[a])) * 65535), true);
  }
  const pad4 = (k: number): number => Math.ceil(k / 4) * 4;
  const vstream = MeshoptEncoder.encodeVertexBufferLevel(vertices, n, 8, 2, 0);
  const istreams = lods.map((l) => MeshoptEncoder.encodeIndexBuffer(new Uint8Array(new Uint16Array(l.indices).buffer), l.indices.length, 2));
  const lodBytes = 16 + 2 * 8;
  const bytes = new Uint8Array(68 + lodBytes * lods.length + pad4(vstream.length) + istreams.reduce((k, b) => k + pad4(b.length), 0));
  const dv = new DataView(bytes.buffer);
  [PMS1_MAGIC, 0, n, lods.length, 2, vstream.length].forEach((x, i) => dv.setUint32(i * 4, x, true));
  [...min, ...[0, 1, 2].map((a) => max[a] - min[a]), 0, 0, 1, 1].forEach((x, i) => dv.setFloat32(24 + i * 4, x, true));
  let at = 68;
  lods.forEach((l, k) => {
    dv.setUint32(at, l.indices.length, true);
    dv.setUint32(at + 4, istreams[k].length, true);
    dv.setFloat32(at + 8, l.error, true);
    l.ranges.forEach(([first, count], s) => {
      dv.setUint32(at + 16 + s * 8, first, true);
      dv.setUint32(at + 20 + s * 8, count, true);
    });
    at += lodBytes;
  });
  bytes.set(vstream, at);
  at += pad4(vstream.length);
  for (const st of istreams) {
    bytes.set(st, at);
    at += pad4(st.length);
  }
  return {
    bytes,
    d: {
      kind: 'mesh', bytes: bytes.length, codecVersion: 1, codec: 'pms1', vertexCount: n, vertexStride: 8, attributes: [], indexWidth: 16, slots: ['front', 'back'],
      lods: lods.map((l) => ({ indexCount: l.indices.length, errorMetres: l.error })), min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]],
    },
  };
}

/**
 * Builds a world in memory: `cells` x `cells` cells of 16 m in shards of `shardCells`, flat heightfields with one 1 m
 * step (real PHF1 bytes), one two-slot two-LOD mesh, and fake textures whose blobs hold a seeded byte pattern with
 * every level's real sha256, laid out smallest level first as one contiguous range, so `suffixRange` and
 * `memoryChunks` work and `fakeCodec` serves them. Every cell has two placements in both layers (coarse lod 1,
 * detail lod 0); cell (1, 1) (or (0, 0) in a one-cell world) has one room with one placement; the last cell's first
 * placement uses a 512-texel map of its own (one texture wanted at two levels during a walk). Sizes: the root map is
 * 520 texels (capped at 260 by the bootstrap), the two asset maps 512 (256 for coarse placements), shard maps 64,
 * cell coarse maps 32 and cell detail maps 64. It is not meant to pass the contract parsers, only what the runtime,
 * `wantedResources` and the coverage verifier read.
 */
export async function syntheticWorld(o: { cells: number; shardCells: number }): Promise<SyntheticWorld> {
  const { cells, shardCells } = o;
  if (!Number.isInteger(cells) || !Number.isInteger(shardCells) || cells < 1 || shardCells < 1 || cells % shardCells !== 0) {
    throw new RangeError(`cells ${cells} must be a positive multiple of shardCells ${shardCells}`);
  }
  const blobs = new Map<string, Uint8Array>();
  let seed = 0;
  const put = async (bytes: Uint8Array): Promise<string> => {
    const sha = await sha256Hex(bytes);
    blobs.set(sha, bytes);
    return sha;
  };
  const heightfield = async (samples: number, spacing: number): Promise<HeightfieldResource> => {
    const heights = new Uint16Array(samples * samples);
    for (let z = 0; z < samples; z++) for (let x = Math.floor(samples / 2); x < samples; x++) heights[z * samples + x] = 65535;
    const bytes = encodePhf1({ samples, spacing, heightMin: 0, heightMax: 1 + ++seed / 4096, heights });
    return { kind: 'heightfield', sha256: await put(bytes), bytes: bytes.length, codecVersion: 1, codec: 'phf1', samples, spacing };
  };
  const texture = async (side: number, role: TextureResource['role']): Promise<TextureResource> => {
    const mine = ++seed;
    const count = Math.floor(Math.log2(side)) + 1;
    const sizes = Array.from({ length: count }, (_, k) => 8 + 4 * k);
    const header = 16;
    const bytes = new Uint8Array(header + sizes.reduce((a, b) => a + b, 0));
    for (let i = 0; i < bytes.length; i++) bytes[i] = (mine * 31 + i * 7) & 255;
    new DataView(bytes.buffer).setUint32(0, mine, true); // the header names its seed, so no two blobs share a sha256
    const offsets: number[] = [];
    let at = header;
    for (let k = count - 1; k >= 0; k--) {
      offsets[k] = at;
      at += sizes[k];
    }
    const levels = await Promise.all(sizes.map(async (b, k) => ({ offset: offsets[k], bytes: b, sha256: await sha256Hex(bytes.subarray(offsets[k], offsets[k] + b)) })));
    return {
      kind: 'texture', sha256: await put(bytes), bytes: bytes.length, codecVersion: 1, codec: 'ktx2-uastc', width: side, height: side,
      supercompression: 'none', channels: 'rgb', transfer: role === 'baseColor' ? 'srgb' : 'linear', role, gutter: 0, levels,
    };
  };
  const material = (baseColor: number, vertexColor: MaterialEntry['vertexColor'] = 'none'): MaterialEntry => ({
    kind: 'standard', baseColor, normalSpace: 'none', vertexColor, alpha: 'opaque', wrap: 'clamp', uvScale: [1, 1], uvOffset: [0, 0],
  });

  const mesh = await twoSlotMesh();
  const meshD: MeshResource = { ...mesh.d, sha256: await put(mesh.bytes) };
  const assetA = await texture(512, 'baseColor');
  const assetB = await texture(512, 'baseColor');
  const rootHf = await heightfield((cells * CELL_SIZE) / COARSE_SPACING + 1, COARSE_SPACING);
  const rootTex = await texture(520, 'baseColor');
  const grid = { originX: 0, originZ: 0, cellSize: CELL_SIZE, cellsX: cells, cellsZ: cells, shardCells, heightMin: 0, heightMax: 2 };
  const shardsPerSide = cells / shardCells;
  const roomCell = cells > 1 ? { x: 1, z: 1 } : { x: 0, z: 0 };

  const shards: CatalogShard[] = [];
  for (let sz = 0; sz < shardsPerSide; sz++) {
    for (let sx = 0; sx < shardsPerSide; sx++) {
      // Resources: 0 shard heightfield, 1 shard map, 2 and 3 asset maps, 4 the mesh, then three per cell.
      const resources: CatalogShard['resources'] = [await heightfield((shardCells * CELL_SIZE) / COARSE_SPACING + 1, COARSE_SPACING), await texture(64, 'baseColor'), assetA, assetB, meshD];
      // Materials: 0 shard, 1 asset A (tint), 2 asset B ('ao' draws as none), then two per cell.
      const materials: MaterialEntry[] = [material(1), material(2, 'tint'), material(3, 'ao')];
      const cellEntries: CellEntry[] = [];
      for (let z = sz * shardCells; z < (sz + 1) * shardCells; z++) {
        for (let x = sx * shardCells; x < (sx + 1) * shardCells; x++) {
          const ci = z * cells + x;
          const r0 = resources.length;
          resources.push(await heightfield(CELL_SAMPLES, CELL_SIZE / (CELL_SAMPLES - 1)), await texture(32, 'baseColor'), await texture(64, 'baseColor'));
          const m0 = materials.length;
          materials.push(material(r0 + 1), material(r0 + 2));
          const minX = x * CELL_SIZE;
          const minZ = z * CELL_SIZE;
          // The far corner cell's first placement has a map of its own, above the coarse cap: it is wanted at level 1 while
          // the cell is coarse and at level 0 once it is in the detail ring, so a walk there replaces a texture by level.
          let first = [1, 2];
          if (x === cells - 1 && z === cells - 1) {
            resources.push(await texture(512, 'baseColor'));
            materials.push(material(resources.length - 1));
            first = [materials.length - 1, 2];
          }
          const placements = (lod: number): Placement[] => [
            { entity: ci * 8 + 2, mesh: 4, lod, materials: first, t: [minX + 4, 0, minZ + 4], r: [0, 0, 0, 1], s: 1 },
            { entity: ci * 8 + 3, mesh: 4, lod, materials: [2, 1], t: [minX + 12, 1, minZ + 10], r: [0, 0.3826834323650898, 0, 0.9238795325112867], s: 1.5 },
          ];
          const layer = (stride: number, mat: number, lod: number): LayerEntry => ({
            resources: [r0, r0 + (stride === 1 ? 2 : 1), 2, 3, 4], terrain: { heightfield: r0, stride, material: mat, entity: ci * 8 + 1 }, placements: placements(lod),
          });
          const cell: CellEntry = {
            x, z, sim: { heightfield: r0, boxes: [], interactables: [] }, coarse: layer(CELL_COARSE_STRIDE, m0, 1), detail: layer(1, m0 + 1, 0),
          };
          if (x === roomCell.x && z === roomCell.z) {
            cell.rooms = [{ id: 'room', detail: { resources: [2, 3, 4], placements: [{ entity: ci * 8 + 4, mesh: 4, lod: 0, materials: [1, 1], t: [minX + 8, 0, minZ + 8], r: [0, 0, 0, 1], s: 0.5 }] } }];
          }
          cellEntries.push(cell);
        }
      }
      shards.push({
        format: CATALOG_SHARD_FORMAT, world: 'synthetic', revision: 1, x: sx, z: sz, resources, materials,
        coarse: { resources: [0, 1], terrain: { heightfield: 0, stride: 1, material: 0, entity: SHARD_ENTITY + sz * shardsPerSide + sx }, placements: [] },
        cells: cellEntries,
      });
    }
  }
  const catalog: Catalog = {
    format: CATALOG_FORMAT, world: 'synthetic', revision: 1,
    shards: shards.map((s) => ({ x: s.x, z: s.z, path: `shards/${s.x}_${s.z}.json`, sha256: '0'.repeat(64), bytes: 1 })),
    root: { resources: [0, 1], terrain: { heightfield: 0, stride: 1, material: 0, entity: ROOT_ENTITY }, placements: [] },
    resources: [rootHf, rootTex], materials: [material(1)],
  };
  const world: World = {
    format: 'pof.world/1', id: 'synthetic', revision: 1, seed: 1, grid,
    profile: { id: 'synthetic', capabilities: ['webgl2-v1'], textureCodec: 'ktx2-uastc', meshCodec: 'pms1', heightCodec: 'phf1' },
    catalog: { path: 'catalog.json', sha256: '0'.repeat(64), bytes: 1 }, bootstrap: [],
    spawn: { x: CELL_SIZE / 2, y: 0, z: CELL_SIZE / 2, yaw: 0 }, routes: [{ id: 'edge', speed: 10, points: [[0, 0], [cells * CELL_SIZE, 0]] }],
    teleports: [], mutationSites: [], toolchain: { node: 'synthetic', ktx: 'synthetic', meshoptimizer: 'synthetic', sharp: 'synthetic' },
  };
  return { world, catalog, shards, blobs };
}

/* ------------------------------------------------------------------ the scripted chunk source */

/**
 * How the scripted source answers a request it matches: `holdSteps` calls of `step()` after the request (0 or absent:
 * the next one), rejected with a `missing` reason the first `failTimes` times it sees each sha256, and, with
 * `releaseOrder: 'reverse'`, the requests it releases on one step resolved in the reverse of the order they were made.
 */
export interface ChunkRule {
  match(sha256: string, range?: ChunkRequest['range']): boolean;
  holdSteps?: number;
  failTimes?: number;
  releaseOrder?: 'reverse';
}

export interface ScriptedChunks {
  source: ChunkSource;
  /** Releases what is due, then resolves after the released promises have had a turn to settle. */
  step(): Promise<void>;
  /** Requests made and not yet answered. */
  pending(): number;
  /** Answered requests, in the order they were answered. */
  log(): { sha256: string; requestedAtStep: number; releasedAtStep: number | 'failed' }[];
  /** Replaces the rules for requests made from now on; requests already made keep the answer they were given. */
  setRules(rules: ChunkRule[]): void;
  /** Requests this rule decided so far (it was the first rule to match them). */
  matches(rule: ChunkRule): number;
}

/**
 * A ChunkSource that answers only when `step()` is called, so a test decides when each reply arrives. The first rule
 * that matches a request decides its answer; a request no rule matches is answered on the next step. Give the runtime
 * `wait: () => scripted.step()`: a tick with nothing finished then advances the script by exactly one step and cannot
 * hang. The inner source is asked at once and its answer (or failure) is passed on at release.
 */
export function scriptedChunks(inner: ChunkSource, rules: ChunkRule[]): ScriptedChunks {
  interface Entry {
    sha256: string; requestedAtStep: number; due: number; order: number; rule: ChunkRule | undefined; fail: boolean; answer: Promise<Uint8Array> | undefined;
    resolve: (b: Uint8Array) => void; reject: (e: Error) => void;
  }
  let current = rules;
  let steps = 0;
  let order = 0;
  const failures = new Map<ChunkRule, Map<string, number>>();
  let waiting: Entry[] = [];
  const decided = new Map<ChunkRule, number>();
  const answered: { sha256: string; requestedAtStep: number; releasedAtStep: number | 'failed' }[] = [];
  return {
    source: {
      get(sha256, range) {
        const rule = current.find((r) => r.match(sha256, range));
        if (rule) decided.set(rule, (decided.get(rule) ?? 0) + 1);
        let fail = false;
        if (rule?.failTimes !== undefined && rule.failTimes > 0) {
          const seen = failures.get(rule) ?? new Map<string, number>();
          const n = seen.get(sha256) ?? 0;
          fail = n < rule.failTimes;
          seen.set(sha256, n + 1);
          failures.set(rule, seen);
        }
        const answer = fail ? undefined : inner.get(sha256, range);
        answer?.catch(() => undefined); // passed on at release
        return new Promise<Uint8Array>((resolve, reject) => {
          waiting.push({ sha256, requestedAtStep: steps, due: steps + Math.max(1, rule?.holdSteps ?? 0), order: order++, rule, fail, answer, resolve, reject });
        });
      },
    },
    async step() {
      steps++;
      const due = waiting.filter((e) => e.due <= steps).sort((a, b) => a.order - b.order);
      waiting = waiting.filter((e) => e.due > steps);
      // A reversing rule's requests take each other's places in reverse order; the others keep theirs.
      for (const rule of new Set(due.flatMap((e) => (e.rule?.releaseOrder === 'reverse' ? [e.rule] : [])))) {
        const at = due.flatMap((e, i) => (e.rule === rule ? [i] : []));
        const mine = at.map((i) => due[i]).reverse();
        at.forEach((i, k) => {
          due[i] = mine[k];
        });
      }
      for (const e of due) {
        if (e.fail || !e.answer) {
          answered.push({ sha256: e.sha256, requestedAtStep: e.requestedAtStep, releasedAtStep: 'failed' });
          e.reject(chunkError('missing', `the script fails ${e.sha256} here`));
          continue;
        }
        try {
          const bytes = await e.answer;
          answered.push({ sha256: e.sha256, requestedAtStep: e.requestedAtStep, releasedAtStep: steps });
          e.resolve(bytes);
        } catch (err) {
          answered.push({ sha256: e.sha256, requestedAtStep: e.requestedAtStep, releasedAtStep: 'failed' });
          e.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      // One macrotask: every continuation of the released promises runs before the caller goes on.
      await new Promise<void>((r) => setTimeout(r, 0));
    },
    pending: () => waiting.length,
    log: () => answered.map((e) => ({ ...e })),
    matches: (rule) => decided.get(rule) ?? 0,
    setRules(next) {
      current = next;
    },
  };
}

/* ------------------------------------------------------------------ the failing executor */

export interface FailingPlan {
  /** `applyResources` call numbers (1-based, over the wrapper's life) answered `failed` without reaching the inner executor. */
  refuseResourceBatches?: number[];
  /** `applyWorld` call numbers refused without reaching the inner executor. */
  refuseWorldBatches?: number[];
  /** `applyWorld` call numbers that throw without reaching the inner executor. */
  throwOnWorldBatch?: number[];
  /** From this `applyResources` call on, `isLost()` is true and every `applyResources` answers `failed` with `lost`, until `destroy()` then `init()`. */
  loseAtResourceBatch?: number;
}

export interface FailingExecutor extends Executor {
  /** Calls made so far, per method. */
  calls(): { resources: number; world: number };
  /** Refuses (or throws on) the next call of that method, or with `when` the next call whose batch it accepts. */
  refuseNext(kind: 'resource' | 'world', o?: { throw?: boolean; when?: (b: ResourceBatch | WorldChangeBatch) => boolean }): void;
  /** Batches it refused or threw on, in order. */
  readonly refused: { resources: ResourceBatch[]; world: WorldChangeBatch[] };
}

/**
 * Wraps an executor so tests can make it refuse a batch, throw on one, or lose its device. The plan is read at every
 * call, so a test may fill it in as it goes. A refusal or throw never reaches the inner executor, so the inner state is
 * exactly as it was. After a loss `render` draws nothing and `capture` rejects with `lost`, as the contract says; the
 * world still applies. `destroy()` then `init()` give the inner executor a clean start and end the loss.
 */
export function failingExecutor(inner: Executor, plan: FailingPlan): FailingExecutor {
  let resources = 0;
  let world = 0;
  let lost = false;
  type Armed = { how: 'refuse' | 'throw'; when?: (b: ResourceBatch | WorldChangeBatch) => boolean };
  const next: { resource?: Armed; world?: Armed } = {};
  const refused = { resources: [] as ResourceBatch[], world: [] as WorldChangeBatch[] };
  const take = (kind: 'resource' | 'world', b: ResourceBatch | WorldChangeBatch): 'refuse' | 'throw' | undefined => {
    const v = next[kind];
    if (!v || (v.when && !v.when(b))) return undefined;
    delete next[kind];
    return v.how;
  };
  return {
    refused,
    calls: () => ({ resources, world }),
    refuseNext(kind, o = {}) {
      next[kind] = { how: o.throw ? 'throw' : 'refuse', ...(o.when ? { when: o.when } : {}) };
    },
    async init(o) {
      const r = await inner.init(o);
      if (r.ok) lost = false;
      return r;
    },
    async applyResources(b) {
      const n = ++resources;
      if (plan.loseAtResourceBatch === n) lost = true;
      if (lost) return { ok: false, reason: 'failed', detail: 'the device is lost' };
      const how = take('resource', b) ?? (plan.refuseResourceBatches?.includes(n) ? 'refuse' : undefined);
      if (how !== undefined) {
        refused.resources.push(b);
        if (how === 'throw') throw new Error(`resource batch call ${n} throws on purpose`);
        return { ok: false, reason: 'failed', detail: `resource batch call ${n} refused on purpose` };
      }
      return inner.applyResources(b);
    },
    applyWorld(b) {
      const n = ++world;
      const how = take('world', b) ?? (plan.throwOnWorldBatch?.includes(n) ? 'throw' : plan.refuseWorldBatches?.includes(n) ? 'refuse' : undefined);
      if (how !== undefined) {
        refused.world.push(b);
        if (how === 'throw') throw new Error(`world batch call ${n} throws on purpose`);
        return { ok: false, refusal: { reason: 'malformed', index: 0 } };
      }
      return inner.applyWorld(b);
    },
    render(f) {
      return lost ? { drawn: false } : inner.render(f);
    },
    capture(f) {
      return lost ? Promise.reject(new Error('capture failed: the device is lost')) : inner.capture(f);
    },
    stats: () => inner.stats(),
    isLost() {
      const l = inner.isLost(); // throws when not initialised, as the contract says
      return lost || l;
    },
    forceLoss() {
      inner.isLost();
      lost = true;
    },
    destroy() {
      inner.destroy();
    },
  };
}

/* ------------------------------------------------------------------ the late-arrival script */

/** One step of the late-arrival script: where the camera goes (a cell), how the chunk source answers, and what the executor does. */
export interface LateStep {
  name: string;
  camera: { x: number; z: number };
  rules: ChunkRule[];
  executor?: 'refuse-next-resource-batch' | 'refuse-next-world-batch';
  /** Set the camera here after exactly one tick of the step. */
  thenReturnTo?: { x: number; z: number };
  /** What the step does, or why it was skipped: information only, it exempts nothing. */
  note?: string;
  /** The step does nothing in this world (its `note` says why): it carries no rule and the camera stays. Only a skipped step is exempt from `stepsThatHeldNothing`. */
  skipped?: true;
}

const chebyshev = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z));
const manhattan = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/**
 * The late-arrival sequence of D16(c) as a function of the world, so the same script runs on the synthetic world in
 * Node and on a cooked world in a browser. Six steps, from `start`:
 * 1. `settle-at-start`: the start cell, no rule.
 * 2. `late-detail`: one cell toward the grid's centre (diagonal when both axes differ); the textures newly wanted at
 *    level 0 are held 3 steps.
 * 3. `shard-border`: the nearest cell in another shard whose crossing refines a shard (Chebyshev, then Manhattan, then
 *    z, x); that refined shard (the nearest of them) has its cells' coarse terrain heightfields answered in reverse
 *    order, and the one of the cell nearest the camera held 10 steps. Skipped, with a note and no camera change, when
 *    the grid has one shard or no crossing refines one.
 * 4. `there-and-back`: two cells forward (the direction of the last move, reversed when that leaves the grid) with every
 *    newly wanted resource held 4 steps, then back to the previous cell after one tick.
 * 5. `refused-batch`: one cell forward; the executor refuses the next resource batch.
 * 6. `teleport`: the grid corner farthest from the current cell (Chebyshev, then Manhattan), no rule.
 * `blockAligned` (default true) only changes which texture levels count as level 0 for step 2.
 */
export function lateArrivalSteps(input: { world: World; catalog: Catalog; shards: CatalogShard[]; policy: LevelPolicy; start: { x: number; z: number }; blockAligned?: boolean }): LateStep[] {
  const g = input.world.grid;
  const n = shardCounts(g);
  const src = { get: (sx: number, sz: number) => input.shards.find((s) => s.x === sx && s.z === sz) };
  const clamp = (c: { x: number; z: number }) => ({ x: Math.min(g.cellsX - 1, Math.max(0, Math.floor(c.x))), z: Math.min(g.cellsZ - 1, Math.max(0, Math.floor(c.z))) });
  const inGrid = (c: { x: number; z: number }): boolean => c.x >= 0 && c.z >= 0 && c.x < g.cellsX && c.z < g.cellsZ;
  const shardOf = (c: { x: number; z: number }) => ({ x: Math.floor(c.x / g.shardCells), z: Math.floor(c.z / g.shardCells) });
  const wantedAt = (c: { x: number; z: number }) => wantedResources(input.world, input.catalog, src, c, input.policy, input.blockAligned ?? true).resources;
  /** `by` from `c`, or the other way when that leaves the grid. */
  const toward = (c: { x: number; z: number }, d: { x: number; z: number }, k: number) => {
    const ahead = { x: c.x + d.x * k, z: c.z + d.z * k };
    return clamp(inGrid(ahead) ? ahead : { x: c.x - d.x * k, z: c.z - d.z * k });
  };
  const steps: LateStep[] = [];

  let cur = clamp(input.start);
  steps.push({ name: 'settle-at-start', camera: cur, rules: [] });

  let dir = { x: Math.sign((g.cellsX - 1) / 2 - cur.x), z: Math.sign((g.cellsZ - 1) / 2 - cur.z) };
  if (dir.x === 0 && dir.z === 0) dir = { x: 1, z: 0 };
  const near = toward(cur, dir, 1);
  const before = wantedAt(cur);
  const late = new Set([...wantedAt(near)].filter(([sha, w]) => w.descriptor.kind === 'texture' && w.baseLevel === 0 && before.get(sha)?.baseLevel !== 0).map(([sha]) => sha));
  steps.push({ name: 'late-detail', camera: near, rules: [{ match: (sha) => late.has(sha), holdSteps: 3 }] });
  cur = near;

  const refinedBy = (c: { x: number; z: number }) => {
    const [a, b] = [shardOf(cur), shardOf(c)];
    const out: { x: number; z: number }[] = [];
    for (let sz = 0; sz < n.z; sz++) {
      for (let sx = 0; sx < n.x; sx++) {
        const s = { x: sx, z: sz };
        if (chebyshev(s, b) <= input.policy.cellRadiusShards && chebyshev(s, a) > input.policy.cellRadiusShards) out.push(s);
      }
    }
    return out.sort((p, q) => chebyshev(p, b) - chebyshev(q, b) || p.z - q.z || p.x - q.x);
  };
  let border: { cell: { x: number; z: number }; shard: { x: number; z: number } } | undefined;
  if (n.x * n.z > 1) {
    for (let r = 1; r < Math.max(g.cellsX, g.cellsZ) && !border; r++) {
      const ring: { x: number; z: number }[] = [];
      for (let z = cur.z - r; z <= cur.z + r; z++) {
        for (let x = cur.x - r; x <= cur.x + r; x++) {
          const c = { x, z };
          if (!inGrid(c) || chebyshev(c, cur) !== r) continue;
          const s = shardOf(c);
          if ((s.x !== shardOf(cur).x || s.z !== shardOf(cur).z) && refinedBy(c).length > 0) ring.push(c);
        }
      }
      ring.sort((p, q) => manhattan(p, cur) - manhattan(q, cur) || p.z - q.z || p.x - q.x);
      if (ring.length > 0) border = { cell: ring[0], shard: refinedBy(ring[0])[0] };
    }
  }
  const shard = border && src.get(border.shard.x, border.shard.z);
  if (!border || !shard) {
    steps.push({ name: 'shard-border', camera: cur, rules: [], skipped: true, note: n.x * n.z === 1 ? 'skipped: the grid has one shard' : 'skipped: no shard border crossing refines a shard' });
  } else {
    const cells = shard.cells.filter((c) => c.coarse.terrain !== undefined)
      .sort((p, q) => chebyshev(p, border.cell) - chebyshev(q, border.cell) || manhattan(p, border.cell) - manhattan(q, border.cell) || p.z - q.z || p.x - q.x);
    const shas = new Set(cells.map((c) => shard.resources[c.coarse.terrain!.heightfield].sha256));
    const held = cells.length > 0 ? shard.resources[cells[0].coarse.terrain!.heightfield].sha256 : '';
    steps.push({
      name: 'shard-border', camera: border.cell,
      rules: [{ match: (sha) => sha === held, holdSteps: 10 }, { match: (sha) => shas.has(sha), releaseOrder: 'reverse' }],
      note: `refines shard (${shard.x}, ${shard.z}); the coarse terrain of cell (${cells[0]?.x}, ${cells[0]?.z}) is held 10 steps`,
    });
    dir = { x: Math.sign(border.cell.x - cur.x), z: Math.sign(border.cell.z - cur.z) };
    cur = border.cell;
  }

  const ahead = toward(cur, dir, 2);
  const now = wantedAt(cur);
  const fresh = new Set([...wantedAt(ahead).keys()].filter((sha) => !now.has(sha)));
  steps.push({ name: 'there-and-back', camera: ahead, rules: [{ match: (sha) => fresh.has(sha), holdSteps: 4 }], thenReturnTo: cur });

  const next = toward(cur, dir, 1);
  steps.push({ name: 'refused-batch', camera: next, rules: [], executor: 'refuse-next-resource-batch' });
  cur = next;

  const corners = [{ x: 0, z: 0 }, { x: g.cellsX - 1, z: 0 }, { x: 0, z: g.cellsZ - 1 }, { x: g.cellsX - 1, z: g.cellsZ - 1 }];
  corners.sort((p, q) => chebyshev(q, cur) - chebyshev(p, cur) || manhattan(q, cur) - manhattan(p, cur) || p.z - q.z || p.x - q.x);
  steps.push({ name: 'teleport', camera: corners[0], rules: [] });
  return steps;
}

/** The camera above the centre of a cell at eye height (1.7 m above the grid's highest ground), looking ahead and down. */
export function cellPose(world: World, cell: { x: number; z: number }): CameraPose {
  const g = world.grid;
  return { x: g.originX + (cell.x + 0.5) * g.cellSize, y: g.heightMax + 1.7, z: g.originZ + (cell.z + 0.5) * g.cellSize, yaw: 0, pitch: -0.35, fovY: 1, near: 0.1, far: 4000 };
}

export interface LateArrivalHooks {
  world: World;
  runtime: WorldRuntime;
  scripted: ScriptedChunks;
  /** Needed by a step that makes the executor refuse a batch. */
  executor?: FailingExecutor;
  /**
   * After every tick, the closing `settle()` included. Check the invariants here. `cold` is true only for the ticks of a
   * `settle-at-start` step before the first tick whose trace covers every cell exactly once: the one place the coverage
   * rules are exempt (R21 A). The ledger and residency invariants are never exempt.
   */
  onTick(step: string, report: TickReport, o: { cold: boolean }): void | Promise<void>;
  /** After the step's closing `settle()`; `result` is what the step did, so a caller keeps the finished steps when a later one throws. */
  onSettled?(step: string, report: TickReport, result: LateStepResult): void | Promise<void>;
  /** Ticks one step may take before it must have settled; default 4000. */
  maxTicks?: number;
}

/** What one step did: its ticks (the closing settle included), how many requests each of its rules matched, and its cold-start ticks. */
export interface LateStepResult { name: string; ticks: number; matches: number[]; coldTicks: number; note?: string; /** The script marked the step skipped (`LateStep.skipped`). */ skipped?: true }

/** Every cell of the grid covered by exactly one terrain instance of the trace. */
export function coversEveryCell(world: World, t: RuntimeTrace): boolean {
  const g = world.grid;
  const cover = new Uint32Array(g.cellsX * g.cellsZ);
  for (const i of t.instances) {
    if (i.kind !== 'terrain') continue;
    const whole = i.level === 'root' || i.level === 'shard';
    const x0 = whole ? i.x * g.shardCells : i.x;
    const z0 = whole ? i.z * g.shardCells : i.z;
    const span = whole ? g.shardCells : 1;
    for (let z = z0; z < Math.min(z0 + span, g.cellsZ); z++) for (let x = x0; x < Math.min(x0 + span, g.cellsX); x++) cover[z * g.cellsX + x]++;
  }
  return cover.every((n) => n === 1);
}

/**
 * The names of steps that carry a rule no request matched: a script step that held nothing is a failure (R21 B). Only a
 * step the script marked `skipped` is exempt; a note alone exempts nothing (the shard-border step carries a descriptive
 * note when it runs, and must hold what it says).
 */
export function stepsThatHeldNothing(results: readonly LateStepResult[]): string[] {
  return results.filter((r) => r.skipped !== true && r.matches.some((m) => m === 0)).map((r) => r.name);
}

/**
 * Runs late-arrival steps: for each, install its chunk rules, arm the executor, set the camera to the centre of its
 * cell, tick one at a time (calling `onTick` after every tick) until a tick reports settled, applying `thenReturnTo`
 * after the first tick, then `settle()`. Returns what each step did; the caller fails a step that held nothing
 * (`stepsThatHeldNothing`). Shared by the Node tests and the browser harness.
 */
export async function runLateArrival(steps: readonly LateStep[], hooks: LateArrivalHooks): Promise<LateStepResult[]> {
  const limit = hooks.maxTicks ?? 4000;
  const results: LateStepResult[] = [];
  for (const s of steps) {
    hooks.scripted.setRules(s.rules);
    if (s.executor) {
      if (!hooks.executor) throw new Error(`runLateArrival: step ${s.name} needs a failing executor`);
      hooks.executor.refuseNext(s.executor === 'refuse-next-resource-batch' ? 'resource' : 'world');
    }
    hooks.runtime.setCamera(cellPose(hooks.world, s.camera));
    const result: LateStepResult = { name: s.name, ticks: 0, matches: [], coldTicks: 0, ...(s.note === undefined ? {} : { note: s.note }), ...(s.skipped === true ? { skipped: true as const } : {}) };
    // Only the first step's cold start is exempt, and only until the first tick that covers every cell.
    let cold = s.name === 'settle-at-start';
    const after = async (r: TickReport): Promise<void> => {
      result.ticks++;
      cold &&= !coversEveryCell(hooks.world, hooks.runtime.trace());
      if (cold) result.coldTicks++;
      await hooks.onTick(s.name, r, { cold });
    };
    let last: TickReport | undefined;
    for (let i = 0; i < limit; i++) {
      last = await hooks.runtime.tick();
      await after(last);
      if (i === 0 && s.thenReturnTo) {
        hooks.runtime.setCamera(cellPose(hooks.world, s.thenReturnTo));
        continue;
      }
      if (last.settled) break;
    }
    if (!last?.settled) throw new Error(`runLateArrival: step ${s.name} did not settle in ${limit} ticks (${last?.pending ?? '?'} pending; ${last?.problems.join('; ') ?? ''})`);
    const final = await hooks.runtime.settle();
    await after(final);
    result.matches = s.rules.map((r) => hooks.scripted.matches(r));
    results.push(result);
    await hooks.onSettled?.(s.name, final, result);
  }
  return results;
}

/**
 * Ruling 11's ledger and residency invariants, as what is wrong (empty when they hold): the total within the ceiling,
 * what is held within the total, every live reservation owned by a live residency generation, and no generation from
 * an older device. Shared by the Node tests and the browser harness.
 */
export function lifecycleProblems(runtime: WorldRuntime, ledger: MemoryLedger, ceilingBytes: number): string[] {
  const out: string[] = [];
  const total = ledger.total();
  if (total > ceilingBytes) out.push(`the ledger total ${total} is above the ceiling ${ceilingBytes}`);
  const held = Object.values(ledger.held()).reduce((a, b) => a + b, 0);
  if (held > total) out.push(`the ledger holds ${held} bytes, above its total ${total}`);
  const d = runtime.debug();
  const keys = new Set(d.generations.map((g) => g.key));
  for (const r of ledger.live()) if (!keys.has(r.key)) out.push(`reservation ${r.key} has no live residency generation`);
  for (const g of d.generations) if (g.deviceGeneration !== d.deviceGeneration) out.push(`generation ${g.key} is from device ${g.deviceGeneration}, the current one is ${d.deviceGeneration}`);
  return out;
}
