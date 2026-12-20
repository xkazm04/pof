/**
 * PlayCanvas Engine behind the render boundary, run through the probe harness. WebGL2 runs in headless Chromium
 * on SwiftShader (no GPU, no window). WebGPU needs a real GPU and opens a visible Chrome window for a few seconds,
 * so it runs only with `POF_TRIAL_GPU=1`; otherwise it is skipped with the reason shown.
 */
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import type { ExecutorStats } from '@pof-std/engine-render3d';
import { SWIFTSHADER_ARGS, runMatrix } from '../src/matrix.ts';
import { startTrialServer } from '../src/server.ts';
import { expectAllChecks } from './checks.ts';

const GPU_ENABLED = process.env.POF_TRIAL_GPU === '1';

/** The harness reads stats after the destroy step: 104 instances drawn at revision 1, 103 in the last pass. */
const AFTER_DESTROY = { instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1, drawCalls: 3 };

/** The named byte entries, the same scope as every executor's; libraryGpu is PlayCanvas's device total and overlaps them. */
function expectBytes(stats: ExecutorStats): void {
  const b = stats.resourceBytes;
  expect(b).toMatchObject({ captureTargetsGpu: 256 * 256 * 24, presentTargetsGpu: 256 * 256 * 4, worldCpu: 16384 * 94 });
  // The probe quad as it arrived: 4 pms1 vertices of 24 bytes and 6 u16 indices, uploaded as they are; no texture.
  expect(b).toMatchObject({ meshGpu: 96 + 12, textureGpu: 0, textureCpu: 0 });
  expect(b.meshCpu).toBe(b.meshGpu); // PlayCanvas keeps a CPU copy of every vertex and index buffer
  expect(b.instanceGpu).toBeGreaterThanOrEqual(103 * 68); // one instance buffer per group, 68 bytes an instance
  expect(b.instanceCpu).toBe(b.instanceGpu);
  expect(b.libraryGpu).toBeGreaterThan(256 * 256 * 24); // at least the capture textures
}

describe('engine-exec-playcanvas', () => {
  it('playcanvas on WebGL2 passes the probe in headless Chromium', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['webgl2'], executors: ['playcanvas'] });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgl2', executor: 'playcanvas', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'playcanvas', api: 'webgl2' });
    expect(r.cells[0].info!.features).toContain('playcanvas@2.25.0');
    expect(r.cells[0].info!.adapter).not.toBe('');
    expect(r.cells[0].stats).toMatchObject(AFTER_DESTROY);
    expectBytes(r.cells[0].stats!);
    expectAllChecks(r.cells[0]);
  }, 120_000);

  it('playcanvas on WebGPU passes the probe in installed Chrome', async ({ skip }) => {
    if (!GPU_ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runMatrix({ browsers: ['chrome-gpu'], apis: ['webgpu'], executors: ['playcanvas'], headed: true });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ api: 'webgpu', executor: 'playcanvas', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'playcanvas', api: 'webgpu' });
    expect(r.cells[0].info!.features).toContain('playcanvas@2.25.0');
    expect(r.cells[0].info!.adapter).not.toBe('');
    expect(r.cells[0].stats).toMatchObject(AFTER_DESTROY);
    expectBytes(r.cells[0].stats!);
    expectAllChecks(r.cells[0]);
  }, 180_000);
});

/**
 * What the probe cannot see: its colours are all 0 or 255, which gamma and tone mapping leave unchanged, and its ids
 * are small. This drives the executor directly in a page of the trial server (not sandboxed: it only needs the
 * served modules) with mid-tone colours, a translucent factor alpha (the output alpha is 1), ids past 2^24 and a known depth, and counts the
 * shader compiles and pipeline creations on the browser's own API objects frame by frame.
 */
interface Pixel { rgba: number[]; id: number; depth: number }
interface DirectRun {
  init: { ok: boolean; detail?: string };
  left?: Pixel;
  right?: Pixel;
  corner?: Pixel;
  compiles?: number[];
  /** `getError` calls on the WebGL2 context during: the resource batch, render, capture, capture, render (R41: one each). */
  errorChecks?: number[];
  /** WebGPU only: the `alphaMode` of every `GPUCanvasContext.configure` PlayCanvas made. */
  canvasAlpha?: string[];
  /** WebGL2 only (WEBGL_lose_context): what capture, applyResources and render answer once the context is lost. */
  afterLoss?: { captureError: string; resources: string; drawn: boolean; isLost: boolean };
}

/** Runs in the page; plain JavaScript. Counts linkProgram / createRenderPipeline(Async) calls, frame by frame. */
const IN_PAGE = `async ({ api, base }) => {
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
  // How PlayCanvas configures the WebGPU canvas: opaque, as Poof's renderer does, never premultiplied.
  const canvasAlpha = [];
  const contextProto = globalThis.GPUCanvasContext && globalThis.GPUCanvasContext.prototype;
  if (contextProto) {
    const configure = contextProto.configure;
    contextProto.configure = function (c) { canvasAlpha.push(String(c.alphaMode)); return configure.call(this, c); };
  }
  // Every getError of the page, so each operation's share can be read off (ruling R41: one per operation).
  let errorChecks = 0;
  const getError = WebGL2RenderingContext.prototype.getError;
  WebGL2RenderingContext.prototype.getError = function () { errorChecks++; return getError.call(this); };
  const checksAfter = [];
  const checked = () => { checksAfter.push(errorChecks); errorChecks = 0; };

  const pc = await import('/@fs/' + base + 'engine-exec-playcanvas/src/index.ts');
  const r3 = await import('/@fs/' + base + 'engine-render3d/src/index.ts');
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  document.body.appendChild(canvas);
  const exec = pc.createPlayCanvasExecutor();
  const init = await exec.init({ canvas, api, width: 64, height: 64 });
  if (!init.ok) return { init: { ok: false, detail: init.detail } };
  errorChecks = 0;
  await exec.applyResources({ seq: 1, commands: [
    r3.pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]),
    r3.flatMaterial(1, [128, 64, 200, 255]),
    r3.flatMaterial(2, [1, 254, 37, 90]),
    { op: 'createTexture', id: 1, target: 'rgba8', srgb: false, width: 2, height: 2, levels: [new Uint8Array(16)] },
    { op: 'createTexture', id: 2, target: 'rgba8', srgb: true, width: 1, height: 1, levels: [new Uint8Array(4)] },
  ] });
  checked();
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
  const compilesAfter = [];
  errorChecks = 0;
  exec.render(frame);
  compilesAfter.push(compiles);
  checked();
  await exec.capture(frame);
  compilesAfter.push(compiles);
  checked();
  const c = await exec.capture({ ...frame, frame: 2 });
  compilesAfter.push(compiles);
  checked();
  exec.render({ ...frame, frame: 3 });
  compilesAfter.push(compiles);
  checked();
  // A lost context: capture must reject and resources must refuse, never answer with unread memory.
  let afterLoss;
  const loser = api === 'webgl2' ? canvas.getContext('webgl2').getExtension('WEBGL_lose_context') : null;
  if (loser) {
    loser.loseContext();
    await new Promise((r) => setTimeout(r, 50));
    let captureError = '';
    try { await exec.capture({ ...frame, frame: 4 }); } catch (e) { captureError = String(e && e.message); }
    const res = await exec.applyResources({ seq: 2, commands: [r3.flatMaterial(3, [1, 2, 3, 4])] });
    afterLoss = { captureError, resources: res.ok ? 'ok' : res.reason, drawn: exec.render({ ...frame, frame: 5 }).drawn, isLost: exec.isLost() };
  }
  exec.destroy();
  const px = (x, y) => {
    const i = y * c.width + x;
    return { rgba: Array.from(c.color.subarray(i * 4, i * 4 + 4)), id: c.entityIds[i], depth: c.depth[i] };
  };
  return { init: { ok: true }, left: px(16, 32), right: px(48, 32), corner: px(0, 0), compiles: compilesAfter, errorChecks: checksAfter, canvasAlpha, afterLoss };
}`;

async function runDirect(browserId: 'chromium-swiftshader' | 'chrome-gpu', api: 'webgl2' | 'webgpu'): Promise<DirectRun> {
  const packages = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
  const server = await startTrialServer();
  const browser = browserId === 'chrome-gpu'
    ? await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=default', '--ignore-gpu-blocklist', '--enable-gpu'] })
    : await chromium.launch({ headless: true, args: SWIFTSHADER_ARGS });
  try {
    const page = await browser.newPage();
    await page.goto(`${server.url}host.html`);
    // A string, not a function: vitest would rewrite a function's import() into its own loader.
    return (await page.evaluate(`(${IN_PAGE})(${JSON.stringify({ api, base: packages })})`)) as DirectRun;
  } finally {
    await browser.close();
    await server.close();
  }
}

function expectExact(r: DirectRun): void {
  expect(r.init).toEqual({ ok: true });
  // shade() of the factor alone: its sRGB bytes decoded and encoded again come out as given; no PlayCanvas gamma or
  // tone mapping touches them. The output alpha is 1, as every executor writes it.
  expect(r.left).toEqual({ rgba: [128, 64, 200, 255], id: 16777217, depth: expect.closeTo(0.4, 3) });
  expect(r.right).toEqual({ rgba: [1, 254, 37, 255], id: 4000000000, depth: expect.closeTo(0.4, 3) });
  expect(r.corner).toEqual({ rgba: [0, 0, 0, 255], id: 0, depth: 1 });
  // PlayCanvas compiles lazily, on the first draw of each pass; after that, no frame compiles anything.
  const [afterRender, afterCapture1, afterCapture2, afterRender2] = r.compiles!;
  expect(afterRender).toBeGreaterThan(0);
  expect(afterCapture2).toBe(afterCapture1);
  expect(afterRender2).toBe(afterCapture1);
}

describe('engine-exec-playcanvas writes exactly what it is given', () => {
  it('on WebGL2 in headless Chromium: mid-tone colours, ids past 2^24, depth, no compile after the first frame, and a lost context refuses', async () => {
    const r = await runDirect('chromium-swiftshader', 'webgl2');
    expectExact(r);
    // One getError per resource batch (a mesh and two textures), per render and per capture: the policy of both TypeScript executors (R41).
    expect(r.errorChecks).toEqual([1, 1, 1, 1, 1]);
    // PlayCanvas restores a lost WebGL2 device by itself; the executor stays lost until destroy and init.
    expect(r.afterLoss).toEqual({ captureError: expect.stringMatching(/lost/), resources: 'failed', drawn: false, isLost: true });
  }, 120_000);

  it('on WebGPU in installed Chrome: the same', async ({ skip }) => {
    if (!GPU_ENABLED) skip('needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it');
    const r = await runDirect('chrome-gpu', 'webgpu');
    expectExact(r);
    expect(r.errorChecks).toEqual([0, 0, 0, 0, 0]); // no WebGL2 context is asked anything
    // The canvas is configured opaque (at init and again when render resizes it), never premultiplied.
    expect(r.canvasAlpha!.length).toBeGreaterThan(0);
    expect(new Set(r.canvasAlpha)).toEqual(new Set(['opaque']));
  }, 180_000);
});
