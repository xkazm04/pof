/**
 * The two per-pixel rules of the CPU reference, for the rows that need one: masked coverage, and the lit colour of a
 * conformance fixture. Both need the point of the triangle a pixel's centre sees, so both go through the camera ray of
 * the pixel and the triangle's plane in world space: that is exact under perspective and after the near clip, where
 * interpolating in screen space is not.
 *
 * Masked coverage: the uv at the point, the material's uv scale, offset and wrap, the NEAREST texel of level 0, and the
 * shared alpha rule (`fragmentAlpha`, `covered`). The GPU executors filter; away from an alpha edge the two agree.
 *
 * Lit colour, for fixtures only: `litFragment` of `@pof-std/engine-render3d` at the point, with inputs that are the
 * same over the whole row (`litInputsOf`). A row whose inputs are not constants the reference holds is not shaded.
 */
import { TEXTURE_ROLES, covered, fragmentAlpha, litFragment } from '@pof-std/engine-render3d';
import type { FragmentInputs, FragmentTexels, FrameRequest } from '@pof-std/engine-render3d';
import type { HeldMaterial, HeldMesh, HeldTexture } from './held.ts';
import type { PixelRule } from './raster.ts';

/** The triangle being drawn: world position (9) and uv (6) of its three vertices. The draw loop fills it before each triangle. */
export interface WorldTriangle {
  position: Float64Array;
  uv: Float64Array;
}

export const makeTriangle = (): WorldTriangle => ({ position: new Float64Array(9), uv: new Float64Array(6) });

/** The inverse of a column-major 4x4, or undefined when it has none. */
function inverse(m: ArrayLike<number>): Float64Array | undefined {
  const a = Float64Array.from(m);
  const inv = new Float64Array(16);
  for (let i = 0; i < 4; i++) inv[i * 5] = 1;
  // Gauss-Jordan on rows of the column-major storage: the inverse of the transpose is the transpose of the inverse.
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let r = col + 1; r < 4; r++) if (Math.abs(a[r * 4 + col]) > Math.abs(a[pivot * 4 + col])) pivot = r;
    if (Math.abs(a[pivot * 4 + col]) < 1e-300) return undefined;
    for (let k = 0; k < 4; k++) {
      [a[col * 4 + k], a[pivot * 4 + k]] = [a[pivot * 4 + k], a[col * 4 + k]];
      [inv[col * 4 + k], inv[pivot * 4 + k]] = [inv[pivot * 4 + k], inv[col * 4 + k]];
    }
    const d = a[col * 4 + col];
    for (let k = 0; k < 4; k++) {
      a[col * 4 + k] /= d;
      inv[col * 4 + k] /= d;
    }
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const f = a[r * 4 + col];
      if (f === 0) continue;
      for (let k = 0; k < 4; k++) {
        a[r * 4 + k] -= f * a[col * 4 + k];
        inv[r * 4 + k] -= f * inv[col * 4 + k];
      }
    }
  }
  return inv;
}

/** The world-space rays of a frame's pixels. */
export interface Rays {
  /** Writes the ray through the centre of the pixel at (px, py) into `out`: a point on it (0..2) and its direction (3..5). */
  at(px: number, py: number, out: Float64Array): void;
}

/** The rays of a frame from `pv` = projection x view (column-major) and the viewport; undefined when `pv` cannot be inverted. */
export function raysOf(pv: ArrayLike<number>, width: number, height: number): Rays | undefined {
  const inv = inverse(pv);
  if (!inv) return undefined;
  const unproject = (x: number, y: number, z: number, out: Float64Array, o: number): void => {
    const w = inv[3] * x + inv[7] * y + inv[11] * z + inv[15];
    out[o] = (inv[0] * x + inv[4] * y + inv[8] * z + inv[12]) / w;
    out[o + 1] = (inv[1] * x + inv[5] * y + inv[9] * z + inv[13]) / w;
    out[o + 2] = (inv[2] * x + inv[6] * y + inv[10] * z + inv[14]) / w;
  };
  const far = new Float64Array(3);
  return {
    at(px, py, out) {
      const x = (px / width) * 2 - 1;
      const y = 1 - (py / height) * 2;
      unproject(x, y, 0, out, 0);
      unproject(x, y, 1, far, 0);
      out[3] = far[0] - out[0];
      out[4] = far[1] - out[1];
      out[5] = far[2] - out[2];
    },
  };
}

/** The point of a triangle a pixel's centre sees. */
export interface SeenPoint {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
}

/**
 * Where the ray of pixel (px, py) meets the plane of `t`, with the uv interpolated there by barycentric weights in
 * world space. false when the ray runs along the plane (the triangle is seen edge-on).
 */
export function seen(rays: Rays, t: WorldTriangle, px: number, py: number, ray: Float64Array, out: SeenPoint): boolean {
  rays.at(px, py, ray);
  const p = t.position;
  const e1x = p[3] - p[0], e1y = p[4] - p[1], e1z = p[5] - p[2];
  const e2x = p[6] - p[0], e2y = p[7] - p[1], e2z = p[8] - p[2];
  const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const denominator = ray[3] * nx + ray[4] * ny + ray[5] * nz;
  const nn = nx * nx + ny * ny + nz * nz;
  if (!(Math.abs(denominator) > 0) || !(nn > 0)) return false;
  const along = ((p[0] - ray[0]) * nx + (p[1] - ray[1]) * ny + (p[2] - ray[2]) * nz) / denominator;
  out.x = ray[0] + along * ray[3];
  out.y = ray[1] + along * ray[4];
  out.z = ray[2] + along * ray[5];
  const qx = out.x - p[0], qy = out.y - p[1], qz = out.z - p[2];
  // Weights of the second and third vertex: (q x e2) . n and (e1 x q) . n, over n . n.
  const wb = ((qy * e2z - qz * e2y) * nx + (qz * e2x - qx * e2z) * ny + (qx * e2y - qy * e2x) * nz) / nn;
  const wc = ((e1y * qz - e1z * qy) * nx + (e1z * qx - e1x * qz) * ny + (e1x * qy - e1y * qx) * nz) / nn;
  const wa = 1 - wb - wc;
  out.u = wa * t.uv[0] + wb * t.uv[2] + wc * t.uv[4];
  out.v = wa * t.uv[1] + wb * t.uv[3] + wc * t.uv[5];
  return true;
}

/** The alpha byte of the texel nearest (u, v) on level 0, after the material's uv scale, offset and wrap; 255 where the texture holds no alpha plane. */
export function alphaAt(texture: HeldTexture, m: HeldMaterial, u: number, v: number): number {
  if (!texture.alpha) return 255;
  const uv = m.command.uv;
  const wrap = (c: number): number => (m.command.wrap === 'repeat' ? c - Math.floor(c) : Math.min(1, Math.max(0, c)));
  const x = Math.min(texture.width - 1, Math.floor(wrap(u * uv[0] + uv[2]) * texture.width));
  const y = Math.min(texture.height - 1, Math.floor(wrap(v * uv[1] + uv[3]) * texture.height));
  return texture.alpha[y * texture.width + x];
}

/**
 * What `litFragment` needs of a row beside the pixel's position, when all of it is constant over the row and held by
 * the reference; undefined when the reference cannot shade the row, and it then says why: the frame carries a shadow
 * block (it has no shadow map), the material is not of kind `standard`, a texture the material names is not one colour
 * at every level of an `rgba8` texture (it filters nothing and samples no level), or the mesh's vertices differ in a
 * normal, a tangent or a color0 the material reads. `transform` is the row's 16 matrix entries: the vertex normal and
 * tangent are turned by its upper 3x3 and normalised.
 */
export function litInputsOf(
  f: FrameRequest, m: HeldMaterial, mesh: HeldMesh, textures: ReadonlyMap<number, HeldTexture>, transform: ArrayLike<number>, tint: ArrayLike<number>, light: ArrayLike<number>,
): Omit<FragmentInputs, 'position' | 'shadow'> | undefined {
  const c = m.command;
  if (f.shadow !== undefined || c.kind !== 'standard') return undefined;
  const texels: FragmentTexels = {};
  for (let i = 0; i < TEXTURE_ROLES.length; i++) {
    if (c.textures[i] === 0) continue;
    const uniform = textures.get(c.textures[i])?.uniform;
    if (!uniform) return undefined;
    texels[TEXTURE_ROLES[i]] = uniform;
  }
  const turned = (v: readonly number[]): [number, number, number] => {
    const x = transform[0] * v[0] + transform[4] * v[1] + transform[8] * v[2];
    const y = transform[1] * v[0] + transform[5] * v[1] + transform[9] * v[2];
    const z = transform[2] * v[0] + transform[6] * v[1] + transform[10] * v[2];
    const l = Math.hypot(x, y, z);
    return l > 0 ? [x / l, y / l, z / l] : [0, 1, 0];
  };
  const inputs: Omit<FragmentInputs, 'position' | 'shadow'> = { material: c, texels, tint: [tint[0], tint[1], tint[2], tint[3]], light: [light[0], light[1]] };
  if (mesh.hasNormals) {
    if (!mesh.normal) return undefined;
    inputs.vertexNormal = turned(mesh.normal);
  }
  if (c.textures[1] !== 0 && c.normalSpace === 'tangent') {
    if (!mesh.tangent) return undefined;
    inputs.tangent = { direction: turned(mesh.tangent.direction), sign: mesh.tangent.sign };
  }
  if (c.vertexColor === 'tint') {
    if (!mesh.color0) return undefined;
    inputs.color0 = mesh.color0;
  }
  return inputs;
}

/**
 * The pixel rule of one row: `covered` when the material is masked, `shade` when the frame is lit and the row can be
 * shaded. `mask` is the masked material's base-colour texture; `lit` the row's constant inputs.
 */
export function rowRule(
  f: FrameRequest, m: HeldMaterial, rays: Rays, triangle: WorldTriangle, tint: ArrayLike<number>, mask: HeldTexture | undefined,
  lit: Omit<FragmentInputs, 'position' | 'shadow'> | undefined,
): PixelRule {
  const ray = new Float64Array(6);
  const point: SeenPoint = { x: 0, y: 0, z: 0, u: 0, v: 0 };
  const rule: PixelRule = {};
  if (mask) {
    const tintBytes = [tint[0], tint[1], tint[2], tint[3]];
    // A pixel whose ray runs along the triangle's plane sees no point of it: cut.
    rule.covered = (px, py) => seen(rays, triangle, px, py, ray, point) && covered(m.command, fragmentAlpha(alphaAt(mask, m, point.u, point.v), m.command, tintBytes));
  }
  if (lit) {
    rule.shade = (px, py, color, at) => {
      if (!seen(rays, triangle, px, py, ray, point)) return;
      const c = litFragment(f, { ...lit, position: [point.x, point.y, point.z] }).color;
      color[at] = c[0];
      color[at + 1] = c[1];
      color[at + 2] = c[2];
    };
  }
  return rule;
}
