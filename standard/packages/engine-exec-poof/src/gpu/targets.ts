/**
 * The WebGPU backend's capture targets and their readback. A capture draws into three textures of the viewport size
 * (created on the first capture) and copies all three into one mappable buffer, then unpacks it. render draws to
 * the canvas with only a depth buffer of its own (`createPresentDepth`).
 *
 * - colour: `rgba8unorm` (no sRGB, sample count 1), read back as RGBA8;
 * - entity ids: `r32uint`, read back as u32, exact for the full range;
 * - depth: `depth32float`, read back as f32 through its depth aspect, 0 near .. 1 far.
 *
 * WebGPU texture rows start at the top and its depth is already 0..1, so the readback is neither flipped nor
 * remapped. Each copy's `bytesPerRow` is the row's bytes rounded up to 256, as `copyTextureToBuffer` requires.
 */
import type { Capture } from '@pof-std/engine-render3d';

/** GPUTextureUsage / GPUBufferUsage / GPUMapMode / GPUShaderStage bits, spelled out so nothing reads a browser global. */
export const TEXTURE_USAGE = { COPY_SRC: 0x01, COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 } as const;
export const BUFFER_USAGE = { MAP_READ: 0x01, COPY_SRC: 0x04, COPY_DST: 0x08, INDEX: 0x10, VERTEX: 0x20, UNIFORM: 0x40, STORAGE: 0x80 } as const;
export const MAP_READ = 0x01;
export const SHADER_STAGE = { VERTEX: 0x1, FRAGMENT: 0x2 } as const;

/** The capture's colour target, and the canvas format where the browser names no preferred one. */
export const COLOR_FORMAT: GPUTextureFormat = 'rgba8unorm';

/**
 * The format `render` presents in: the canvas's preferred format (`navigator.gpu.getPreferredCanvasFormat()`, which is
 * `bgra8unorm` or `rgba8unorm`), so the browser composites the canvas without converting it. Both are 8-bit unorm and
 * not sRGB, so the shader's encoded sRGB values reach the screen the same way. A capture never uses it: its colour
 * target is `COLOR_FORMAT` whatever the canvas is.
 */
export function presentFormatOf(gpu: { getPreferredCanvasFormat?: () => GPUTextureFormat }): GPUTextureFormat {
  let preferred: GPUTextureFormat | undefined;
  try {
    preferred = typeof gpu.getPreferredCanvasFormat === 'function' ? gpu.getPreferredCanvasFormat() : undefined;
  } catch {
    preferred = undefined;
  }
  return preferred === 'bgra8unorm' || preferred === 'rgba8unorm' ? preferred : COLOR_FORMAT;
}
export const ID_FORMAT: GPUTextureFormat = 'r32uint';
export const DEPTH_FORMAT: GPUTextureFormat = 'depth32float';
/** Bytes per pixel across the three capture targets: 4 + 4 + 4. */
export const TARGET_BYTES_PER_PIXEL = 12;
/** Bytes per pixel of render's depth buffer (depth32float). */
export const PRESENT_DEPTH_BYTES_PER_PIXEL = 4;

/** render's depth buffer: depth32float of the viewport size, for the depth test only (never read back); `samples` per pixel. */
export function createPresentDepth(device: GPUDevice, width: number, height: number, samples: 1 | 4 = 1): GPUTexture {
  return device.createTexture({
    label: 'poof present depth', size: [width, height], format: DEPTH_FORMAT, sampleCount: samples, mipLevelCount: 1,
    usage: TEXTURE_USAGE.RENDER_ATTACHMENT,
  });
}

export interface Targets {
  width: number;
  height: number;
  color: GPUTexture;
  ids: GPUTexture;
  depth: GPUTexture;
  colorView: GPUTextureView;
  idsView: GPUTextureView;
  depthView: GPUTextureView;
}

export function createTargets(device: GPUDevice, width: number, height: number): Targets {
  const make = (format: GPUTextureFormat, label: string): GPUTexture => device.createTexture({
    label, size: [width, height], format, sampleCount: 1, mipLevelCount: 1,
    usage: TEXTURE_USAGE.RENDER_ATTACHMENT | TEXTURE_USAGE.COPY_SRC,
  });
  const color = make(COLOR_FORMAT, 'poof color');
  const ids = make(ID_FORMAT, 'poof entity ids');
  const depth = make(DEPTH_FORMAT, 'poof depth');
  return {
    width, height, color, ids, depth,
    colorView: color.createView(), idsView: ids.createView(), depthView: depth.createView(),
  };
}

export function destroyTargets(t: Targets): void {
  t.color.destroy();
  t.ids.destroy();
  t.depth.destroy();
}

/** Bytes per row of one 4-byte-per-pixel target in the readback buffer: a multiple of 256. */
export const rowBytesOf = (width: number): number => Math.ceil((width * 4) / 256) * 256;

/**
 * Records copies of the three targets into one new mappable buffer: colour, then ids, then depth, each `rowBytes`
 * per row. The caller maps it, unpacks it and destroys it.
 */
export function encodeReadback(device: GPUDevice, encoder: GPUCommandEncoder, t: Targets): GPUBuffer {
  const rowBytes = rowBytesOf(t.width);
  const section = rowBytes * t.height;
  const buffer = device.createBuffer({ label: 'poof readback', size: section * 3, usage: BUFFER_USAGE.MAP_READ | BUFFER_USAGE.COPY_DST });
  const size = [t.width, t.height];
  encoder.copyTextureToBuffer({ texture: t.color }, { buffer, offset: 0, bytesPerRow: rowBytes, rowsPerImage: t.height }, size);
  encoder.copyTextureToBuffer({ texture: t.ids }, { buffer, offset: section, bytesPerRow: rowBytes, rowsPerImage: t.height }, size);
  encoder.copyTextureToBuffer(
    { texture: t.depth, aspect: 'depth-only' }, { buffer, offset: section * 2, bytesPerRow: rowBytes, rowsPerImage: t.height }, size,
  );
  return buffer;
}

/** Copies a mapped readback into a capture, dropping each row's padding. The mapped range may be unmapped after. */
export function unpackReadback(mapped: ArrayBuffer, width: number, height: number): Capture {
  const rowBytes = rowBytesOf(width);
  const section = rowBytes * height;
  const src = new Uint8Array(mapped);
  const color = new Uint8Array(width * height * 4);
  const ids = new Uint8Array(width * height * 4);
  const depth = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const at = y * rowBytes;
    const to = y * width * 4;
    color.set(src.subarray(at, at + width * 4), to);
    ids.set(src.subarray(section + at, section + at + width * 4), to);
    depth.set(src.subarray(section * 2 + at, section * 2 + at + width * 4), to);
  }
  return { width, height, color, entityIds: new Uint32Array(ids.buffer), depth: new Float32Array(depth.buffer) };
}
