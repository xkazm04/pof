/**
 * The only door to PlayCanvas internals. Everything else in this package uses PlayCanvas's public API: the
 * members its type declarations expose without an underscore and without an `@ignore` / `@private` tag
 * (`test/shim.test.ts` enforces this against the pinned `playcanvas.d.ts`). Each function here reads or calls
 * something that is not public, and `SHIM_CALLS` lists it with why it is needed and what it risks, so a PlayCanvas
 * upgrade knows exactly what to re-check. The one exception is `loseWebglContext`: a browser call whose member name
 * collides with a tagged PlayCanvas one, kept here so the name-based test stays strict. The pinned version is
 * `playcanvas@2.25.0`.
 */
import type { AppBase, GraphicsDevice, Layer } from 'playcanvas';

export interface ShimCall {
  name: string;
  why: string;
  risk: string;
}

export const SHIM_CALLS: readonly ShimCall[] = [
  {
    name: 'renderFrame',
    why:
      'Calls AppBase#render(), tagged @ignore in playcanvas.d.ts. It is the only way to draw one frame on demand ' +
      'without starting the application loop: with autoRender false and start() never called, nothing else runs ' +
      'frameStart, the layer-composition update, culling, the frame graph and frameEnd.',
    risk:
      'An @ignore method has no compatibility promise: a later PlayCanvas may change its signature or behaviour ' +
      '(for example canvas resizing, events fired, or the frame bookkeeping it does), or remove it.',
  },
  {
    name: 'layerForwardDrawCalls',
    why:
      'stats().drawCalls must be the GPU draw calls of the last colour pass as PlayCanvas actually issued them. ' +
      'The forward renderer counts them per layer in Layer._forwardDrawCalls (reset each frame in ' +
      'Renderer.updateLayerComposition, incremented in ForwardRenderer.renderForwardLayer per device.draw); the ' +
      'public API exposes no per-pass draw count (AppStats only updates inside the application tick, which this ' +
      'executor never runs). init checks the field is readable and fails if it is not.',
    risk:
      'Underscore field with no compatibility promise: it may be renamed, moved or stop counting instanced draws ' +
      'in a later PlayCanvas. A missing field is reported by returning undefined, never a guessed number.',
  },
  {
    name: 'trackedGpuBytes',
    why:
      'resourceBytes.libraryGpu is what this executor makes PlayCanvas allocate, its internal allocations ' +
      'included (the AppBase, scene and renderer internals, the per-material and per-mesh-instance uniform ' +
      'buffers). PlayCanvas tracks that in GraphicsDevice._vram, in release builds too; it is read as ' +
      '_vram.totalUsed. One device belongs to one executor, so the device total is this executor\'s total.',
    risk:
      'Underscore field with no compatibility promise. In 2.25.0 it covers: every Texture (tex, including the ' +
      'textures attached to render targets as colour or depth buffers), VertexBuffer (vb), IndexBuffer (ib), ' +
      'UniformBuffer and the dynamic uniform buffers (ub), StorageBuffer (sb). It does NOT cover: depth and MSAA ' +
      'attachments a RenderTarget creates itself (WebGPU depth/MSAA GPUTextures, WebGL renderbuffers), so the ' +
      'canvas back buffer and its depth are missing; the canvas swap-chain textures; readback staging buffers ' +
      '(WebGPU mapping buffers, WebGL pixel-pack buffers); the WebGPU upload-stream and query-set buffers; shader ' +
      'modules, programs, pipelines, bind groups and samplers. A missing field answers undefined, and then libraryGpu ' +
      'is omitted from resourceBytes, never zeroed.',
  },
  {
    name: 'webgpuDeviceOf',
    why:
      'A resource batch answers failed and changes nothing when a GPU object could not be created. On WebGPU that is ' +
      'only observable through error scopes on the GPUDevice, which PlayCanvas keeps in WebgpuGraphicsDevice.wgpu ' +
      '(not in the public declarations). applyResources pushes validation and out-of-memory scopes on it around the ' +
      'Mesh / VertexBuffer construction (PlayCanvas creates and writes those GPUBuffers synchronously in Mesh.update ' +
      'and VertexBuffer.unlock), and render does the same around the frame to remember a presentation failure. ' +
      'forceLoss calls destroy() on it, the contract\'s way to lose a WebGPU device on purpose.',
    risk:
      'Internal field with no compatibility promise: it may be renamed, or PlayCanvas may defer buffer creation to ' +
      'the first draw, in which case a scope would see nothing and a failure would surface later. A missing field ' +
      'answers undefined, and then no scope is pushed (the batch is judged by exceptions alone) and forceLoss only marks ' +
      'the executor lost.',
  },
  {
    name: 'loseWebglContext',
    why:
      'forceLoss on WebGL2 loses the context this executor made and handed PlayCanvas, through the browser\'s own ' +
      'WEBGL_lose_context extension. That is not a PlayCanvas internal, but the call is named loseContext, and ' +
      'PlayCanvas tags its own GraphicsDevice#loseContext @ignore, so the name-based boundary test would count it; it ' +
      'lives here so that test stays strict for every other use of the name.',
    risk:
      'None from PlayCanvas: the call goes to the browser extension, never to a PlayCanvas object. A browser without ' +
      'the extension answers null, and then forceLoss only marks the executor lost.',
  },
];

/** Loses a WebGL2 context through the browser's WEBGL_lose_context extension (not a PlayCanvas call; see SHIM_CALLS). */
export function loseWebglContext(gl: WebGL2RenderingContext): void {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
}

/** Draws one frame through the application's renderer: AppBase#render (@ignore). */
export function renderFrame(app: AppBase): void {
  (app as unknown as { render(): void }).render();
}

/** Draw calls the forward renderer issued for `layer` in the last frame, or undefined if PlayCanvas no longer counts them. */
export function layerForwardDrawCalls(layer: Layer): number | undefined {
  const n = (layer as unknown as { _forwardDrawCalls?: unknown })._forwardDrawCalls;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/** Bytes PlayCanvas tracks as allocated on `device` (`_vram.totalUsed`), or undefined if it no longer tracks them. */
export function trackedGpuBytes(device: GraphicsDevice): number | undefined {
  const vram = (device as unknown as { _vram?: { totalUsed?: unknown } })._vram;
  const n = vram?.totalUsed;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}

/** The GPUDevice under a WebgpuGraphicsDevice (`.wgpu`), or undefined on WebGL2 or if PlayCanvas no longer keeps it there. */
export function webgpuDeviceOf(device: GraphicsDevice): GPUDevice | undefined {
  const d = (device as unknown as { wgpu?: unknown }).wgpu;
  return typeof d === 'object' && d !== null && typeof (d as GPUDevice).pushErrorScope === 'function' ? (d as GPUDevice) : undefined;
}
