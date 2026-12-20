/**
 * The Rust/wgpu kernel (`standard/kernels/poof-kernel`, built by `npm run trial:kernel`) through the probe harness.
 *  - Without the build output the wgpu cell is `not-built` with the command to run (headless SwiftShader, no GPU).
 *  - With it, the real-GPU cases run in installed Chrome with `POF_TRIAL_GPU=1` (a visible window for a few
 *    seconds); otherwise they are skipped with the reason shown.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { buildProbeScene, encodeResources } from '@pof-std/engine-render3d';
import { SWIFTSHADER_ARGS, runMatrix } from '../src/matrix.ts';
import { startTrialServer } from '../src/server.ts';
import { expectAllChecks } from './checks.ts';

const ENABLED = process.env.POF_TRIAL_GPU === '1';
const PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BUILT = existsSync(`${PKG}poof_kernel.js`) && existsSync(`${PKG}poof_kernel_bg.wasm`);
const NOT_BUILT = 'the kernel is not built (standard/kernels/poof-kernel/pkg/ is missing): run npm run trial:kernel';
/**
 * Ruling R9 of the phase 3 plan: the adapter speaks boundary version 3 from Task 8 on, and the kernel's Rust source stays
 * at boundary 2 until Task 13, so every built kernel is refused at init as a stale build. The tests below that need a
 * built kernel to draw expect that refusal instead; Task 13 rebuilds the kernel and restores their drawing assertions
 * (they are in this file's history, at commit 49a2b4caf, and the helpers they use are kept below).
 */
const STALE = 'kernel was built for boundary version 2, this adapter speaks boundary version 3; rebuild with npm run trial:kernel';

describe('engine-exec-wgpu: the kernel files', () => {
  it('the server answers /kernel/ only from pkg/, and 404 for what is not there', async () => {
    const server = await startTrialServer();
    try {
      const get = (p: string) => fetch(`${server.url}${p}`, { method: 'HEAD' });
      expect((await get('kernel/poof_kernel_bg.wasm')).status).toBe(BUILT ? 200 : 404);
      if (BUILT) {
        const r = await get('kernel/poof_kernel_bg.wasm');
        expect(r.headers.get('content-type')).toBe('application/wasm');
        expect(r.headers.get('access-control-allow-origin')).toBe('*');
      }
      expect((await get('kernel/..%2f..%2f..%2fpackage.json')).status).toBe(404); // standard/package.json, outside pkg/
      expect((await get('kernel/missing.wasm')).status).toBe(404);
      expect((await get('kernel/%E0%A4%A')).status).toBe(404);
    } finally {
      await server.close();
    }
  }, 60_000);

  it('a registered kernel without its build output is not-built, with the command to run', async ({ skip }) => {
    if (BUILT) skip('the kernel is built, so the not-built path cannot be observed: remove standard/kernels/poof-kernel/pkg/ to run it');
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgpu'], executors: ['wgpu'] });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ executor: 'wgpu', status: 'not-built', detail: 'kernel not built: run npm run trial:kernel', failures: [] });
  }, 120_000);
});

describe('engine-exec-wgpu (installed Chrome, real GPU)', () => {
  // R9: until Task 13 the built kernel is stale and the cell fails at init. Task 13 restores the probe assertions this
  // test had (pass, 103 instances and 206 triangles after the destroy step, the byte entries, the batch copy figures):
  // `expectProbePass` below.
  it('the kernel on WebGPU is refused at init as a stale build (boundary 2) until Task 13', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['wgpu'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'wgpu', status: 'fail', detail: `init: init-failed: ${STALE}` });
    process.stdout.write(`wgpu/webgpu cell until Task 13: ${r.cells[0].status}: ${r.cells[0].detail}\n`);
  }, 180_000);

  // R9: the kernel's WebGL2 cell was always recorded, pass or fail; until Task 13 what it records is the stale-build refusal.
  it('the kernel on WebGL2 either passes or is recorded with its reason', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgl2'], executors: ['wgpu'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(['pass', 'unsupported', 'fail']).toContain(r.cells[0].status);
    if (r.cells[0].status !== 'pass') expect(r.cells[0].detail.length).toBeGreaterThan(0);
    // The full cell goes to the log, so the trial can read what WebGL2 through wgpu did.
    process.stdout.write(`wgpu/webgl2 cell: ${JSON.stringify(r.cells[0])}\n`);
  }, 180_000);
});

/** What the WebGPU probe cell must show once the kernel is rebuilt at boundary version 3 (Task 13 calls this again). */
function expectProbePass(r: Awaited<ReturnType<typeof runMatrix>>): void {
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'wgpu', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'wgpu', api: 'webgpu' });
    expect(r.cells[0].info!.adapter).not.toBe('');
    expect(r.cells[0].info!.features).not.toContain('boundary-v1-drawing');
    expect(r.cells[0].info!.features.some((f) => f.startsWith('wasm-memory'))).toBe(false); // resourceBytes.wasmMemory
    // The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass.
    expect(r.cells[0].stats).toMatchObject({
      instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1,
    });
    expect(r.cells[0].stats!.drawCalls).toBe(3); // one per (mesh, LOD, part, material) group: materials 2, 4 and 3 after the destroy step
    const b = r.cells[0].stats!.resourceBytes;
    // The probe quad as it arrived (4 pms1 vertices of 24 bytes, 6 u16 indices), 128 instances of 72 bytes, the four
    // 256x256 capture targets (16 bytes a pixel), render's Depth32Float at the viewport size; no texture.
    expect(b).toMatchObject({ meshGpu: 96 + 12, meshCpu: 0, textureGpu: 0, textureCpu: 0, instanceGpu: 128 * 72, instanceCpu: 128 * 72, captureTargetsGpu: 256 * 256 * 16 });
    expect(b.worldCpu).toBeGreaterThanOrEqual(104 * 88); // the kernel's rows grow with use (Vec capacity), not with capacity
    expect(b.wasmMemory).toBeGreaterThan(0);
    expect('libraryGpu' in b).toBe(false); // no library total to report
    expect('textureVariantGpu' in b).toBe(false); // a real sampler per material: no wrap copies
    expect(b.presentTargetsGpu).toBe(256 * 256 * 4);
    // The probe batch crossed into WebAssembly memory once, as encoded; on WebGPU nothing more was copied inside it (the
    // quad's 96 vertex bytes and 12 index bytes are whole words, written straight from that copy).
    expect(r.cells[0].stats).toMatchObject({ lastBatchCopyBytes: encodeResources(buildProbeScene().resources).byteLength, lastBatchStagedBytes: 0 });
    expectAllChecks(r.cells[0]);
}

/**
 * What the probe cannot see, as for PlayCanvas: the adapter driven directly in a page of the trial server (not
 * sandboxed: it only needs the served modules) with mid-tone colours, a translucent alpha, ids past 2^24 and a known
 * depth, counting shader programs and pipelines created on the browser's own API objects after init and per frame.
 */
interface Pixel { rgba: number[]; id: number; depth: number }
interface DirectRun {
  init: { ok: boolean; detail?: string };
  left?: Pixel;
  right?: Pixel;
  corner?: Pixel;
  /** Programs or pipelines created: after init, then after render, capture, capture, render. */
  compiles?: number[];
  /** The left quad's pixel as the canvas shows it after the first render (read through a 2D canvas in the same task). */
  presented?: number[];
  /** WebGPU only: the format of every `GPUCanvasContext.configure` made on the executor's canvas, and the browser's preferred canvas format. */
  canvasFormats?: string[];
  preferredFormat?: string;
  /** WebGL2 only (WEBGL_lose_context): what capture, applyResources and render answer once the context is lost. */
  afterLoss?: { captureError: string; resources: string; drawn: boolean; isLost: boolean };
}

/** Runs in the page; plain JavaScript. */
const IN_PAGE = `async ({ api, base, kernel }) => {
  let compiles = 0;
  const count = (proto, name) => {
    const original = proto && proto[name];
    if (typeof original !== 'function') return;
    proto[name] = function (...a) { compiles++; return original.apply(this, a); };
  };
  count(WebGL2RenderingContext.prototype, 'linkProgram');
  const gpuDevice = globalThis.GPUDevice && globalThis.GPUDevice.prototype;
  count(gpuDevice, 'createRenderPipeline');
  count(gpuDevice, 'createRenderPipelineAsync');
  // The format the kernel configures the WebGPU canvas with: the browser's preferred one, as the other executors use.
  const canvasFormats = [];
  const contextProto = globalThis.GPUCanvasContext && globalThis.GPUCanvasContext.prototype;
  if (contextProto) {
    const configure = contextProto.configure;
    // wgpu also configures a throwaway canvas of its own (its rgba16float probe), so each call is kept with its canvas.
    contextProto.configure = function (c) { canvasFormats.push({ on: this.canvas, format: String(c.format) }); return configure.call(this, c); };
  }
  const preferredFormat = navigator.gpu ? navigator.gpu.getPreferredCanvasFormat() : '';

  const wg = await import('/@fs/' + base + 'engine-exec-wgpu/src/index.ts');
  const r3 = await import('/@fs/' + base + 'engine-render3d/src/index.ts');
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  document.body.appendChild(canvas);
  const exec = wg.createWgpuExecutor({ glueUrl: kernel + 'poof_kernel.js', wasmUrl: kernel + 'poof_kernel_bg.wasm' });
  const init = await exec.init({ canvas, api, width: 64, height: 64 });
  if (!init.ok) return { init: { ok: false, detail: init.reason + ': ' + init.detail } };
  const compilesAfter = [compiles];
  await exec.applyResources({ seq: 1, commands: [
    r3.pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]),
    r3.flatMaterial(1, [128, 64, 200, 255]),
    r3.flatMaterial(2, [1, 254, 37, 90]),
  ] });
  const world = r3.emptyBatch(1);
  const at = (x) => [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, x, 0, -5, 1];
  world.create = {
    handles: new Uint32Array([1, 2]), entityIds: new Uint32Array([16777217, 4000000000]), meshes: new Uint32Array([1, 1]),
    materials: new Uint32Array([1, 2]), parts: new Uint32Array([0, 0]), boundsRadii: new Float32Array([1, 1]), transforms: new Float32Array([...at(-1), ...at(1)]),
    tints: r3.defaultTints(2), lights: r3.defaultLights(2),
  };
  exec.applyWorld(world);
  // Orthographic, near 1 far 11: the quads at z = -5 sit at depth 0.4.
  const frame = { frame: 1, tick: 1, alpha: 0, view: r3.identity(), projection: r3.ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false };
  exec.render(frame);
  compilesAfter.push(compiles);
  // What the canvas shows, read in the task that rendered it: red and blue differ in this quad, so a swapped channel shows.
  const shot = document.createElement('canvas');
  shot.width = 64;
  shot.height = 64;
  const flat = shot.getContext('2d');
  flat.drawImage(canvas, 0, 0);
  const presented = Array.from(flat.getImageData(16, 32, 1, 1).data);
  await exec.capture(frame);
  compilesAfter.push(compiles);
  const c = await exec.capture({ ...frame, frame: 2 });
  compilesAfter.push(compiles);
  exec.render({ ...frame, frame: 3 });
  compilesAfter.push(compiles);
  // A lost context: capture must reject and resources must refuse, never answer with unread memory.
  let afterLoss;
  const loser = api === 'webgl2' ? canvas.getContext('webgl2').getExtension('WEBGL_lose_context') : null;
  if (loser) {
    loser.loseContext();
    await new Promise((r) => setTimeout(r, 50));
    let captureError = '';
    try { await exec.capture({ ...frame, frame: 4 }); } catch (e) { captureError = String(e && e.message ? e.message : e); }
    const res = await exec.applyResources({ seq: 2, commands: [r3.flatMaterial(3, [1, 2, 3, 4])] });
    afterLoss = { captureError, resources: res.ok ? 'ok' : res.reason, drawn: exec.render({ ...frame, frame: 5 }).drawn, isLost: exec.isLost() };
  }
  exec.destroy();
  const px = (x, y) => {
    const i = y * c.width + x;
    return { rgba: Array.from(c.color.subarray(i * 4, i * 4 + 4)), id: c.entityIds[i], depth: c.depth[i] };
  };
  return { init: { ok: true }, left: px(16, 32), right: px(48, 32), corner: px(0, 0), compiles: compilesAfter, afterLoss, presented, canvasFormats: canvasFormats.filter((x) => x.on === canvas).map((x) => x.format), preferredFormat };
}`;

async function runDirect(browserId: 'chromium-swiftshader' | 'chrome-gpu', api: 'webgl2' | 'webgpu'): Promise<DirectRun> {
  const packages = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
  const server = await startTrialServer();
  const browser = browserId === 'chrome-gpu'
    ? await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=default', '--ignore-gpu-blocklist', '--enable-gpu'] })
    : await chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
  try {
    const page = await browser.newPage();
    await page.goto(`${server.url}kernel/size.json`);
    // A string, not a function: vitest would rewrite a function's import() into its own loader.
    return (await page.evaluate(`(${IN_PAGE})(${JSON.stringify({ api, base: packages, kernel: `${server.url}kernel/` })})`)) as DirectRun;
  } finally {
    await browser.close();
    await server.close();
  }
}

function expectExact(r: DirectRun): void {
  expect(r.init).toEqual({ ok: true });
  // shade() of the factor alone: its sRGB bytes decoded and encoded again come out as given; ids exact past 2^24. The
  // output alpha is 1, as every executor writes it.
  expect(r.left).toEqual({ rgba: [128, 64, 200, 255], id: 16777217, depth: expect.closeTo(0.4, 3) });
  expect(r.right).toEqual({ rgba: [1, 254, 37, 255], id: 4000000000, depth: expect.closeTo(0.4, 3) });
  expect(r.corner).toEqual({ rgba: [0, 0, 0, 255], id: 0, depth: 1 });
  // The canvas shows the same colour the capture reads, whatever format the surface has (no swapped channel).
  expect(r.presented).toEqual([128, 64, 200, 255]);
  // The pipeline is created at init; no render or capture creates another.
  const [afterInit, ...afterFrames] = r.compiles!;
  expect(afterInit).toBeGreaterThan(0);
  expect(afterFrames).toEqual(afterFrames.map(() => afterInit));
}

describe('engine-exec-wgpu writes exactly what it is given', () => {
  // R9: until Task 13 the built kernel reports boundary 2 and the adapter refuses it at init. Task 13 restores this test
  // to its drawing assertions: expectExact(r), and a lost context that refuses
  // (`afterLoss` equal to `{ captureError: /lost/, resources: 'failed', drawn: false, isLost: true }`).
  it('on WebGL2 in headless Chromium: the built kernel is refused at init as a stale build until Task 13', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    expect(await runDirect('chromium-swiftshader', 'webgl2')).toEqual({ init: { ok: false, detail: `init-failed: ${STALE}` } });
  }, 120_000);

  // R9: as above. Task 13 restores expectExact(await runDirect('chrome-gpu', 'webgpu')) and the canvas format check
  // (every `configure` of the executor's canvas in the browser's preferred format, bgra8unorm or rgba8unorm).
  it('on WebGPU in installed Chrome: the same refusal until Task 13', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    expect(await runDirect('chrome-gpu', 'webgpu')).toEqual({ init: { ok: false, detail: `init-failed: ${STALE}` } });
  }, 180_000);
});

/**
 * A locked list may repeat a handle, so a frame's instances are bounded only by the list's length. A frame whose
 * instance buffer would exceed the limit is refused (render: drawn false with lastRenderError; capture rejects), and the
 * next ordinary frame draws: the executor is not broken for good. The limit is lowered to 100 instances through the
 * adapter's test-only `maxInstanceBytes`, so the page needs no multi-million-entry list.
 */
const LIMIT_IN_PAGE = `async ({ api, base, kernel }) => {
  const wg = await import('/@fs/' + base + 'engine-exec-wgpu/src/index.ts');
  const r3 = await import('/@fs/' + base + 'engine-render3d/src/index.ts');
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  document.body.appendChild(canvas);
  const exec = wg.createWgpuExecutor({ glueUrl: kernel + 'poof_kernel.js', wasmUrl: kernel + 'poof_kernel_bg.wasm', maxInstanceBytes: 72 * 100 });
  const init = await exec.init({ canvas, api, width: 32, height: 32 });
  if (!init.ok) return { init: init.reason + ': ' + init.detail };
  await exec.applyResources({ seq: 1, commands: [
    r3.pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]),
    r3.flatMaterial(1, [200, 100, 50, 255]),
  ] });
  const world = r3.emptyBatch(1);
  world.create = {
    handles: Uint32Array.of(1), entityIds: Uint32Array.of(7), meshes: Uint32Array.of(1), materials: Uint32Array.of(1), parts: Uint32Array.of(0),
    boundsRadii: Float32Array.of(1), transforms: Float32Array.of(2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, -5, 1),
    tints: r3.defaultTints(1), lights: r3.defaultLights(1),
  };
  exec.applyWorld(world);
  const frame = (n, number) => ({
    frame: number, tick: 1, alpha: 0, view: r3.identity(), projection: r3.ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 32, height: 32 }, resetHistory: false,
    draw: { handles: new Uint32Array(n).fill(1), lods: new Uint8Array(n) },
  });
  const over = exec.render(frame(101, 10)).drawn;
  const overError = exec.stats().lastRenderError;
  let captureError = '';
  try { await exec.capture(frame(101, 11)); } catch (e) { captureError = String(e && e.message ? e.message : e); }
  const fits = exec.render(frame(100, 12)).drawn;
  const afterError = exec.stats().lastRenderError ?? null;
  const c = await exec.capture(frame(100, 13));
  const s = exec.stats();
  exec.destroy();
  return { init: 'ok', over, overError, captureError, fits, afterError, instances: s.instances, centreId: c.entityIds[16 * 32 + 16] };
}`;

async function runLimit(browserId: 'chromium-swiftshader' | 'chrome-gpu', api: 'webgl2' | 'webgpu'): Promise<Record<string, unknown>> {
  const packages = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
  const server = await startTrialServer();
  const browser = browserId === 'chrome-gpu'
    ? await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=default', '--ignore-gpu-blocklist', '--enable-gpu'] })
    : await chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
  try {
    const page = await browser.newPage();
    await page.goto(`${server.url}kernel/size.json`);
    return (await page.evaluate(`(${LIMIT_IN_PAGE})(${JSON.stringify({ api, base: packages, kernel: `${server.url}kernel/` })})`)) as Record<string, unknown>;
  } finally {
    await browser.close();
    await server.close();
  }
}

function expectLimit(r: Record<string, unknown>): void {
  expect(r).toEqual({
    init: 'ok',
    over: false,
    overError: { frame: 10, message: 'the frame\'s 101 instances need 7272 bytes, over the instance buffer limit of 7200 bytes' },
    captureError: 'capture failed: the frame\'s 101 instances need 7272 bytes, over the instance buffer limit of 7200 bytes',
    fits: true,
    afterError: null,
    instances: 100,
    centreId: 7,
  });
}

describe('engine-exec-wgpu refuses a frame over the instance buffer limit and draws the next one', () => {
  // R9: until Task 13 the built kernel is refused at init, so the limit cannot be reached. Task 13 restores
  // expectLimit(await runLimit(...)) in both cases.
  it('on WebGL2 in headless Chromium: the built kernel is refused at init as a stale build until Task 13', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    expect(await runLimit('chromium-swiftshader', 'webgl2')).toEqual({ init: `init-failed: ${STALE}` });
  }, 120_000);

  it('on WebGPU in installed Chrome: the same refusal until Task 13', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    expect(await runLimit('chrome-gpu', 'webgpu')).toEqual({ init: `init-failed: ${STALE}` });
  }, 180_000);
});

/**
 * Two things only a WebGL2 kernel shows, in headless Chromium:
 *  - Batches without a frame. A streaming runtime applies many resource batches before it draws. The kernel submits
 *    after each batch's creates, so wgpu's staging copies of the uploads are freed by a later batch's submit and
 *    WebAssembly memory does not grow by one copy of every batch. Forty batches each replace one 1 MiB rgba8 texture,
 *    with no render or capture in between and a return to the event loop after each (a WebGL2 fence signals only
 *    there): a kernel that never submits holds forty staging copies.
 *  - Init on a lost canvas. `destroy` loses the WebGL2 context, so a second init on the same canvas meets a lost
 *    context: it answers `init-failed` with the text the two TypeScript executors give, in time, and the kernel
 *    instance is still usable on a new canvas (an abort would end it for the whole page).
 */
const WEBGL2_IN_PAGE = `async ({ base, kernel }) => {
  const wg = await import('/@fs/' + base + 'engine-exec-wgpu/src/index.ts');
  const options = { glueUrl: kernel + 'poof_kernel.js', wasmUrl: kernel + 'poof_kernel_bg.wasm' };
  const canvasOf = () => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    document.body.appendChild(c);
    return c;
  };
  const inTime = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r({ ok: false, reason: 'hang', detail: 'init did not settle within 15 s' }), 15000))]);
  const canvas = canvasOf();
  const exec = wg.createWgpuExecutor(options);
  const init = await exec.init({ canvas, api: 'webgl2', width: 32, height: 32 });
  if (!init.ok) return { init: init.reason + ': ' + init.detail };
  const level = new Uint8Array(512 * 512 * 4).fill(127);
  let afterFirst = 0;
  for (let seq = 1; seq <= 40; seq++) {
    const r = await exec.applyResources({ seq, commands: [{ op: 'createTexture', id: 1, target: 'rgba8', srgb: false, width: 512, height: 512, levels: [level] }] });
    if (!r.ok) return { init: 'ok', batch: seq + ': ' + r.reason + ': ' + r.detail };
    if (seq === 1) afterFirst = exec.stats().resourceBytes.wasmMemory;
    await new Promise((r) => setTimeout(r, 0));
  }
  const s = exec.stats();
  exec.destroy();
  const again = await inTime(wg.createWgpuExecutor(options).init({ canvas, api: 'webgl2', width: 32, height: 32 }));
  const fresh = wg.createWgpuExecutor(options);
  const third = await inTime(fresh.init({ canvas: canvasOf(), api: 'webgl2', width: 32, height: 32 }));
  if (third.ok) fresh.destroy();
  return {
    init: 'ok', growth: s.resourceBytes.wasmMemory - afterFirst, staged: s.lastBatchStagedBytes, textureGpu: s.resourceBytes.textureGpu,
    seq: s.appliedResourceSeq,
    again: again.ok ? 'ok' : again.reason + ': ' + again.detail, third: third.ok ? 'ok' : third.reason + ': ' + third.detail,
  };
}`;

describe('engine-exec-wgpu on WebGL2: batches without a frame, and init on a lost canvas', () => {
  // R9: until Task 13 the built kernel is refused at init, so neither behaviour can be observed. Task 13 restores this
  // test's assertions: `expectBatchesWithoutAFrame(r)` below.
  it('the built kernel is refused at init as a stale build until Task 13 (then: forty 1 MiB batches without a frame, and init on a lost canvas)', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    const packages = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
    const server = await startTrialServer();
    const browser = await chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
    let r: Record<string, unknown>;
    try {
      const page = await browser.newPage();
      await page.goto(`${server.url}kernel/size.json`);
      r = (await page.evaluate(`(${WEBGL2_IN_PAGE})(${JSON.stringify({ base: packages, kernel: `${server.url}kernel/` })})`)) as Record<string, unknown>;
    } finally {
      await browser.close();
      await server.close();
    }
    process.stdout.write(`wgpu webgl2 batches without a frame: ${JSON.stringify(r)}\n`);
    expect(r).toEqual({ init: `init-failed: ${STALE}` });
  }, 180_000);
});

/** What that page must answer once the kernel is rebuilt at boundary version 3 (Task 13 calls this again). */
function expectBatchesWithoutAFrame(r: Record<string, unknown>): void {
    const MIB = 1024 * 1024;
    expect(r).toMatchObject({ init: 'ok', staged: MIB, textureGpu: MIB, seq: 40 });
    // Forty batches staged 40 MiB in all. Held at once, they grow the memory by about 39 MiB after the first batch; freed
    // by later submits, by a few batches' worth at most.
    expect(r.growth as number).toBeLessThan(24 * MIB);
    expect(r.again).toBe('init-failed: the canvas\'s WebGL2 context is lost (an executor destroyed on it released it): give a new canvas');
    expect(r.third).toBe('ok');
}

/** The assertions Task 13 restores; named here so they stay compiled and are not forgotten. */
export const RESTORED_BY_TASK_13 = { expectProbePass, expectExact, expectLimit, expectBatchesWithoutAFrame };
