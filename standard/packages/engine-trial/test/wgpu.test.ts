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
import { SWIFTSHADER_ARGS, runMatrix } from '../src/matrix.ts';
import { startTrialServer } from '../src/server.ts';

const ENABLED = process.env.POF_TRIAL_GPU === '1';
const PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BUILT = existsSync(`${PKG}poof_kernel.js`) && existsSync(`${PKG}poof_kernel_bg.wasm`);
const NOT_BUILT = 'the kernel is not built (standard/kernels/poof-kernel/pkg/ is missing): run npm run trial:kernel';
/**
 * Ruling R2 of the phase 2 plan: the adapter speaks boundary version 2 from Task 4 on, and the kernel source stays at
 * boundary 1 until Task 14, so every built kernel is refused at init as a stale build. The tests below that need a
 * built kernel to draw expect that refusal instead; Task 14 restores their drawing assertions.
 */
const STALE = 'kernel was built for boundary version 1; rebuild with npm run trial:kernel';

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
  // R2: until Task 14 the built kernel is stale and the cell fails at init. Task 14 restores the probe assertions this
  // test had before Task 4 (pass, 103 instances and 206 triangles after the destroy step, the byte entries).
  it('the kernel on WebGPU is refused at init as a stale build (boundary 1) until Task 14', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['wgpu'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'wgpu', status: 'fail', detail: `init: init-failed: ${STALE}` });
  }, 180_000);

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
  };
  exec.applyWorld(world);
  // Orthographic, near 1 far 11: the quads at z = -5 sit at depth 0.4.
  const frame = { frame: 1, tick: 1, alpha: 0, view: r3.identity(), projection: r3.ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false };
  exec.render(frame);
  compilesAfter.push(compiles);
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
  return { init: { ok: true }, left: px(16, 32), right: px(48, 32), corner: px(0, 0), compiles: compilesAfter, afterLoss };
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
  // Written as given: no gamma, no tone mapping, no sRGB, alpha untouched; ids exact past 2^24.
  expect(r.left).toEqual({ rgba: [128, 64, 200, 255], id: 16777217, depth: expect.closeTo(0.4, 3) });
  expect(r.right).toEqual({ rgba: [1, 254, 37, 90], id: 4000000000, depth: expect.closeTo(0.4, 3) });
  expect(r.corner).toEqual({ rgba: [0, 0, 0, 255], id: 0, depth: 1 });
  // The pipeline is created at init; no render or capture creates another.
  const [afterInit, ...afterFrames] = r.compiles!;
  expect(afterInit).toBeGreaterThan(0);
  expect(afterFrames).toEqual(afterFrames.map(() => afterInit));
}

describe('engine-exec-wgpu writes exactly what it is given', () => {
  // R2: until Task 14 the built kernel reports boundary 1 and the adapter refuses it at init. Task 14 restores this test
  // to its drawing assertions: expectExact(r) and a lost context that refuses (see expectExact above).
  it('on WebGL2 in headless Chromium: the built kernel is refused at init as a stale build until Task 14', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    const r = await runDirect('chromium-swiftshader', 'webgl2');
    expect(r).toEqual({ init: { ok: false, detail: `init-failed: ${STALE}` } });
  }, 120_000);

  // R2: as above; Task 14 restores expectExact(await runDirect('chrome-gpu', 'webgpu')).
  it('on WebGPU in installed Chrome: the same refusal until Task 14', async ({ skip }) => {
    if (!BUILT) skip(NOT_BUILT);
    if (!ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    expect(await runDirect('chrome-gpu', 'webgpu')).toEqual({ init: { ok: false, detail: `init-failed: ${STALE}` } });
  }, 180_000);
});
