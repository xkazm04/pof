/**
 * The capture targets and their readback, all through PlayCanvas's public Texture / RenderTarget API.
 *
 * Two render targets of the viewport size share one depth texture (each pass clears it):
 *  - colour: RGBA8 unorm (linear, not sRGB, so nothing converts the written colour);
 *  - ids:    RGBA32U, channel 0 the entity id, channel 1 the window depth's f32 bits, cleared to (0, bits of 1.0).
 * Both use RENDERTARGET_ORIGIN_NATIVE: PlayCanvas flips nothing, the row order is the API's own (WebGL2 bottom-up,
 * WebGPU top-down) and `unpack` turns it into a capture whose row 0 is the top row.
 *
 * `Texture.read` is PlayCanvas's own readback: WebGL2 readPixels into a pixel-pack buffer behind a fence, WebGPU
 * copyTextureToBuffer + mapAsync. It rejects on a lost context or device rather than returning unread memory.
 */
import {
  FILTER_NEAREST, PIXELFORMAT_DEPTH, PIXELFORMAT_RGBA32U, PIXELFORMAT_RGBA8, RENDERTARGET_ORIGIN_NATIVE, RenderTarget, Texture,
  pixelFormatInfo,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import type { Capture } from '@pof-std/engine-render3d';

export interface Targets {
  width: number;
  height: number;
  color: Texture;
  ids: Texture;
  depth: Texture;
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
  return { width, height, color, ids, depth, colorTarget, idTarget };
}

export function destroyTargets(t: Targets): void {
  t.colorTarget.destroy();
  t.idTarget.destroy();
  t.color.destroy();
  t.ids.destroy();
  t.depth.destroy();
}

/** GPU bytes of the three textures, from PlayCanvas's own per-format sizes. */
export function targetBytes(t: Targets): number {
  const px = t.width * t.height;
  return [PIXELFORMAT_RGBA8, PIXELFORMAT_RGBA32U, PIXELFORMAT_DEPTH].reduce((n, f) => n + px * (pixelFormatInfo.get(f)?.size ?? 0), 0);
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
