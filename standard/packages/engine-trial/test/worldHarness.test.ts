/**
 * The world harness end to end in headless Chromium on SwiftShader (no GPU, no window): the host page fetches and
 * verifies every byte of the world and hands it to the sandboxed frame, which runs the stream runtime with the CPU
 * reference and its decode worker. One server (on a copy of the mini world with one tampered blob and one reference
 * file added), one browser, one page per mode.
 */
import { cpSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Frame, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCatalog, parseCatalogShard, parseWorld, type CatalogShard } from '@pof-std/contracts';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import { createDecodeService, createMemoryLedger, createTextureCodec, createWorldRuntime, memoryChunks, shardLoader, type CameraPose } from '@pof-std/engine-stream';
import { LEVELS_V1, cellAt, decodePhf1, groundHeightAt } from '@pof-std/engine-world';
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
import type { TrialHostState } from '../harness/host.ts';
import { SWIFTSHADER_ARGS } from '../src/matrix.ts';
import { startTrialServer, type TrialServer } from '../src/server.ts';

const nodeRequire = createRequire(import.meta.url);
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
/** A blob the copy holds under a name its bytes do not hash to. */
const TAMPERED = `ab${'0'.repeat(62)}`;
/** A blob the host never answers in the timeout test (an init script drops its request). */
const DROPPED = 'cd'.repeat(32);
const REF = new Uint8Array([1, 2, 3, 250, 251, 252]);
const RESULT_MS = 120_000;

function ok<T>(r: { ok: true; value: T } | { ok: false; issues: unknown }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.value;
}
const json = (rel: string): unknown => JSON.parse(readFileSync(join(MINI, rel), 'utf8'));
const blobPath = (sha: string): string => join(MINI, 'blobs', sha.slice(0, 2), sha);
const mini = (() => {
  const world = ok(parseWorld(json('world.json')));
  const catalog = ok(parseCatalog(json(world.catalog.path)));
  const shards = catalog.shards.map((s) => ok(parseCatalogShard(json(s.path))));
  const blobs = new Map<string, Uint8Array>();
  for (const dir of readdirSync(join(MINI, 'blobs'))) {
    for (const name of readdirSync(join(MINI, 'blobs', dir))) blobs.set(name, new Uint8Array(readFileSync(join(MINI, 'blobs', dir, name))));
  }
  return { world, catalog, shards, blobs };
})();

/** The spawn pose of `view=spawn`: eye height 1.7 m above the spawn cell's sim heightfield, pitch 0. */
function spawnPose(): CameraPose {
  const { world, shards } = mini;
  const g = world.grid;
  const at = cellAt(g, world.spawn.x, world.spawn.z)!;
  const shard = shards.find((s: CatalogShard) => s.x === Math.floor(at.x / g.shardCells) && s.z === Math.floor(at.z / g.shardCells))!;
  const cell = shard.cells.find((c) => c.x === at.x && c.z === at.z)!;
  const h = decodePhf1(mini.blobs.get(shard.resources[cell.sim.heightfield].sha256)!);
  if (!h.ok) throw new Error(h.detail);
  const y = groundHeightAt(h.value, world.spawn.x - (g.originX + at.x * g.cellSize), world.spawn.z - (g.originZ + at.z * g.cellSize)) + 1.7;
  return { x: world.spawn.x, y, z: world.spawn.z, yaw: world.spawn.yaw, pitch: 0, fovY: 1, near: 0.1, far: 4000 };
}

/** The same runtime as the frame's, in Node: CPU reference, LEVELS_V1, the real codec, the capture of the settled pose. */
async function nodeReference(pose: CameraPose): Promise<Uint32Array> {
  const script = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'), 'utf8');
  const wasm = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm'));
  const decode = createDecodeService(await createTextureCodec({ basisScript: script, basisWasm: new Uint8Array(wasm) }, { nodeRequire }));
  const executor = createCpuExecutor();
  const init = await executor.init({ api: 'cpu', width: 320, height: 180 });
  if (!init.ok) throw new Error(init.detail);
  const runtime = createWorldRuntime({
    world: mini.world, catalog: mini.catalog, shards: shardLoader(mini.shards), chunks: memoryChunks(mini.blobs), decode, executor, target: 'bc7',
    policy: LEVELS_V1, ledger: createMemoryLedger({ ceilingBytes: 838_860_800, headroomBytes: 67_108_864 }),
    retention: { gpu: false, meshCpu: true, textureCpu: true },
  });
  runtime.setCamera(pose);
  await runtime.settle();
  const c = await executor.capture(runtime.frame({ width: 320, height: 180 }, { cull: true }));
  return c.entityIds;
}

/** A raw GET (no URL normalisation, so `..` reaches the server as written). */
function rawGet(base: string, path: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }> {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request({ host: u.hostname, port: u.port, path, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('the world harness (headless Chromium, SwiftShader)', () => {
  let dir = '';
  let server: TrialServer;
  let browser: Browser;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pof-trial-world-'));
    cpSync(MINI, dir, { recursive: true, filter: (src) => !src.includes('.cache') });
    mkdirSync(join(dir, 'blobs', 'ab'), { recursive: true });
    writeFileSync(join(dir, 'blobs', 'ab', TAMPERED), 'these bytes do not hash to their name');
    mkdirSync(join(dir, '.refs', 'probe'), { recursive: true });
    writeFileSync(join(dir, '.refs', 'probe', 'ref.bin'), REF);
    server = await startTrialServer({ worldDir: dir });
    browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
    if (dir !== '') rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }, 60_000);

  /** Opens the host page on `query` and waits for the frame's one world result. */
  async function open(query: string, before?: (p: Page) => Promise<void>): Promise<{ page: Page; frame: Frame; state: TrialHostState }> {
    const page = await browser.newPage();
    await before?.(page);
    await page.goto(`${server.url}host.html?${query}`);
    await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
    const frame = page.frames().find((f) => f.url().includes('/world.html'));
    if (!frame) throw new Error('no world frame');
    const state = await page.evaluate(() => {
      const t = window.__trial!;
      const { world, ...rest } = t;
      const { views: _views, ...result } = world!;
      return { ...rest, world: result } as TrialHostState;
    });
    return { page, frame, state };
  }

  it('serves the world to the host page only, with ranges, and never outside its directory', async () => {
    const w = await rawGet(server.url, '/world/world.json');
    expect(w.status).toBe(200);
    expect(w.headers['access-control-allow-origin']).toBeUndefined();
    expect(JSON.parse(w.body.toString('utf8'))).toEqual(json('world.json'));
    for (const path of ['/codec/basis_transcoder.js', '/codec/basis_transcoder.wasm', '/fixtures/textures/quad16.ktx2', '/fixtures/textures/fixtures.json', '/worker/decode.ts']) {
      const r = await rawGet(server.url, path, { origin: 'null' });
      expect([path, r.status, r.headers['access-control-allow-origin']]).toEqual([path, 200, '*']);
    }
    const page = await rawGet(server.url, '/world.html?mode=views');
    expect(page.headers['content-security-policy']).toBe('sandbox allow-scripts');

    const tex = mini.catalog.resources.find((r) => r.kind === 'texture')!;
    const whole = readFileSync(blobPath(tex.sha256));
    const part = await rawGet(server.url, `/world/blobs/${tex.sha256.slice(0, 2)}/${tex.sha256}`, { range: 'bytes=100-199' });
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 100-199/${whole.length}`);
    expect(part.body.equals(whole.subarray(100, 200))).toBe(true);
    const outside = await rawGet(server.url, `/world/blobs/${tex.sha256.slice(0, 2)}/${tex.sha256}`, { range: `bytes=${whole.length}-${whole.length + 9}` });
    expect(outside.status).toBe(416);

    for (const path of ['/world/..%2f..%2fpackage.json', '/world/blobs/..%2f..%2f..%2fpackage.json', '/world/shards/..%2fworld.json', '/world/provenance.json', '/world/blobs/00/missing']) {
      expect([path, (await rawGet(server.url, path)).status]).toEqual([path, 404]);
    }
  });

  it('hands chunks, documents and references to the frame and refuses what it must', async () => {
    const { page, frame, state } = await open('mode=services&world=mini&executor=cpu&chunkTimeoutMs=800', async (p) => {
      await p.addInitScript((dropped: string) => {
        // Registered before the host's own listener: the host never sees these two requests.
        window.addEventListener('message', (e: MessageEvent) => {
          const d = e.data as { kind?: string; sha256?: string; path?: string } | null;
          if ((d?.kind === 'pof.chunk-request' && d.sha256 === dropped) || (d?.kind === 'pof.doc-request' && d.path === 'never.json')) e.stopImmediatePropagation();
        });
      }, DROPPED);
    });
    try {
      expect(state.world).toMatchObject({ kind: 'pof.trial-world-result', mode: 'services', status: 'pass', origin: 'null' });
      expect(await page.evaluate(() => document.querySelector('iframe')?.getAttribute('sandbox'))).toBe(GAME_FRAME_SANDBOX);

      const field = mini.catalog.resources.find((r) => r.kind === 'heightfield')!;
      const tex = mini.catalog.resources.find((r) => r.kind === 'texture' && r.levels.length > 2);
      if (!tex || tex.kind !== 'texture') throw new Error('no texture');
      const levels = tex.levels.slice(1);
      const offset = Math.min(...levels.map((l) => l.offset));
      const end = Math.max(...levels.map((l) => l.offset + l.bytes));
      const range = { offset, bytes: end - offset, levels: levels.map((l) => ({ offset: l.offset, bytes: l.bytes, sha256: l.sha256 })) };
      const badRange = { ...range, levels: [{ ...range.levels[0], sha256: TAMPERED }] };
      const answers = await frame.evaluate(async ([fieldSha, texSha, tampered, dropped, r, bad]) => {
        const f = window.__worldFrame!;
        const settle = async <T>(p: Promise<T>): Promise<T | string> => p.catch((e: unknown) => `rejected: ${e instanceof Error ? e.message : String(e)}`);
        const bytes = (p: Promise<Uint8Array>) => settle(p.then((b) => Array.from(b)));
        // The two requests the host never answers time out together, while the others are answered.
        const dropping = settle(f.chunks.get(dropped));
        const ignoring = settle(f.docs.get('never.json'));
        return {
          whole: await bytes(f.chunks.get(fieldSha)),
          ranged: await bytes(f.chunks.get(texSha, r)),
          tampered: await settle(f.chunks.get(tampered)),
          badLevel: await settle(f.chunks.get(fieldSha, bad)),
          missing: await settle(f.chunks.get('ee'.repeat(32))),
          dropped: await dropping,
          world: await settle(f.docs.get('world.json')),
          unserved: await settle(f.docs.get('provenance.json')),
          wrongSha: await settle(f.docs.get('world.json', 'ab'.repeat(32))),
          neverAnswered: await ignoring,
          ref: await bytes(f.refs.get('probe/ref.bin')),
          refOutside: await settle(f.refs.get('../world.json')),
          directRead: await fetch('/world/world.json').then((x) => `read ${x.type} ${x.status}`, () => 'rejected'),
        };
      }, [field.sha256, tex.sha256, TAMPERED, DROPPED, range, badRange] as const);

      expect(answers.whole).toEqual(Array.from(mini.blobs.get(field.sha256)!));
      expect(answers.ranged).toEqual(Array.from(mini.blobs.get(tex.sha256)!.subarray(offset, end)));
      expect(answers.tampered).toMatch(/^rejected: hash: /);
      expect(answers.badLevel).toMatch(/^rejected: hash: /);
      expect(answers.missing).toMatch(/^rejected: missing: /);
      expect(answers.dropped).toMatch(/^rejected: missing: timeout/);
      expect(JSON.parse(answers.world as string)).toEqual(json('world.json'));
      expect(answers.unserved).toMatch(/^rejected: missing: /);
      expect(answers.wrongSha).toMatch(/^rejected: hash: /);
      expect(answers.neverAnswered).toMatch(/^rejected: missing: timeout/);
      expect(answers.ref).toEqual(Array.from(REF));
      expect(answers.refOutside).toMatch(/^rejected: missing: /);
      // The frame cannot read the world itself (no CORS header for an opaque origin); the host page can.
      expect(answers.directRead).toBe('rejected');
      expect(await page.evaluate(() => fetch('/world/world.json').then((r) => r.status))).toBe(200);

      // A request from any window but the frame, or with an origin other than 'null', is ignored and counted.
      const counted = await page.evaluate(async (sha: string) => {
        const before = { ...window.__trial!.services!.chunks };
        const data = { kind: 'pof.chunk-request', id: 999, sha256: sha };
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: window }));
        const frameWindow = document.querySelector('iframe')!.contentWindow!;
        window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source: frameWindow }));
        await new Promise((r) => setTimeout(r, 50));
        return { before, after: { ...window.__trial!.services!.chunks } };
      }, field.sha256);
      expect(counted.after.ignored - counted.before.ignored).toBe(2);
      expect(counted.after.requests).toBe(counted.before.requests);
      const services = await page.evaluate(() => window.__trial!.services!);
      // whole, ranged, tampered, bad level, missing (the dropped one never reached the host)
      expect(services.chunks).toMatchObject({ requests: 5, refused: 3 });
      expect(services.chunks.bytes).toBe(mini.blobs.get(field.sha256)!.length + (end - offset));
      expect(services.docs).toMatchObject({ requests: 3, refused: 2 });
      expect(services.refs).toMatchObject({ requests: 2, refused: 1 });
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('the decode worker starts in the opaque frame and answers what the in-process service answers', async () => {
    const { page, frame } = await open('mode=services&world=mini&executor=cpu');
    try {
      const r = await frame.evaluate(async () => {
        const f = window.__worldFrame!;
        const proofs = {
          origin: self.origin,
          newFunction: (new Function('return 6 * 7') as () => number)(),
          // The smallest valid module: magic and version.
          wasm: (await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))).instance instanceof WebAssembly.Instance,
        };
        const worker = await f.startDecodeWorker();
        if (typeof worker === 'string') return { proofs, worker };
        // createTextureCodec in the frame runs Basis through new Function and three's ZSTDDecoder.init() (a data: URL fetch).
        const local = await f.inProcessDecode();
        const { descriptor, blob } = await f.fixture('quad16');
        const same: boolean[] = [];
        for (const target of ['bc7', 'astc4x4', 'etc2', 'rgba8'] as const) {
          const a = await local.texture(blob.slice(), true, descriptor, 0, target);
          const b = await worker.service.texture(blob.slice(), true, descriptor, 0, target);
          same.push(a.levels.length === b.levels.length && a.levels.every((l, k) => l.length === b.levels[k].length && l.every((v, i) => v === b.levels[k][i])));
        }
        worker.close();
        return { proofs, worker: 'started', same };
      });
      expect(r.proofs).toEqual({ origin: 'null', newFunction: 42, wasm: true });
      expect(r.worker).toBe('started');
      expect(r.same).toEqual([true, true, true, true]);
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('mode=conformance runs every step on fixtures decoded by the worker; route waits for task 15', async () => {
    const { page, state } = await open('mode=conformance&world=mini&executor=cpu');
    try {
      const r = state.world!;
      expect(r).toMatchObject({ mode: 'conformance', status: 'pass', detail: '', decode: 'worker', target: 'bc7' });
      expect(r.conformance!.filter((s) => !s.ok)).toEqual([]);
      // The CPU reference draws no textures, so the colours that need texels are skipped on its feature, and it says so.
      for (const name of ['textured', 'roles', 'replace-texture', 'failed-replace']) {
        expect(r.conformance!.find((s) => s.name === name)?.detail).toBe('colours not checked: the executor draws no textures');
      }
    } finally {
      await page.close();
    }
    // route and timed share one branch; one page shows it.
    const later = await open('mode=route&world=mini&executor=cpu');
    await later.page.close();
    expect(later.state.world).toMatchObject({ mode: 'route', status: 'fail', detail: 'mode not implemented until task 15' });
  }, RESULT_MS);

  it('mode=late on the mini world passes every invariant with the decode worker; step 3 is skipped with its note', async () => {
    const { page, state } = await open('mode=late&world=mini&executor=cpu');
    try {
      const r = state.world!;
      expect(r.detail).toBe('');
      expect(r).toMatchObject({ mode: 'late', status: 'pass', origin: 'null', decode: 'worker', target: 'bc7' });
      expect(r.late!.problems).toEqual([]);
      expect(r.late!.heldNothing).toEqual([]);
      expect(r.late!.steps.map((s) => s.name)).toEqual(['settle-at-start', 'late-detail', 'shard-border', 'there-and-back', 'refused-batch', 'teleport']);
      expect(r.late!.steps[2].note).toBe('skipped: the grid has one shard');
      expect(r.late!.steps[0].coldTicks).toBeLessThan(r.late!.steps[0].ticks);
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('mode=views at the spawn gives the ids of a Node run of the same runtime and pose, and no coverage problem', async () => {
    const pose = spawnPose();
    const want = await nodeReference(pose);
    const { page, state } = await open('mode=views&world=mini&executor=cpu&view=spawn');
    try {
      const r = state.world!;
      expect(r.detail).toBe('');
      expect(r).toMatchObject({ mode: 'views', status: 'pass', origin: 'null', decode: 'worker', target: 'bc7' });
      const got = await page.evaluate(() => {
        const v = window.__trial!.world!.views!;
        return { pose: v.pose, ids: Array.from(v.entityIds), depth: v.depth.length, coverage: v.coverage, lifecycle: v.lifecycle, settled: v.stats.reconcile.equal };
      });
      expect(got.pose).toEqual(pose);
      expect(got.coverage).toEqual([]);
      expect(got.lifecycle).toEqual([]);
      expect(got.depth).toBe(320 * 180);
      expect(got.ids.filter((e) => e !== 0).length).toBeGreaterThan(0);
      expect(got.ids).toEqual(Array.from(want));
    } finally {
      await page.close();
    }
  }, RESULT_MS);
});
