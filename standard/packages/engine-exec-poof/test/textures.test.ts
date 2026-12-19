/** Poof's own texture format table: each target's WebGL2 and WebGPU formats, and what must be present to report it. */
import { describe, expect, it } from 'vitest';
import { levelBytes } from '@pof-std/engine-render3d';
import {
  GL_TEXTURE_FORMATS, GPU_TEXTURE_FORMATS, glTextureTargets, gpuFeaturesToRequest, gpuLevelCopy, gpuTextureTargets, levelSize,
} from '../src/textures.ts';

describe('the WebGL2 format table', () => {
  it('names each target\'s linear and sRGB internal format and the extension it needs', () => {
    expect(GL_TEXTURE_FORMATS).toEqual({
      bc7: { linear: 0x8e8c, srgb: 0x8e8d, extension: 'EXT_texture_compression_bptc', compressed: true },
      astc4x4: { linear: 0x93b0, srgb: 0x93d0, extension: 'WEBGL_compressed_texture_astc', compressed: true },
      etc2: { linear: 0x9278, srgb: 0x9279, extension: 'WEBGL_compressed_texture_etc', compressed: true },
      rgba8: { linear: 0x8058, srgb: 0x8c43, compressed: false },
    });
  });

  it('reports a target only when its extension is present, and rgba8 always, in the preferred order', () => {
    expect(glTextureTargets(() => false)).toEqual(['rgba8']);
    expect(glTextureTargets(() => true)).toEqual(['bc7', 'astc4x4', 'etc2', 'rgba8']);
    const asked: string[] = [];
    const only = glTextureTargets((name) => {
      asked.push(name);
      return name === 'WEBGL_compressed_texture_etc';
    });
    expect(only).toEqual(['etc2', 'rgba8']);
    expect(asked).toEqual(['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc']);
  });
});

describe('the WebGPU format table', () => {
  it('names each target\'s format, its sRGB form and the feature it needs', () => {
    expect(GPU_TEXTURE_FORMATS).toEqual({
      bc7: { linear: 'bc7-rgba-unorm', srgb: 'bc7-rgba-unorm-srgb', feature: 'texture-compression-bc' },
      astc4x4: { linear: 'astc-4x4-unorm', srgb: 'astc-4x4-unorm-srgb', feature: 'texture-compression-astc' },
      etc2: { linear: 'etc2-rgba8unorm', srgb: 'etc2-rgba8unorm-srgb', feature: 'texture-compression-etc2' },
      rgba8: { linear: 'rgba8unorm', srgb: 'rgba8unorm-srgb' },
    });
  });

  it('requests each compressed feature the adapter offers, and reports a target only when the device has its feature', () => {
    expect(gpuFeaturesToRequest(new Set(['texture-compression-bc', 'shader-f16']))).toEqual(['texture-compression-bc']);
    expect(gpuFeaturesToRequest(new Set())).toEqual([]);
    expect(gpuTextureTargets(new Set())).toEqual(['rgba8']);
    expect(gpuTextureTargets(new Set(['texture-compression-astc', 'texture-compression-etc2']))).toEqual(['astc4x4', 'etc2', 'rgba8']);
    expect(gpuTextureTargets(new Set(['texture-compression-bc', 'texture-compression-astc', 'texture-compression-etc2']))).toEqual(['bc7', 'astc4x4', 'etc2', 'rgba8']);
  });
});

describe('level sizes and copies', () => {
  it('halves each side down to 1', () => {
    expect([0, 1, 2, 3, 4].map((l) => levelSize(16, 4, l))).toEqual([[16, 4], [8, 2], [4, 1], [2, 1], [1, 1]]);
  });

  it('describes a WebGPU level copy whose bytes are exactly levelBytes: block rows of 16 bytes per block, the physical size on a block target', () => {
    for (const target of ['bc7', 'astc4x4', 'etc2'] as const) {
      for (let l = 0; l < 4; l++) {
        const c = gpuLevelCopy(target, 8, 8, l);
        expect(c.bytesPerRow * c.rowsPerImage).toBe(levelBytes(target, 8, 8, l));
      }
      expect(gpuLevelCopy(target, 8, 8, 0)).toEqual({ bytesPerRow: 32, rowsPerImage: 2, size: [8, 8] });
      expect(gpuLevelCopy(target, 8, 8, 2)).toEqual({ bytesPerRow: 16, rowsPerImage: 1, size: [4, 4] }); // a 2 x 2 level is one whole block
      expect(gpuLevelCopy(target, 8, 8, 3)).toEqual({ bytesPerRow: 16, rowsPerImage: 1, size: [4, 4] });
    }
    expect(gpuLevelCopy('rgba8', 8, 4, 0)).toEqual({ bytesPerRow: 32, rowsPerImage: 4, size: [8, 4] });
    expect(gpuLevelCopy('rgba8', 8, 4, 3)).toEqual({ bytesPerRow: 4, rowsPerImage: 1, size: [1, 1] });
    expect(gpuLevelCopy('rgba8', 8, 4, 3).bytesPerRow * gpuLevelCopy('rgba8', 8, 4, 3).rowsPerImage).toBe(levelBytes('rgba8', 8, 4, 3));
  });
});
