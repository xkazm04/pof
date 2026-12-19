/**
 * The world harness end to end in headless Chromium on SwiftShader (no GPU, no window): the host page fetches and
 * verifies every byte of the world and hands it to the sandboxed frame, which runs the stream runtime with the CPU
 * reference and its decode worker. One server (on a copy of the mini world with one tampered blob, one reference file
 * and the CPU references of its `rural-fast` route added), one browser, one page per mode.
 */
import { createHash } from 'node:crypto';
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
import { serviceUrl } from '../harness/chunkHost.ts';
import type { TrialHostState } from '../harness/host.ts';
import { SWIFTSHADER_ARGS } from '../src/matrix.ts';
import { writeReferences } from '../src/references.ts';
import { startTrialServer, type TrialServer } from '../src/server.ts';
import { CAMERA, REFERENCE_SIZE } from '../src/views.ts';

const nodeRequire = createRequire(import.meta.url);
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
/** A blob the copy holds under a name its bytes do not hash to. */
const TAMPERED = `ab${'0'.repeat(62)}`;
/** A blob the host never answers in the timeout test (an init script drops its request). */
const DROPPED = 'cd'.repeat(32);
const REF = new Uint8Array([1, 2, 3, 250, 251, 252]);
/** The policy id of `radii=2,1,3`: LEVELS_V1's radii, so the walk is the same, but a reference folder of its own. */
const TAMPERED_POLICY = 'levels-v1-radii-2-1-3';
const RESULT_MS = 120_000;
/** The committed fixture's file `rel` by vite's absolute-path route, as the frame could name it. */
const fsUrl = (rel: string): string => `/@fs/${MINI.replace(/\\/g, '/').replace(/^\//, '')}${rel}`;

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

const LENS = { fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };

/** The spawn pose of `view=spawn`: `CAMERA.eyeHeight` above the spawn cell's sim heightfield, pitch 0, the reference lens. */
function spawnPose(): CameraPose {
  const { world, shards } = mini;
  const g = world.grid;
  const at = cellAt(g, world.spawn.x, world.spawn.z)!;
  const shard = shards.find((s: CatalogShard) => s.x === Math.floor(at.x / g.shardCells) && s.z === Math.floor(at.z / g.shardCells))!;
  const cell = shard.cells.find((c) => c.x === at.x && c.z === at.z)!;
  const h = decodePhf1(mini.blobs.get(shard.resources[cell.sim.heightfield].sha256)!);
  if (!h.ok) throw new Error(h.detail);
  const y = groundHeightAt(h.value, world.spawn.x - (g.originX + at.x * g.cellSize), world.spawn.z - (g.originZ + at.z * g.cellSize)) + CAMERA.eyeHeight;
  return { x: world.spawn.x, y, z: world.spawn.z, yaw: world.spawn.yaw, pitch: 0, ...LENS };
}

/** The same runtime as the frame's, in Node: CPU reference, LEVELS_V1, the real codec, the capture of the settled pose. */
async function nodeReference(pose: CameraPose): Promise<Uint32Array> {
  const script = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.js'), 'utf8');
  const wasm = readFileSync(nodeRequire.resolve('three/examples/jsm/libs/basis/basis_transcoder.wasm'));
  const decode = createDecodeService(await createTextureCodec({ basisScript: script, basisWasm: new Uint8Array(wasm) }, { nodeRequire }));
  const executor = createCpuExecutor();
  const init = await executor.init({ api: 'cpu', width: REFERENCE_SIZE.width, height: REFERENCE_SIZE.height });
  if (!init.ok) throw new Error(init.detail);
  const runtime = createWorldRuntime({
    world: mini.world, catalog: mini.catalog, shards: shardLoader(mini.shards), chunks: memoryChunks(mini.blobs), decode, executor, target: 'bc7',
    policy: LEVELS_V1, ledger: createMemoryLedger({ ceilingBytes: 838_860_800, headroomBytes: 67_108_864 }),
    retention: { gpu: false, meshCpu: true, textureCpu: true },
  });
  runtime.setCamera(pose);
  await runtime.settle();
  const c = await executor.capture(runtime.frame(REFERENCE_SIZE, { cull: true }));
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
    // The CPU references of the mini world's rural-fast route (three poses), as phase2 refs writes them for the trial world.
    await writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'route' });
    // The same references under the policy `radii=2,1,3` names (LEVELS_V1's own radii under another id), with route-001's
    // ids changed: a 10 x 10 block of an entity no capture has, and its index sha256 updated, so the frame reads it as a
    // valid reference that the capture cannot match.
    const tampered = join(dir, '.refs', TAMPERED_POLICY);
    cpSync(join(dir, '.refs', LEVELS_V1.id), tampered, { recursive: true });
    const index = JSON.parse(readFileSync(join(tampered, 'index.json'), 'utf8')) as { policy: string; entries: { id: string; file: string; sha256: string }[] };
    index.policy = TAMPERED_POLICY;
    const entry = index.entries.find((e) => e.id === 'route-001')!;
    const bin = readFileSync(join(tampered, entry.file));
    for (let y = 80; y < 90; y++) for (let x = 150; x < 160; x++) bin.writeUInt32LE(4_000_000_000, (y * REFERENCE_SIZE.width + x) * 4);
    writeFileSync(join(tampered, entry.file), bin);
    entry.sha256 = createHash('sha256').update(bin).digest('hex');
    writeFileSync(join(tampered, 'index.json'), JSON.stringify(index));
    server = await startTrialServer({ worldDir: dir });
    browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
    if (dir !== '') rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }, 60_000);

  /** Opens the host page on `query` and waits for the frame's one world result. */
  async function open(query: string, before?: (p: Page) => Promise<void>, on: TrialServer = server): Promise<{ page: Page; frame: Frame; state: TrialHostState }> {
    const page = await browser.newPage();
    await before?.(page);
    await page.goto(`${on.url}host.html?${query}`);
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

    for (const path of [
      '/world/..%2f..%2fpackage.json', '/world/blobs/..%2f..%2f..%2fpackage.json', '/world/provenance.json',
      '/world/blobs/00/missing', '/world/blobs/..%2fprovenance.json', '/world/.refs/..%2fprovenance.json', '/world/.refs/..%2f..%2fpackage.json',
    ]) {
      expect([path, (await rawGet(server.url, path)).status]).toEqual([path, 404]);
    }
    // The pattern is decided by the resolved file: an escaped separator that lands on world.json serves world.json
    // (to the host only, like /world/world.json), never a file outside the five patterns.
    const landed = await rawGet(server.url, '/world/shards/..%2fworld.json');
    expect([landed.status, landed.headers['access-control-allow-origin']]).toEqual([200, undefined]);
    expect(landed.body.equals(w.body)).toBe(true);
    // The committed fixture is unreadable by any other route, even while a copy of it is the world being served.
    for (const rel of ['world.json', 'catalog.json', `blobs/${tex.sha256.slice(0, 2)}/${tex.sha256}`]) {
      const r = await rawGet(server.url, fsUrl(rel), { origin: 'null' });
      expect([rel, r.status, r.headers['access-control-allow-origin']]).toEqual([rel, 403, undefined]);
    }
  });

  it('every service path is plain and stays under its own prefix after URL normalisation', () => {
    const base = 'http://127.0.0.1:1/';
    expect(serviceUrl(base, '/world/.refs/', 'probe/ref.bin')?.pathname).toBe('/world/.refs/probe/ref.bin');
    expect(serviceUrl(base, '/world/', 'shards/0_0.json')?.pathname).toBe('/world/shards/0_0.json');
    for (const rel of ['%2e%2e/world.json', '.%2e/world.json', '%2E%2E/%2E%2E/package.json', '..%2fworld.json', '../world.json', 'a/../../x', 'a\\b', 'a\0b', '', '/abs', 'a//b']) {
      expect([rel, serviceUrl(base, '/world/.refs/', rel)]).toEqual([rel, undefined]);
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
          refEscaped: await settle(f.refs.get('%2e%2e/world.json')),
          refSlash: await settle(f.refs.get('..%2fworld.json')),
          docEscaped: await settle(f.docs.get('%2e%2e/world.json')),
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
      expect(answers.refEscaped).toMatch(/^rejected: missing: .*not a plain relative path/);
      expect(answers.refSlash).toMatch(/^rejected: missing: .*not a plain relative path/);
      expect(answers.docEscaped).toMatch(/^rejected: missing: /);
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
      expect(services.docs).toMatchObject({ requests: 4, refused: 3 });
      expect(services.refs).toMatchObject({ requests: 4, refused: 3 });

      // The decode worker, on the same page.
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

  it('mode=conformance runs every step on fixtures decoded by the worker', async () => {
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
  }, RESULT_MS);

  it('mode=route walks the route twice with one executor life, every pose matching its reference, and leaves nothing after the release', async () => {
    const { page, state } = await open('mode=route&world=mini&executor=cpu&passes=2');
    try {
      const r = state.world!;
      expect(r.detail).toBe('');
      expect(r).toMatchObject({ mode: 'route', status: 'pass', origin: 'null', decode: 'worker', target: 'bc7' });
      const route = r.route!;
      expect(route).toMatchObject({ route: 'rural-fast', poses: 3, highWaterRatio: 'unmeasured', captures: [] });
      expect(route.thresholds.frozen).toBe(false);
      expect(route.passes.map((p) => [p.pass, p.passed, p.failed])).toEqual([[1, 3, 0], [2, 3, 0]]);
      for (const p of route.passes) {
        expect(p.transitions.map((t) => t.id)).toEqual(['route-000', 'route-001', 'route-002']);
        for (const t of p.transitions) {
          expect([t.id, t.why]).toEqual([t.id, []]);
          expect(t).toMatchObject({ pass: true, settled: true, coverage: [], coverageProblems: 0, drawHashEqual: true, lifecycle: [] });
          expect(t.comparison).toMatchObject({ pass: true, why: [], idDiff: 0, shrunkEntities: [] });
          expect(t.ticks).toBeGreaterThan(0);
          expect(t.ledgerTotal).toBeGreaterThan(0);
          expect(t.resourceBytes.meshCpu).toBeGreaterThan(0);
        }
        // The CPU reference reports no GPU entries and no kernel: those figures are absent, never zero.
        expect(p).toMatchObject({ contentHighWater: 'unmeasured', wasmMemory: 'unmeasured' });
        expect(p.boundaries).toMatchObject({ batchCopyBytes: 'unmeasured', batchStagedBytes: 'unmeasured' });
        expect(p.ledgerPeakTotal).toBeGreaterThan(0);
        expect(p.ledgerPeakTotal).toBeLessThanOrEqual(838_860_800);
      }
      const [one, two] = route.passes;
      // Pass 1 starts cold and loads everything; pass 2 continues the same executor and runtime with nothing released.
      expect(one.ledgerAtStart).toBe(0);
      expect(one.boundaries.fetches).toBeGreaterThan(0);
      expect(one.boundaries.resourceBatches).toBeGreaterThan(0);
      expect(one.counters.firstAdmissionBytes).toBeGreaterThan(0);
      expect(two.ledgerAtStart).toBeGreaterThan(0);
      expect(two.seqAtStart).toBe(one.seqAtEnd);
      expect(two.counters.firstAdmissionBytes).toBe(0);
      expect(route.release).toEqual({ liveReservations: 0, ledgerTotal: 0, meshGpu: 'unmeasured', textureGpu: 'unmeasured', meshCpu: 0, textureCpu: 0, lifecycle: [], zero: true });
      // The whole mini route, twice; but the CPU reference has no GPU entries, so the 2 % rule is unmeasured and the run
      // is no exit-check pass although its status is pass.
      expect(route.exitCheck).toEqual({ complete: true, twoPasses: true, highWaterWithin2Pct: 'unmeasured', refusedAtCeiling: 0, pass: false });
      expect(one.reconcile).toMatchObject({ equal: true });
      expect('variantGpu' in one.reconcile).toBe(false);
      expect(route.notes.length).toBeGreaterThan(0);
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('a limited run and a single-pass run answer status pass and are never exit-check passes', async () => {
    const limited = await open('mode=route&world=mini&executor=cpu&passes=2&limit=2');
    const single = await open('mode=route&world=mini&executor=cpu&passes=1');
    await limited.page.close();
    await single.page.close();
    expect([limited.state.world!.status, limited.state.world!.detail]).toEqual(['pass', '']);
    expect(limited.state.world!.route!).toMatchObject({ poses: 2, fullPoses: 3 });
    expect(limited.state.world!.route!.exitCheck).toMatchObject({ complete: false, twoPasses: true, pass: false });
    expect([single.state.world!.status, single.state.world!.detail]).toEqual(['pass', '']);
    expect(single.state.world!.route!.exitCheck).toEqual({ complete: true, twoPasses: false, highWaterWithin2Pct: 'unmeasured', refusedAtCeiling: 0, pass: false });
  }, RESULT_MS);

  it('mode=route reports a pose whose comparison fails as failing, naming it, while the other poses pass', async () => {
    const { page, state } = await open('mode=route&world=mini&executor=cpu&passes=1&radii=2,1,3');
    try {
      const r = state.world!;
      expect(r).toMatchObject({ mode: 'route', status: 'fail', policy: { id: TAMPERED_POLICY } });
      expect(r.detail).toMatch(/^pass 1 route-001: comparison: .*missing entities 4000000000/);
      const p = r.route!.passes[0];
      expect(p.transitions.map((t) => [t.id, t.pass])).toEqual([['route-000', true], ['route-001', false], ['route-002', true]]);
      expect(p.transitions[1].comparison).toMatchObject({ pass: false, missingEntities: [4000000000] });
      expect(r.route!.exitCheck.pass).toBe(false);
      // The failing pose sent its capture for diagnosis.
      expect(r.route!.captures.map((c) => [c.pass, c.id])).toEqual([[1, 'route-001']]);
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('mode=route reports a pass whose pose cannot settle as failing, naming the pose, and still releases everything', async () => {
    const { page, state } = await open('mode=route&world=mini&executor=cpu&passes=1&limit=2&settleTicks=1');
    try {
      const r = state.world!;
      expect(r).toMatchObject({ mode: 'route', status: 'fail' });
      expect(r.detail).toMatch(/^pass 1 route-000: did not settle: not settled after 1 ticks/);
      const p = r.route!.passes[0];
      expect(p.transitions[0]).toMatchObject({ id: 'route-000', pass: false, settled: false, ticks: 1, comparison: 'unmeasured', coverage: 'unmeasured', drawHashEqual: 'unmeasured' });
      expect(p.failed).toBeGreaterThan(0);
      expect(r.route!.release).toMatchObject({ liveReservations: 0, ledgerTotal: 0, zero: true });
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('mode=late on the mini world passes every invariant with the decode worker; step 3 is skipped with its note', async () => {
    const { page, state } = await open('mode=late&world=mini&executor=cpu&radii=0,0,0');
    try {
      const r = state.world!;
      expect(r.detail).toBe('');
      expect(r).toMatchObject({ mode: 'late', status: 'pass', origin: 'null', decode: 'worker', target: 'bc7' });
      expect(r.late!.problems).toEqual([]);
      expect(r.late!.heldNothing).toEqual([]);
      expect(r.late!.steps.map((s) => s.name)).toEqual(['settle-at-start', 'late-detail', 'shard-border', 'there-and-back', 'refused-batch', 'teleport']);
      expect(r.late!.steps[2].note).toBe('skipped: the grid has one shard');
      expect(r.late!.steps[0].coldTicks).toBeLessThan(r.late!.steps[0].ticks);
      expect(r.policy).toMatchObject({ detailRadiusCells: 0, cellRadiusShards: 0, coarseRadiusShards: 0 });
      expect(r.late!.refusedInStep).toBeGreaterThan(0);
      // The release after the last step left nothing (the CPU executor omits the GPU entries: unmeasured, held 0).
      expect(r.late!.release).toEqual({
        liveReservations: 0, ledgerTotal: 0, meshGpu: 'unmeasured', textureGpu: 'unmeasured', meshCpu: 0, textureCpu: 0, lifecycle: [], zero: true,
      });
      expect(r.late!.failures.batch).toBeGreaterThanOrEqual(r.late!.refusedInStep);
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
      expect(got.depth).toBe(REFERENCE_SIZE.width * REFERENCE_SIZE.height);
      expect(got.ids.filter((e) => e !== 0).length).toBeGreaterThan(0);
      expect(got.ids).toEqual(Array.from(want));
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('mode=views takes a query pose as given and adds the reference lens; colour=1 carries the colour', async () => {
    // The numbers of an outdoor-views.json pose: position, yaw and pitch in radians; the harness adds the lens.
    const q = { x: 40.5, y: 30.25, z: 20.75, yaw: 0.4, pitch: -0.6 };
    const want = await nodeReference({ ...q, ...LENS });
    const { page, state } = await open(`mode=views&world=mini&executor=cpu&colour=1&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}`);
    try {
      expect(state.world).toMatchObject({ mode: 'views', status: 'pass', detail: '' });
      const got = await page.evaluate(() => {
        const v = window.__trial!.world!.views!;
        return { pose: v.pose, ids: Array.from(v.entityIds), color: v.color?.length };
      });
      expect(got.pose).toEqual({ ...q, fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far });
      expect(got.color).toBe(REFERENCE_SIZE.width * REFERENCE_SIZE.height * 4);
      expect(got.ids).toEqual(Array.from(want));
    } finally {
      await page.close();
    }
  }, RESULT_MS);

  it('the committed fixture served in place: the frame cannot read it through vite, and a coverage shard that cannot load fails views', async () => {
    const inPlace = await startTrialServer({ worldDir: MINI });
    const shardPath = mini.catalog.shards[0].path;
    const tex = mini.catalog.resources.find((r) => r.kind === 'texture')!;
    try {
      const { page, frame, state } = await open('mode=views&world=mini&executor=cpu&view=spawn&chunkTimeoutMs=800', async (p) => {
        await p.addInitScript((path: string) => {
          // The runtime's own load of the shard goes through; the coverage loader's later request for it is dropped.
          let seen = 0;
          window.addEventListener('message', (e: MessageEvent) => {
            const d = e.data as { kind?: string; path?: string } | null;
            if (d?.kind === 'pof.doc-request' && d.path === path && ++seen > 1) e.stopImmediatePropagation();
          });
        }, shardPath);
      }, inPlace);
      try {
        expect(state.world).toMatchObject({ mode: 'views', status: 'fail' });
        expect(state.world!.detail).toContain(`coverage: shard (0, 0) (${shardPath}) could not be loaded: missing: timeout`);
        const reads = await frame.evaluate(async (urls: string[]) =>
          Promise.all(urls.map((u) => fetch(u).then((r) => `read ${r.status}`, () => 'rejected'))), [fsUrl('world.json'), fsUrl('catalog.json'), fsUrl(`blobs/${tex.sha256.slice(0, 2)}/${tex.sha256}`)]);
        expect(reads).toEqual(['rejected', 'rejected', 'rejected']);
        const host = await page.evaluate(async (blob: string) =>
          Promise.all(['/world/world.json', '/world/catalog.json', blob].map((u) => fetch(u).then((r) => r.status))), `/world/blobs/${tex.sha256.slice(0, 2)}/${tex.sha256}`);
        expect(host).toEqual([200, 200, 200]);
      } finally {
        await page.close();
      }
    } finally {
      await inPlace.close();
    }
  }, RESULT_MS);
});
