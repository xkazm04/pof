/**
 * The vertex formats PlayCanvas reads, all through its public `VertexFormat`.
 *
 * Mesh layouts. The boundary's vertex bytes are uploaded as they arrive, so each layout is described element by
 * element in the order the bytes lie: PlayCanvas packs an interleaved format's elements one after another, each
 * rounded up to 4 bytes, which lands every element exactly on the boundary's offset (pms1: 0, 8, 12, 16, 20 in a
 * 24-byte vertex; terrain: 0, 12 in 20). `test/formats.test.ts` checks the offsets PlayCanvas computes. pms1's
 * integers are read normalised (position and uv as unsigned 16-bit, normal and tangent as signed 8-bit, colour as
 * unsigned 8-bit); the decode (offset + q * scale) is applied in the vertex stage. Normal and tangent are declared only
 * so the stride and the later offsets come out right: no shader reads them yet.
 *
 * Semantics are attribute locations in PlayCanvas: the instance columns take ATTR11..ATTR15 (locations 11..15), and
 * TANGENT shares location 13 and TEXCOORD6/7 locations 11/12, so the tangent goes in ATTR2 and nothing else of a mesh
 * uses 11..15.
 *
 * Instances: the model matrix as four f32 columns and the entity id as a u32, 68 bytes per instance.
 */
import {
  SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SEMANTIC_ATTR2, SEMANTIC_COLOR, SEMANTIC_NORMAL,
  SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, TYPE_FLOAT32, TYPE_INT8, TYPE_UINT16, TYPE_UINT32, TYPE_UINT8, VertexFormat,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import type { MeshLayout } from '@pof-std/engine-render3d';

/** Per instance: model matrix (16 f32) + entity id (u32). */
export const INSTANCE_FLOATS = 17;
export const INSTANCE_BYTES = INSTANCE_FLOATS * 4;

export function vertexFormatOf(device: GraphicsDevice, layout: MeshLayout): VertexFormat {
  if (layout === 'pms1') {
    return new VertexFormat(device, [
      { semantic: SEMANTIC_POSITION, components: 4, type: TYPE_UINT16, normalize: true },
      { semantic: SEMANTIC_NORMAL, components: 4, type: TYPE_INT8, normalize: true },
      { semantic: SEMANTIC_ATTR2, components: 4, type: TYPE_INT8, normalize: true },
      { semantic: SEMANTIC_TEXCOORD0, components: 2, type: TYPE_UINT16, normalize: true },
      { semantic: SEMANTIC_COLOR, components: 4, type: TYPE_UINT8, normalize: true },
    ]);
  }
  return new VertexFormat(device, [
    { semantic: SEMANTIC_POSITION, components: 3, type: TYPE_FLOAT32 },
    { semantic: SEMANTIC_TEXCOORD0, components: 2, type: TYPE_FLOAT32 },
  ]);
}

export function instanceFormatOf(device: GraphicsDevice): VertexFormat {
  return new VertexFormat(device, [
    { semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 },
    { semantic: SEMANTIC_ATTR12, components: 4, type: TYPE_FLOAT32 },
    { semantic: SEMANTIC_ATTR13, components: 4, type: TYPE_FLOAT32 },
    { semantic: SEMANTIC_ATTR14, components: 4, type: TYPE_FLOAT32 },
    { semantic: SEMANTIC_ATTR15, components: 1, type: TYPE_UINT32, asInt: true },
  ]);
}
