/**
 * Test doubles: a codec that loads no Basis, a chunk source over memory, an executor that records what it was given,
 * and a small synthetic world the fake codec can serve. No Node import: they run in a page as well as in a test.
 */
import type { Catalog, CatalogShard, CellEntry, HeightfieldResource, LayerEntry, MaterialEntry, MeshResource, Placement, TextureResource, World } from '@pof-std/contracts';
import {
  BUSY_DETAIL, DEFAULT_EXECUTOR_CAPACITY, TEXTURE_TARGETS, createRenderWorld, createResourceLedger, levelBytes, materialReady, notInitialised, planDraw, stageResources,
  type Capture, type Executor, type ExecutorStats, type MaterialCommand, type MeshCommand, type RenderWorld, type RenderWorldView, type ResourceBatch,
  type ResourceLedger, type TextureCommand, type WorldChangeBatch,
} from '@pof-std/engine-render3d';
import { PMS1_MAGIC, encodePhf1 } from '@pof-std/engine-world';
import { chunkError, isChunkRequest, type ChunkSource } from './chunks.ts';
import type { TextureCodec } from './codec.ts';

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
      return m && { mesh: m, lods: m.lods.length, parts: m.lods[0].parts.length / 2 };
    }, (id) => {
      const m = st.materials.get(id);
      return m && { material: m, ready: materialReady(m.textures, st.textures) };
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
      return { ok: true, info: { executor: 'cpu', api: init.api, adapter: 'recording', features: ['recording'], textureTargets: [...TEXTURE_TARGETS], maxTextureSize: 8192 } };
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
    baseColor, normalSpace: 'none', vertexColor, alpha: 'opaque', wrap: 'clamp', uvScale: [1, 1], uvOffset: [0, 0],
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
        format: 'pof.catalog-shard/1', world: 'synthetic', revision: 1, x: sx, z: sz, resources, materials,
        coarse: { resources: [0, 1], terrain: { heightfield: 0, stride: 1, material: 0, entity: SHARD_ENTITY + sz * shardsPerSide + sx }, placements: [] },
        cells: cellEntries,
      });
    }
  }
  const catalog: Catalog = {
    format: 'pof.catalog/1', world: 'synthetic', revision: 1,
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
