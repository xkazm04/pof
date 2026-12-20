/**
 * Builders of resource commands for scenes and tests: a `pms1` mesh from float positions, materials of one colour, and
 * `rgba8` textures written texel by texel. Pure data; the conformance scenes and the executors' tests share them.
 */
import { LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, levelBytes } from './resources.ts';
import type { MaterialCommand, MeshCommand, TextureCommand } from './resources.ts';

/** Offset and scale that carry `values` (stride `n`, axis `a`) exactly at both ends of 0..65535. */
function quantRange(values: readonly number[], n: number, a: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = a; i < values.length; i += n) {
    lo = Math.min(lo, values[i]);
    hi = Math.max(hi, values[i]);
  }
  return values.length === 0 ? [0, 1] : [lo, hi - lo];
}

const quantise = (v: number, offset: number, scale: number): number => (scale === 0 ? 0 : Math.round(((v - offset) / scale) * 65535));

/**
 * Builds a `pms1` mesh from float positions (xyz per vertex) and per-LOD indices, for scenes and tests: the decode
 * spans each axis exactly, so the ends of every axis decode to themselves. Every vertex has the normal `normal` (default
 * +Z; each component stored as `round(n * 127)`), tangent +X with w = +1 and color0 from `colors` (four bytes per
 * vertex) or white; uv0 from `uvs` (uv per vertex) or 0. A LOD's parts default to one part of all its indices. Indices are 16-bit when every vertex fits, else
 * 32-bit.
 */
export function pms1Mesh(
  id: number, positions: readonly number[], lods: readonly { indices: readonly number[]; parts?: readonly number[] }[], uvs?: readonly number[],
  normal: readonly [number, number, number] = [0, 0, 1], colors?: readonly number[],
): MeshCommand {
  const n = positions.length / 3;
  const pos = [0, 1, 2].map((a) => quantRange(positions, 3, a));
  const uv = [0, 1].map((a) => (uvs ? quantRange(uvs, 2, a) : [0, 1]) as [number, number]);
  const vertices = new Uint8Array(n * LAYOUT_STRIDE.pms1);
  const dv = new DataView(vertices.buffer);
  for (let v = 0; v < n; v++) {
    const o = v * LAYOUT_STRIDE.pms1;
    for (let a = 0; a < 3; a++) dv.setUint16(o + PMS1_LAYOUT_OFFSETS.position + a * 2, quantise(positions[v * 3 + a], pos[a][0], pos[a][1]), true);
    for (let a = 0; a < 3; a++) dv.setInt8(o + PMS1_LAYOUT_OFFSETS.normal + a, Math.round(normal[a] * 127));
    vertices.set([127, 0, 0, 127], o + PMS1_LAYOUT_OFFSETS.tangent);
    for (let a = 0; a < 2; a++) dv.setUint16(o + PMS1_LAYOUT_OFFSETS.uv0 + a * 2, uvs ? quantise(uvs[v * 2 + a], uv[a][0], uv[a][1]) : 0, true);
    vertices.set(colors ? colors.slice(v * 4, v * 4 + 4) : [255, 255, 255, 255], o + PMS1_LAYOUT_OFFSETS.color0);
  }
  const wide = n > 65536;
  return {
    op: 'createMesh', id, layout: 'pms1', vertices,
    decode: {
      positionOffset: [pos[0][0], pos[1][0], pos[2][0]], positionScale: [pos[0][1], pos[1][1], pos[2][1]],
      uvOffset: [uv[0][0], uv[1][0]], uvScale: [uv[0][1], uv[1][1]],
    },
    lods: lods.map((l) => ({
      indices: wide ? Uint32Array.from(l.indices) : Uint16Array.from(l.indices),
      parts: Uint32Array.from(l.parts ?? [0, l.indices.length]),
    })),
  };
}

/**
 * A material of `baseColor` alone: no textures, uv scale 1 and offset 0, repeat, no vertex colour, no normals; kind
 * `standard`, no family, `opaque`.
 */
export function flatMaterial(id: number, baseColor: [number, number, number, number]): MaterialCommand {
  return {
    op: 'createMaterial', id, baseColor, textures: [0, 0, 0, 0, 0], uv: [1, 1, 0, 0], wrap: 'repeat', vertexColor: 'none', normalSpace: 'none',
    kind: 'standard', coverage: 'opaque',
  };
}

/** `flatMaterial` with the base-colour texture `texture` and `masked` coverage: a fragment whose alpha is below `alphaCutoff` is cut. */
export function maskedMaterial(id: number, baseColor: [number, number, number, number], texture: number, alphaCutoff: number): MaterialCommand {
  return { ...flatMaterial(id, baseColor), textures: [texture, 0, 0, 0, 0], coverage: 'masked', alphaCutoff };
}

/**
 * An `rgba8` texture whose texel (x, y) of level `level` is `texel(x, y, level)`, with `levels` levels (default: one).
 * `rgba8` is the one target every executor takes, so a scene that writes its own texels needs no transcoder.
 */
export function rgba8Texture(
  id: number, width: number, height: number, srgb: boolean, texel: (x: number, y: number, level: number) => readonly [number, number, number, number], levels = 1,
): TextureCommand {
  const out: Uint8Array[] = [];
  for (let l = 0; l < levels; l++) {
    const w = Math.max(1, Math.floor(width / 2 ** l));
    const h = Math.max(1, Math.floor(height / 2 ** l));
    const bytes = new Uint8Array(levelBytes('rgba8', width, height, l));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bytes.set(texel(x, y, l), (y * w + x) * 4);
    out.push(bytes);
  }
  return { op: 'createTexture', id, target: 'rgba8', srgb, width, height, levels: out };
}

/** A 4 x 4 `rgba8` texture of one colour with its full chain of three levels, so no filter and no level choice changes what it samples as. */
export function flatTexture(id: number, rgba: readonly [number, number, number, number], srgb: boolean): TextureCommand {
  return rgba8Texture(id, 4, 4, srgb, () => rgba, 3);
}
