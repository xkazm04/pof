/**
 * The only door to PlayCanvas internals. Everything else in this package uses PlayCanvas's public API: the
 * members its type declarations expose without an underscore and without an `@ignore` / `@private` tag
 * (`test/shim.test.ts` enforces this against the pinned `playcanvas.d.ts`). Each function here reads or calls
 * something that is not public, and `SHIM_CALLS` lists it with why it is needed and what it risks, so a PlayCanvas
 * upgrade knows exactly what to re-check. Ten calls: drawing a frame on demand, the forward draw-call counter, the
 * tracked GPU total, the WebGPU device, starting the WebGPU device, the device's loss flag, the WebGPU compression
 * flags, dropping a texture's level sources, limiting a WebGL2 texture to its levels, and losing a WebGL2 context. The
 * one exception is `loseWebglContext`: a browser call whose member name collides with a tagged PlayCanvas one, kept
 * here so the name-based test stays strict. `SHIM_RELIANCES` lists what the executor relies on that is no call at all.
 *
 * The pinned version is `PINNED_PLAYCANVAS`, and it is enforced, not only declared: `init` refuses any other version
 * (`versionRefusal`), because every entry below was checked against that version's source and a renamed field would
 * otherwise degrade silently (no error scopes, a forced loss that only marks, a WebGPU device that reports rgba8 alone).
 *
 * Which configuration needs what. Stock (`createPlayCanvasExecutor()`) on either API: `renderFrame`,
 * `layerForwardDrawCalls`, `trackedGpuBytes` (only for `libraryGpu`) and `deviceContextLost`; on WebGL2 also
 * `limitWebglMipLevels` (and `loseWebglContext`, a browser call); on WebGPU also `initWebgpuDevice`,
 * `webgpuDeviceOf`, `webgpuCompression` and the reliance `wgslVaryingPassThrough`. Only `releaseSources: true`
 * needs `releaseTextureSources`. So the stock configuration is not "public API only".
 */
import type { AppBase, GraphicsDevice, Layer, Texture, WebgpuGraphicsDevice } from 'playcanvas';

/** The PlayCanvas version every entry of `SHIM_CALLS` was checked against; `package.json` pins the same one exactly. */
export const PINNED_PLAYCANVAS = '2.25.0';

/** Why an executor must not start on PlayCanvas `loaded`, or undefined when it is the pinned version. */
export function versionRefusal(loaded: string): string | undefined {
  if (loaded === PINNED_PLAYCANVAS) return undefined;
  const shown = loaded === '' ? "''" : String(loaded);
  return `this executor is pinned to playcanvas ${PINNED_PLAYCANVAS}: the internals it reaches (SHIM_CALLS) were checked against that version only, and the page loaded playcanvas ${shown}`;
}

export interface ShimCall {
  name: string;
  why: string;
  risk: string;
}

/** The three block-compressed families a WebGPU device may have been granted, as this executor names them. */
export interface WebgpuCompression { bc: boolean; astc: boolean; etc2: boolean }

/**
 * What the executor relies on in PlayCanvas that is not a call it makes: behaviour with no compatibility promise that a
 * later PlayCanvas could change without any member disappearing.
 */
export const SHIM_RELIANCES: readonly ShimCall[] = [
  {
    name: 'wgslVaryingPassThrough',
    why:
      'Plan decision D6 needs an @invariant clip position. PlayCanvas 2.25 generates the WGSL VertexOutput struct ' +
      'itself (WebgpuShaderProcessorWGSL.processVaryings) and gives its position no @invariant, but it passes the ' +
      'rest of the vertex source through unchanged, entry signature included. So each vertex shader of shaders.ts ' +
      'keeps its varying lines (they give the fragment its inputs) and returns its own output struct with the same ' +
      'locations and an @invariant position; the generated struct goes unused.',
    risk:
      'The WGSL processor is internal. If a later PlayCanvas rewrites the entry signature, renumbers varying ' +
      'locations, or rejects an output struct that is not its own, the shaders fail to compile (a loud failure at the ' +
      'first draw) or the fragment reads the wrong varyings. test/shaders.test.ts checks only that the locations ' +
      'match the declaration order; the conformance step on shared edges is what proves the invariance.',
  },
];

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
      'construction of the batch\'s VertexBuffers, IndexBuffers and Textures (PlayCanvas creates and writes those GPU ' +
      'objects synchronously: buffers in their constructors through unlock, textures through Texture#upload at ' +
      'construction), render does the same around the frame to remember a presentation failure, and capture around its ' +
      'two passes. ' +
      'forceLoss calls destroy() on it, the contract\'s way to lose a WebGPU device on purpose.',
    risk:
      'Internal field with no compatibility promise: it may be renamed, or PlayCanvas may defer buffer creation to ' +
      'the first draw, in which case a scope would see nothing and a failure would surface later. A missing field ' +
      'answers undefined, and then no scope is pushed (the batch is judged by exceptions alone) and forceLoss only marks ' +
      'the executor lost.',
  },
  {
    name: 'initWebgpuDevice',
    why:
      'A WebgpuGraphicsDevice does nothing until WebgpuGraphicsDevice#initWebGpu(glslangUrl, twgslUrl) has requested ' +
      'the adapter and device and configured the canvas. playcanvas.d.ts declares it with no documentation at all (the ' +
      'documented way is the createGraphicsDevice factory, which chooses the device type and its options itself and ' +
      'would not let this executor ask for exactly WebGPU, no antialiasing and an opaque canvas). It is called with no ' +
      'URLs: every shader here comes with WGSL, so no GLSL transpiler is loaded.',
    risk:
      'An undocumented method has no compatibility promise: its parameters may change (2.25.0 already has a second ' +
      'entry point, initFromGpuDevice) or it may be renamed. A missing method rejects, and init answers init-failed ' +
      'naming it.',
  },
  {
    name: 'deviceContextLost',
    why:
      'After a loss the executor must answer lost and never draw. GraphicsDevice#contextLost is the flag PlayCanvas ' +
      'sets when it sees the loss (on WebGL2 from the webglcontextlost event, on WebGPU from device.lost for any reason ' +
      'but destroyed). It is declared without documentation, right after the @ignore loseContext(). The executor reads ' +
      'it at the start and end of every operation, beside the WebGL2 context\'s own isContextLost() and the devicelost ' +
      'event.',
    risk:
      'An undocumented field: it may be renamed or change meaning (PlayCanvas clears it when it restores a WebGL2 ' +
      'context, which is why the executor remembers the first loss itself). A missing or non-boolean field answers ' +
      'undefined; the executor then knows a loss only from isContextLost() on WebGL2 and from the devicelost event.',
  },
  {
    name: 'webgpuCompression',
    why:
      'info.textureTargets must name exactly the compressed targets the WebGPU device was granted. PlayCanvas requests ' +
      'every compression feature the adapter offers and records the result in extCompressedTextureS3TC (BC), ' +
      'extCompressedTextureASTC and extCompressedTextureETC. On the WebGPU device these are declared without ' +
      'documentation; on the WebGL2 device the same names are tagged @ignore (there they hold the extension objects, ' +
      'and this executor asks the context it made instead).',
    risk:
      'Undocumented fields: a later PlayCanvas may rename them or fold them into another capability object. If any of ' +
      'the three is not a boolean the read answers undefined and init answers init-failed, rather than report rgba8 ' +
      'alone for a device that could take BC7.',
  },
  {
    name: 'releaseTextureSources',
    why:
      'createPlayCanvasExecutor({ releaseSources: true }) must leave no CPU copy of a texture\'s levels once they are on ' +
      'the GPU. A Texture keeps every level it was given in Texture._levels (getSource answers them) for a context restore, ' +
      'and the public API has no way to drop them. Texture#setReleaseSourceAfterUpload (@ignore) releases them as soon as ' +
      'the upload has happened (at once when it already has, which it has: PlayCanvas uploads levels given at ' +
      'construction immediately on both APIs) and again at destroy. Chosen over Texture#releaseSources (@ignore) because ' +
      'it cannot drop levels that were not uploaded yet.',
    risk:
      'An @ignore method with no compatibility promise: it may be renamed or removed, or stop releasing typed arrays. ' +
      'textureCpu is measured from getSource either way, so the figure stays true. Released sources cannot be re-uploaded: a PlayCanvas context restore would bring the ' +
      'texture back empty, which this executor never relies on (a loss is final until destroy and init). A wrap ' +
      'variant (R29) needs the levels: in this configuration one is made only in the texture\'s own batch, from the ' +
      'arriving bytes; a later batch whose material names a released-source texture under its other wrap answers failed ' +
      '(\'release-sources: cannot make a wrap variant of a texture whose source was released\'). A missing method fails ' +
      'every texture batch in this configuration rather than report release-sources while keeping the sources.',
  },
  {
    name: 'limitWebglMipLevels',
    why:
      'The contract says a texture has exactly the levels it was given. On WebGL2 PlayCanvas uploads each level with ' +
      'texImage2D / compressedTexImage2D (mutable storage) and never sets TEXTURE_MAX_LEVEL, so a texture with fewer levels ' +
      'than a full chain would be mipmap-incomplete and sample as black. This sets TEXTURE_BASE_LEVEL 0 and ' +
      'TEXTURE_MAX_LEVEL levels - 1 on the texture\'s own WebGL texture, read from Texture.impl._glTexture (internal), ' +
      'and restores the TEXTURE_2D binding of the active unit afterwards, so PlayCanvas\'s own record of what is bound ' +
      'stays true.',
    risk:
      'impl and _glTexture are internal and may be renamed, or PlayCanvas may move to texStorage2D. A missing object ' +
      'answers false and createTexture fails the batch (answers failed) rather than hold a texture that may draw black. If a ' +
      'later PlayCanvas sets the level range itself, the two settings agree.',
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

/** Asks PlayCanvas to drop the texture's level sources once uploaded (Texture#setReleaseSourceAfterUpload, @ignore). */
export function releaseTextureSources(texture: Texture): boolean {
  const t = texture as unknown as { setReleaseSourceAfterUpload?: unknown };
  if (typeof t.setReleaseSourceAfterUpload !== 'function') return false;
  (texture as unknown as { setReleaseSourceAfterUpload(): void }).setReleaseSourceAfterUpload();
  return true;
}

/** Limits a WebGL2 texture to its first `levels` levels on its own GL object (Texture.impl._glTexture); restores the 2D binding. */
export function limitWebglMipLevels(gl: WebGL2RenderingContext, texture: Texture, levels: number): boolean {
  const glTexture = (texture as unknown as { impl?: { _glTexture?: WebGLTexture | null } }).impl?._glTexture;
  if (!glTexture) return false;
  const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  gl.bindTexture(gl.TEXTURE_2D, glTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels - 1);
  gl.bindTexture(gl.TEXTURE_2D, bound);
  return true;
}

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

/** Starts a WebgpuGraphicsDevice: `initWebGpu()` without transpiler URLs (undocumented). Rejects when the method is gone. */
export function initWebgpuDevice(device: WebgpuGraphicsDevice): Promise<unknown> {
  const d = device as unknown as { initWebGpu?: unknown };
  if (typeof d.initWebGpu !== 'function') return Promise.reject(new Error('PlayCanvas WebgpuGraphicsDevice has no initWebGpu (see SHIM_CALLS initWebgpuDevice)'));
  return Promise.resolve((device as unknown as { initWebGpu(glslangUrl: undefined, twgslUrl: undefined): Promise<unknown> }).initWebGpu(undefined, undefined));
}

/** PlayCanvas's own loss flag (`GraphicsDevice#contextLost`, undocumented), or undefined when it is not a boolean any more. */
export function deviceContextLost(device: GraphicsDevice): boolean | undefined {
  const lost = (device as unknown as { contextLost?: unknown }).contextLost;
  return typeof lost === 'boolean' ? lost : undefined;
}

/** The compression families a WebGPU device was granted, from PlayCanvas's three flags; undefined when any is not a boolean. */
export function webgpuCompression(device: GraphicsDevice): WebgpuCompression | undefined {
  const d = device as unknown as { extCompressedTextureS3TC?: unknown; extCompressedTextureASTC?: unknown; extCompressedTextureETC?: unknown };
  const [bc, astc, etc2] = [d.extCompressedTextureS3TC, d.extCompressedTextureASTC, d.extCompressedTextureETC];
  return typeof bc === 'boolean' && typeof astc === 'boolean' && typeof etc2 === 'boolean' ? { bc, astc, etc2 } : undefined;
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
