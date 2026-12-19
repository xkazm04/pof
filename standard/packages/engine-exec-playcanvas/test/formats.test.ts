/**
 * The pure tables of this package, tested in Node: the PlayCanvas pixel format for every boundary texture target and
 * transfer (checked against the numbers of the pinned playcanvas.d.ts, not only against the imported constants), the
 * targets each API reports from its capability flags, and the two mesh layouts as PlayCanvas vertex formats whose
 * element offsets are exactly the boundary's.
 */
import { describe, expect, it } from 'vitest';
import { PMS1_LAYOUT_OFFSETS, TERRAIN_LAYOUT_OFFSETS, TEXTURE_TARGETS } from '@pof-std/engine-render3d';
import type { TextureTarget } from '@pof-std/engine-render3d';
import { PIXELFORMAT_BC7, PIXELFORMAT_BC7_SRGBA, PIXELFORMAT_SRGBA8, TYPE_FLOAT32, TYPE_INT8, TYPE_UINT16, TYPE_UINT8 } from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import { PC_TEXTURE_FORMATS, pcTextureFormat, webglTextureTargets, webgpuTextureTargets } from '../src/targets.ts';
import { vertexFormatOf } from '../src/vertex.ts';

describe('PlayCanvas texture formats', () => {
  it('maps each target and transfer to the pixel format numbers of playcanvas 2.25.0', () => {
    const want: Record<TextureTarget, [number, number]> = { bc7: [67, 68], astc4x4: [28, 63], etc2: [23, 62], rgba8: [7, 20] };
    for (const t of TEXTURE_TARGETS) {
      expect([t, pcTextureFormat(t, false), pcTextureFormat(t, true)]).toEqual([t, ...want[t]]);
      expect(PC_TEXTURE_FORMATS[t].compressed).toBe(t !== 'rgba8');
    }
    // The same numbers as the constants the package imports, so the table and PlayCanvas cannot drift apart.
    expect([pcTextureFormat('bc7', false), pcTextureFormat('bc7', true), pcTextureFormat('rgba8', true)]).toEqual([PIXELFORMAT_BC7, PIXELFORMAT_BC7_SRGBA, PIXELFORMAT_SRGBA8]);
  });

  it('reports a WebGL2 target only when its extension answers, in TEXTURE_TARGETS order, rgba8 always', () => {
    const asked: string[] = [];
    const only = (names: string[]) => (n: string): boolean => (asked.push(n), names.includes(n));
    expect(webglTextureTargets(only([]))).toEqual(['rgba8']);
    expect(asked).toEqual(['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc']);
    expect(webglTextureTargets(only(['WEBGL_compressed_texture_etc', 'EXT_texture_compression_bptc']))).toEqual(['bc7', 'etc2', 'rgba8']);
    expect(webglTextureTargets(only(['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc']))).toEqual([...TEXTURE_TARGETS]);
  });

  it('reports a WebGPU target from the device flags PlayCanvas sets from the granted features', () => {
    expect(webgpuTextureTargets({ extCompressedTextureS3TC: false, extCompressedTextureASTC: false, extCompressedTextureETC: false })).toEqual(['rgba8']);
    expect(webgpuTextureTargets({ extCompressedTextureS3TC: true, extCompressedTextureASTC: false, extCompressedTextureETC: false })).toEqual(['bc7', 'rgba8']);
    expect(webgpuTextureTargets({ extCompressedTextureS3TC: true, extCompressedTextureASTC: true, extCompressedTextureETC: true })).toEqual([...TEXTURE_TARGETS]);
  });
});

describe('the mesh layouts as PlayCanvas vertex formats', () => {
  // VertexFormat keeps the device only to hand it on; the layout arithmetic needs none.
  const device = {} as GraphicsDevice;

  it('pms1: five normalised elements at the boundary offsets, 24 bytes, no expansion', () => {
    const f = vertexFormatOf(device, 'pms1');
    expect(f.size).toBe(24);
    expect(f.elements.map((e) => [e.offset, e.numComponents, e.dataType, e.normalize, e.stride])).toEqual([
      [PMS1_LAYOUT_OFFSETS.position, 4, TYPE_UINT16, true, 24],
      [PMS1_LAYOUT_OFFSETS.normal, 4, TYPE_INT8, true, 24],
      [PMS1_LAYOUT_OFFSETS.tangent, 4, TYPE_INT8, true, 24],
      [PMS1_LAYOUT_OFFSETS.uv0, 2, TYPE_UINT16, true, 24],
      [PMS1_LAYOUT_OFFSETS.color0, 4, TYPE_UINT8, true, 24],
    ]);
  });

  it('terrain: float position and uv at the boundary offsets, 20 bytes', () => {
    const f = vertexFormatOf(device, 'terrain');
    expect(f.size).toBe(20);
    expect(f.elements.map((e) => [e.offset, e.numComponents, e.dataType, e.normalize])).toEqual([
      [TERRAIN_LAYOUT_OFFSETS.position, 3, TYPE_FLOAT32, false],
      [TERRAIN_LAYOUT_OFFSETS.uv0, 2, TYPE_FLOAT32, false],
    ]);
  });

  it('no mesh semantic shares an attribute location with the instance columns (ATTR11..ATTR15)', () => {
    for (const layout of ['pms1', 'terrain'] as const) {
      for (const e of vertexFormatOf(device, layout).elements) expect(['ATTR11', 'ATTR12', 'ATTR13', 'ATTR14', 'ATTR15', 'TANGENT', 'TEXCOORD6', 'TEXCOORD7']).not.toContain(e.name);
    }
  });
});
