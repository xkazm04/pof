/**
 * Poof's own texture format table, for both backends. Each boundary texture target maps to a WebGL2 internal format
 * and a WebGPU format, each in a linear and an sRGB form, and names the WebGL2 extension or WebGPU device feature it
 * needs. A target is reported only when that extension or feature is present; `rgba8` is core in both APIs and always
 * reported. No WebGL or WebGPU object appears here, so the table and its rules are tested in Node.
 *
 * Levels: level l of a texture is `max(1, floor(side / 2^l))` on each side, and its bytes are exactly
 * `levelBytes(target, width, height, l)`: 16 per 4 x 4 block on a block target (a partial block counts whole), 4 per
 * texel on `rgba8`.
 */
import { TEXTURE_TARGETS } from '@pof-std/engine-render3d';
import type { TextureTarget } from '@pof-std/engine-render3d';

export interface GlTextureFormat {
  /** The internal format for a linear texture. */
  linear: number;
  /** The internal format when the command says `srgb`. */
  srgb: number;
  /** The WebGL2 extension that must be enabled; absent for a core format. */
  extension?: string;
  /** True for a block format uploaded with `compressedTexSubImage2D`. */
  compressed: boolean;
}

export const GL_TEXTURE_FORMATS: Readonly<Record<TextureTarget, GlTextureFormat>> = {
  bc7: { linear: 0x8e8c, srgb: 0x8e8d, extension: 'EXT_texture_compression_bptc', compressed: true },
  astc4x4: { linear: 0x93b0, srgb: 0x93d0, extension: 'WEBGL_compressed_texture_astc', compressed: true },
  etc2: { linear: 0x9278, srgb: 0x9279, extension: 'WEBGL_compressed_texture_etc', compressed: true },
  // RGBA8 and SRGB8_ALPHA8: core WebGL2.
  rgba8: { linear: 0x8058, srgb: 0x8c43, compressed: false },
};

/**
 * The targets a WebGL2 context takes, in `TEXTURE_TARGETS` order. `extension(name)` enables and answers an extension
 * (`getExtension(name) !== null`); it is asked once per compressed target, so the formats are usable afterwards.
 */
export function glTextureTargets(extension: (name: string) => boolean): TextureTarget[] {
  return TEXTURE_TARGETS.filter((t) => {
    const name = GL_TEXTURE_FORMATS[t].extension;
    return name === undefined || extension(name);
  });
}

export interface GpuTextureFormat {
  linear: GPUTextureFormat;
  srgb: GPUTextureFormat;
  /** The feature the device must have been created with; absent for a core format. */
  feature?: GPUFeatureName;
}

export const GPU_TEXTURE_FORMATS: Readonly<Record<TextureTarget, GpuTextureFormat>> = {
  bc7: { linear: 'bc7-rgba-unorm', srgb: 'bc7-rgba-unorm-srgb', feature: 'texture-compression-bc' },
  astc4x4: { linear: 'astc-4x4-unorm', srgb: 'astc-4x4-unorm-srgb', feature: 'texture-compression-astc' },
  etc2: { linear: 'etc2-rgba8unorm', srgb: 'etc2-rgba8unorm-srgb', feature: 'texture-compression-etc2' },
  rgba8: { linear: 'rgba8unorm', srgb: 'rgba8unorm-srgb' },
};

type FeatureSet = { has(name: string): boolean };

/** The compressed-texture features of the table that the adapter offers: what `requestDevice` asks for. */
export function gpuFeaturesToRequest(adapter: FeatureSet): GPUFeatureName[] {
  const out: GPUFeatureName[] = [];
  for (const t of TEXTURE_TARGETS) {
    const f = GPU_TEXTURE_FORMATS[t].feature;
    if (f !== undefined && adapter.has(f)) out.push(f);
  }
  return out;
}

/** The targets a device takes, in `TEXTURE_TARGETS` order: those whose feature the device was granted, and rgba8. */
export function gpuTextureTargets(device: FeatureSet): TextureTarget[] {
  return TEXTURE_TARGETS.filter((t) => {
    const f = GPU_TEXTURE_FORMATS[t].feature;
    return f === undefined || device.has(f) === true;
  });
}

/** The sides of level `level`: each halves down to 1. */
export function levelSize(width: number, height: number, level: number): [number, number] {
  return [Math.max(1, Math.floor(width / 2 ** level)), Math.max(1, Math.floor(height / 2 ** level))];
}

/**
 * The `writeTexture` layout of one level: bytes per row of blocks (or texels on rgba8), rows of blocks (or texels),
 * and the copy size, which on a block target is the level's physical size (whole blocks), as WebGPU requires.
 * `bytesPerRow * rowsPerImage` is exactly `levelBytes`.
 */
export function gpuLevelCopy(target: TextureTarget, width: number, height: number, level: number): { bytesPerRow: number; rowsPerImage: number; size: [number, number] } {
  const [w, h] = levelSize(width, height, level);
  if (!GL_TEXTURE_FORMATS[target].compressed) return { bytesPerRow: w * 4, rowsPerImage: h, size: [w, h] };
  const bx = Math.ceil(w / 4);
  const by = Math.ceil(h / 4);
  return { bytesPerRow: bx * 16, rowsPerImage: by, size: [bx * 4, by * 4] };
}
