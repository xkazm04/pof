/**
 * Texture targets and the capture targets, all through PlayCanvas's public Texture / RenderTarget API.
 *
 * Resource textures. Each boundary texture target maps to a PlayCanvas pixel format in a linear and an sRGB form (the
 * numbers of the pinned playcanvas.d.ts). A target is reported only when the device can take it: on WebGL2 when the
 * browser extension answers on the context this executor made (PlayCanvas enables the same extensions, but its own
 * flags for them are tagged @ignore), on WebGPU from the public flags PlayCanvas sets from the features it requested
 * and was granted. rgba8 is core on both and always reported.
 *
 * Capture targets. Two render targets of the viewport size share one depth texture (each pass clears it):
 *  - colour: RGBA8 unorm (linear, not sRGB, so nothing converts the written colour);
 *  - ids:    RGBA32U, channel 0 the entity id, channel 1 the window depth's f32 bits, cleared to (0, bits of 1.0).
 * Both use RENDERTARGET_ORIGIN_NATIVE: PlayCanvas flips nothing, the row order is the API's own (WebGL2 bottom-up,
 * WebGPU top-down) and `unpack` turns it into a capture whose row 0 is the top row.
 *
 * `Texture.read` is PlayCanvas's own readback: WebGL2 readPixels into a pixel-pack buffer behind a fence, WebGPU
 * copyTextureToBuffer + mapAsync. It rejects on a lost context or device rather than returning unread memory.
 */
import {
  FILTER_NEAREST, PIXELFORMAT_ASTC_4x4, PIXELFORMAT_ASTC_4x4_SRGB, PIXELFORMAT_BC7, PIXELFORMAT_BC7_SRGBA, PIXELFORMAT_DEPTH, PIXELFORMAT_ETC2_RGBA,
  PIXELFORMAT_ETC2_SRGBA, PIXELFORMAT_RGBA32U, PIXELFORMAT_RGBA8, PIXELFORMAT_SRGBA8, RENDERTARGET_ORIGIN_NATIVE, RenderTarget, Texture,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import { TEXTURE_TARGETS } from '@pof-std/engine-render3d';
import type { Capture, TextureTarget } from '@pof-std/engine-render3d';

export interface PcTextureFormat {
  linear: number;
  srgb: number;
  /** The WebGL2 extension the target needs; absent for a core format. */
  extension?: string;
  /** The WebgpuGraphicsDevice flag PlayCanvas sets when the target's feature was granted; absent for a core format. */
  gpuFlag?: keyof WebgpuCompressionFlags;
  compressed: boolean;
}

/** The public compression flags of a WebgpuGraphicsDevice (bc covers BC7). */
export interface WebgpuCompressionFlags {
  extCompressedTextureS3TC: boolean;
  extCompressedTextureASTC: boolean;
  extCompressedTextureETC: boolean;
}

export const PC_TEXTURE_FORMATS: Readonly<Record<TextureTarget, PcTextureFormat>> = {
  bc7: { linear: PIXELFORMAT_BC7, srgb: PIXELFORMAT_BC7_SRGBA, extension: 'EXT_texture_compression_bptc', gpuFlag: 'extCompressedTextureS3TC', compressed: true },
  astc4x4: { linear: PIXELFORMAT_ASTC_4x4, srgb: PIXELFORMAT_ASTC_4x4_SRGB, extension: 'WEBGL_compressed_texture_astc', gpuFlag: 'extCompressedTextureASTC', compressed: true },
  etc2: { linear: PIXELFORMAT_ETC2_RGBA, srgb: PIXELFORMAT_ETC2_SRGBA, extension: 'WEBGL_compressed_texture_etc', gpuFlag: 'extCompressedTextureETC', compressed: true },
  rgba8: { linear: PIXELFORMAT_RGBA8, srgb: PIXELFORMAT_SRGBA8, compressed: false },
};

/** The PlayCanvas pixel format of a target, in its sRGB form when `srgb`. */
export function pcTextureFormat(target: TextureTarget, srgb: boolean): number {
  const { linear, srgb: srgbFormat } = PC_TEXTURE_FORMATS[target];
  return srgb ? srgbFormat : linear;
}

/** The targets a WebGL2 context takes, in TEXTURE_TARGETS order; `extension(name)` is `gl.getExtension(name) !== null`. */
export function webglTextureTargets(extension: (name: string) => boolean): TextureTarget[] {
  return TEXTURE_TARGETS.filter((t) => {
    const name = PC_TEXTURE_FORMATS[t].extension;
    return name === undefined || extension(name);
  });
}

/** The targets a WebGPU device takes, in TEXTURE_TARGETS order, from PlayCanvas's public compression flags. */
export function webgpuTextureTargets(flags: WebgpuCompressionFlags): TextureTarget[] {
  return TEXTURE_TARGETS.filter((t) => {
    const flag = PC_TEXTURE_FORMATS[t].gpuFlag;
    return flag === undefined || flags[flag] === true;
  });
}

export interface Targets {
  width: number;
  height: number;
  color: Texture;
  ids: Texture;
  sharedDepth: Texture;
  colorTarget: RenderTarget;
  idTarget: RenderTarget;
}

/** float bits of 1.0: the cleared depth, written into the id target's channel 1. Exactly representable as a double. */
export const DEPTH_ONE_BITS = 0x3f800000;

function texture(device: GraphicsDevice, name: string, format: number, width: number, height: number): Texture {
  return new Texture(device, {
    name, width, height, format, mipmaps: false, minFilter: FILTER_NEAREST, magFilter: FILTER_NEAREST,
  });
}

export function createTargets(device: GraphicsDevice, width: number, height: number): Targets {
  const color = texture(device, 'poof-capture-color', PIXELFORMAT_RGBA8, width, height);
  const ids = texture(device, 'poof-capture-ids', PIXELFORMAT_RGBA32U, width, height);
  const depth = texture(device, 'poof-capture-depth', PIXELFORMAT_DEPTH, width, height);
  const common = { depthBuffer: depth, samples: 1, origin: RENDERTARGET_ORIGIN_NATIVE };
  const colorTarget = new RenderTarget({ name: 'poof-capture-color', colorBuffer: color, ...common });
  const idTarget = new RenderTarget({ name: 'poof-capture-ids', colorBuffer: ids, ...common });
  return { width, height, color, ids, sharedDepth: depth, colorTarget, idTarget };
}

export function destroyTargets(t: Targets): void {
  t.colorTarget.destroy();
  t.idTarget.destroy();
  t.color.destroy();
  t.ids.destroy();
  t.sharedDepth.destroy();
}

/** Reads both targets back. Both reads are issued before either is awaited. */
export async function readTargets(t: Targets): Promise<{ color: Uint8Array; ids: Uint32Array }> {
  const { width: w, height: h } = t;
  const [color, ids] = await Promise.all([
    t.color.read(0, 0, w, h, { renderTarget: t.colorTarget, immediate: true }),
    t.ids.read(0, 0, w, h, { renderTarget: t.idTarget, immediate: true }),
  ]);
  if (!(color instanceof Uint8Array) || color.length < w * h * 4) throw new Error(`colour readback returned ${color?.constructor?.name ?? 'nothing'} of ${color?.length ?? 0}`);
  if (!(ids instanceof Uint32Array) || ids.length < w * h * 4) throw new Error(`id readback returned ${ids?.constructor?.name ?? 'nothing'} of ${ids?.length ?? 0}`);
  return { color, ids };
}

/** Raw rows in the API's order -> a capture with row 0 the top row. `bottomUp` is true on WebGL2. */
export function unpack(w: number, h: number, raw: { color: Uint8Array; ids: Uint32Array }, bottomUp: boolean): Capture {
  const color = new Uint8Array(w * h * 4);
  const entityIds = new Uint32Array(w * h);
  const depthBits = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const src = (bottomUp ? h - 1 - y : y) * w;
    const dst = y * w;
    color.set(raw.color.subarray(src * 4, (src + w) * 4), dst * 4);
    for (let x = 0; x < w; x++) {
      entityIds[dst + x] = raw.ids[(src + x) * 4];
      depthBits[dst + x] = raw.ids[(src + x) * 4 + 1];
    }
  }
  return { width: w, height: h, color, entityIds, depth: new Float32Array(depthBits.buffer) };
}
