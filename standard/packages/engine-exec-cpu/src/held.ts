/**
 * What the CPU reference keeps of a mesh, a texture and a material. It is a geometry reference, so it keeps little:
 * positions and uv of a mesh, and of a texture only what masked coverage and the lit fixtures need.
 *
 * A texture. The reference decodes no block target; of an `rgba8` texture it keeps
 *  - the alpha of level 0, when some texel's alpha is not 255 (masked coverage reads it, nearest texel);
 *  - its one colour, when every texel of every level is the same (the lit fixtures' flat textures).
 * Every other byte is dropped; `bytes` is the size the texture's levels had, for accounting.
 *
 * A mesh. Beside positions and uv (and a `skin1` mesh's joints and weights) it keeps the vertex normal, the tangent and color0 only where every vertex has the
 * same one: a fixture quad. A mesh whose vertices differ in them is drawn for ids and depth like any other and cannot
 * be shaded by the reference.
 */
import { LAYOUT_STRIDE, PMS1_LAYOUT_OFFSETS, normalsOf, positionsOf, uvsOf } from '@pof-std/engine-render3d';
import type { MaterialCommand, MeshCommand, Rgba, TextureCommand, TextureTarget } from '@pof-std/engine-render3d';
import { holdSkin } from './skin.ts';
import type { HeldSkin } from './skin.ts';

export interface HeldLod { indices: Uint32Array; parts: Uint32Array }

export interface HeldMesh {
  positions: Float32Array;
  uvs: Float32Array;
  lods: HeldLod[];
  /** The bytes the mesh held when it was created. */
  bytes: number;
  /** false on a layout without a vertex normal (`terrain`). */
  hasNormals: boolean;
  /** The one vertex normal, as stored (not normalised), when every vertex has the same. */
  normal?: [number, number, number];
  /** The one tangent and bitangent sign, when every vertex has the same. */
  tangent?: { direction: [number, number, number]; sign: number };
  /** The one color0 as linear multipliers, when every vertex has the same; white on a layout without one. */
  color0?: [number, number, number];
  /** A `skin1` mesh's joints and weights (`skin.ts`); absent on the other layouts. */
  skin?: HeldSkin;
}

export interface HeldTexture {
  bytes: number;
  target: TextureTarget;
  width: number;
  height: number;
  /** `rgba8` only: level 0's alpha, one byte a texel, when some texel is not 255. Absent on an `rgba8` texture: every texel is 255. */
  alpha?: Uint8Array;
  /** `rgba8` only: the colour of every texel of every level, when they are all the same. */
  uniform?: Rgba;
}

export interface HeldMaterial {
  id: number;
  /** The factor's bytes, the colour of an unlit pixel. */
  color: Rgba;
  command: MaterialCommand;
}

/** The value all of a pms1 or skin1 mesh's vertices share at `offset` (`size` signed or unsigned bytes), or undefined when they differ. */
function shared(c: MeshCommand, offset: number, size: number): number[] | undefined {
  const stride = LAYOUT_STRIDE[c.layout];
  const n = c.vertices.length / stride;
  const first = Array.from(c.vertices.subarray(offset, offset + size));
  for (let v = 1; v < n; v++) for (let k = 0; k < size; k++) if (c.vertices[v * stride + offset + k] !== first[k]) return undefined;
  return first;
}

const signed = (b: number): number => Math.max((b > 127 ? b - 256 : b) / 127, -1);

export function holdMesh(c: MeshCommand): HeldMesh {
  const m: HeldMesh = {
    positions: positionsOf(c), uvs: uvsOf(c),
    lods: c.lods.map((l) => ({ indices: l.indices instanceof Uint32Array ? l.indices.slice() : Uint32Array.from(l.indices), parts: l.parts.slice() })),
    bytes: c.vertices.byteLength + c.lods.reduce((n, l) => n + l.indices.byteLength, 0),
    hasNormals: c.layout !== 'terrain',
  };
  const skin = holdSkin(c);
  if (skin) m.skin = skin;
  if (c.layout === 'terrain') {
    m.color0 = [1, 1, 1];
    return m;
  }
  const normals = normalsOf(c) as Float32Array;
  if (shared(c, PMS1_LAYOUT_OFFSETS.normal, 3)) m.normal = [normals[0], normals[1], normals[2]];
  const t = shared(c, PMS1_LAYOUT_OFFSETS.tangent, 4);
  if (t) m.tangent = { direction: [signed(t[0]), signed(t[1]), signed(t[2])], sign: signed(t[3]) < 0 ? -1 : 1 };
  const color = shared(c, PMS1_LAYOUT_OFFSETS.color0, 3);
  if (color) m.color0 = [color[0] / 255, color[1] / 255, color[2] / 255];
  return m;
}

export function holdTexture(c: TextureCommand): HeldTexture {
  const t: HeldTexture = { bytes: c.levels.reduce((n, l) => n + l.byteLength, 0), target: c.target, width: c.width, height: c.height };
  if (c.target !== 'rgba8') return t;
  const level0 = c.levels[0];
  let opaque = true;
  for (let i = 3; i < level0.length; i += 4) if (level0[i] !== 255) opaque = false;
  if (!opaque) {
    t.alpha = new Uint8Array(level0.length / 4);
    for (let i = 0; i < t.alpha.length; i++) t.alpha[i] = level0[i * 4 + 3];
  }
  const first: Rgba = [level0[0], level0[1], level0[2], level0[3]];
  const same = c.levels.every((l) => {
    for (let i = 0; i < l.length; i++) if (l[i] !== first[i & 3]) return false;
    return true;
  });
  if (same) t.uniform = first;
  return t;
}

export function holdMaterial(c: MaterialCommand): HeldMaterial {
  return { id: c.id, color: [c.baseColor[0], c.baseColor[1], c.baseColor[2], c.baseColor[3]], command: { ...c, baseColor: [...c.baseColor], textures: [...c.textures], uv: [...c.uv] } };
}
