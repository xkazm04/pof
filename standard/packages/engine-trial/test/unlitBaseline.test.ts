/**
 * A runtime without a look draws exactly what it drew before the runtime learned to light (phase 3 Task 9, ruling 2):
 * on the committed mini world, settled at three poses, the encoded frames (PFR3) and the boundary ids the trace names
 * (instances with their mesh and material ids, resources with the texture ids a material names) are pinned to digests
 * taken before that change. The mini world is catalog revision 2 with material families, so this also shows that a
 * material key that grew by kind, family, coverage and cutoff gives every material the id it had (no two of its
 * materials differ only in those fields).
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import { encodeFrame } from '@pof-std/engine-render3d';
import { createDecodeService, createMemoryLedger, createTextureCodec, createWorldRuntime, shardLoader, type CameraPose, type ChunkSource, type DecodeService } from '@pof-std/engine-stream';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';

const nodeRequire = createRequire(import.meta.url);
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const json = (rel: string): unknown => JSON.parse(readFileSync(join(MINI, rel), 'utf8'));
function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
const world = ok(parseWorld(json('world.json')));
const catalog = ok(parseCatalog(json(world.catalog.path)));
const shards = catalog.shards.map((s) => ok(parseCatalogShard(json(s.path))));
const blobs = new Map<string, Uint8Array>();
for (const dir of readdirSync(join(MINI, 'blobs'))) {
  for (const name of readdirSync(join(MINI, 'blobs', dir))) blobs.set(name, new Uint8Array(readFileSync(join(MINI, 'blobs', dir, name))));
}
const policy: LevelPolicy = { ...LEVELS_V1, id: 'radii-1', detailRadiusCells: 1, cellRadiusShards: 1, coarseRadiusShards: 1 };
/** Answers in microtasks without hashing, and every tick waits for all work, so ticks, handles and frames repeat exactly. */
const instantChunks: ChunkSource = {
  get(sha256, range) {
    const b = blobs.get(sha256);
    if (!b) return Promise.reject(new Error(`missing: ${sha256}`));
    return Promise.resolve(range ? b.slice(range.offset, range.offset + range.bytes) : b.slice());
  },
};
const sha = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

/** Digests taken with the runtime of master at 980f790d6, before the runtime passed any lighting field. */
const BEFORE = {
  frames: '0bebfecb8a037d978738c05aa17b6d6cc82cce3573e2d2e1f1c87ea72aa99ab8',
  trace: '8fecd36f5cf8705c896d4380bbae894c77d31be464e2473b59aa34b5d6269220',
};

describe('a runtime without a look, on the mini world', () => {
  let decode: DecodeService;
  beforeAll(async () => {
    const script = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'), 'utf8');
    const wasm = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm'));
    decode = createDecodeService(await createTextureCodec({ basisScript: script, basisWasm: new Uint8Array(wasm.buffer, wasm.byteOffset, wasm.byteLength) }, { nodeRequire }));
  });

  it('encodes the same frames and names the same boundary ids as before the runtime could light', async () => {
    const executor = createCpuExecutor();
    const init = await executor.init({ api: 'cpu', width: 48, height: 48 });
    if (!init.ok) throw new Error(init.detail);
    const runtime = createWorldRuntime({
      world, catalog, shards: shardLoader(shards), chunks: instantChunks, decode, executor, target: 'bc7', policy, wait: (all) => Promise.all(all),
      ledger: createMemoryLedger({ ceilingBytes: 256 << 20, headroomBytes: 0 }), retention: { gpu: false, meshCpu: true, textureCpu: true },
    });
    const poses: CameraPose[] = [
      { x: world.spawn.x, y: world.spawn.y + 6, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.3, fovY: 1, near: 0.1, far: 500 },
      { x: 32, y: 60, z: 32, yaw: 0, pitch: -Math.PI / 2, fovY: 0.6, near: 0.5, far: 500 },
      { x: 50, y: 60, z: 10, yaw: 0, pitch: -Math.PI / 2, fovY: 0.6, near: 0.5, far: 500 },
    ];
    const frames = createHash('sha256');
    const traces: unknown[] = [];
    for (const pose of poses) {
      runtime.setCamera(pose);
      expect((await runtime.settle()).settled).toBe(true);
      for (const cull of [true, false]) frames.update(new Uint8Array(encodeFrame(runtime.frame({ width: 48, height: 48 }, { cull }))));
      const t = runtime.trace();
      traces.push({ instances: t.instances, resources: t.resources });
    }
    const got = { frames: frames.digest('hex'), trace: sha(JSON.stringify(traces)) };
    expect(got).toEqual(BEFORE);
  });
});
