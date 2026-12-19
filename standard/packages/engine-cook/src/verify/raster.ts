/**
 * A small software rasteriser for the verifier's views: depth buffer, back-face culling (counter-clockwise
 * triangles are front faces, as in glTF), near-plane clipping, perspective-correct attributes, nearest texel
 * sampling and Lambert shading under one sun from the upper right of the overview. Colours are shaded in the
 * texture's own (sRGB) values. Row 0 of the image is the top row.
 */
export type Vec3 = [number, number, number];

export interface Camera {
  eye: Vec3;
  /** Orthonormal, right x forward = up. */
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  projection: { kind: 'perspective'; fovY: number } | { kind: 'ortho'; metresPerPixel: number };
}

/** An RGBA image (row 0 on top) and how UVs outside 0..1 reach it. */
export interface Sampler {
  width: number;
  height: number;
  rgba: Uint8Array;
  repeat: boolean;
}

export interface Shader {
  /** Absent: mid grey. */
  base?: Sampler;
  /** A world-space normal map: rgb to xyz in -1..1. */
  worldNormal?: Sampler;
  /** Vertex colour multiplies the base colour. */
  tint: boolean;
  /** Texels with alpha below 128 are not drawn. */
  mask: boolean;
}

export interface Batch {
  /** World-space xyz per vertex. */
  positions: Float32Array;
  /** World-space xyz per vertex; absent: each triangle's face normal. */
  normals?: Float32Array;
  /** Per vertex, material transform applied; v = 0 is the top row. */
  uvs?: Float32Array;
  /** rgba per vertex. */
  colors?: Uint8Array;
  indices: ArrayLike<number>;
  first: number;
  count: number;
}

export interface Raster {
  readonly width: number;
  readonly height: number;
  draw(camera: Camera, batch: Batch, shader: Shader): void;
  /** Packed rgb, row 0 on top. */
  rgb(): Uint8Array;
}

export const BACKGROUND: Vec3 = [118, 150, 186];
const NEAR = 0.05;
const AMBIENT = 0.4;
const DIFFUSE = 0.6;
const SUN: Vec3 = (() => {
  const l = Math.hypot(1, 2, -1);
  return [1 / l, 2 / l, -1 / l];
})();
/** Floats per clip vertex: view x, y, z, normal xyz, uv, rgba. */
const F = 12;

const wrap = (t: number, repeat: boolean): number => (repeat ? t - Math.floor(t) : Math.min(1, Math.max(0, t)));

function sample(s: Sampler, u: number, v: number, out: Float64Array): void {
  const x = Math.min(s.width - 1, Math.floor(wrap(u, s.repeat) * s.width));
  const y = Math.min(s.height - 1, Math.floor(wrap(v, s.repeat) * s.height));
  const i = (y * s.width + x) * 4;
  out[0] = s.rgba[i];
  out[1] = s.rgba[i + 1];
  out[2] = s.rgba[i + 2];
  out[3] = s.rgba[i + 3];
}

export function createRaster(width: number, height: number): Raster {
  const colour = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) colour.set(BACKGROUND, i * 3);
  const depth = new Float32Array(width * height).fill(Infinity);
  const poly = new Float64Array(F * 3);
  const clipped = new Float64Array(F * 4);
  const screen = new Float64Array(4 * 3); // sx, sy, 1/z (perspective) or z (ortho)
  const texel = new Float64Array(4);

  /** Keeps the part of the triangle with view z >= NEAR; returns the vertex count (0, 3 or 4). */
  function clipNear(): number {
    let n = 0;
    for (let i = 0; i < 3; i++) {
      const a = i * F;
      const b = ((i + 1) % 3) * F;
      const za = poly[a + 2];
      const zb = poly[b + 2];
      if (za >= NEAR) clipped.set(poly.subarray(a, a + F), F * n++);
      if (za >= NEAR !== zb >= NEAR) {
        const t = (NEAR - za) / (zb - za);
        for (let k = 0; k < F; k++) clipped[F * n + k] = poly[a + k] + (poly[b + k] - poly[a + k]) * t;
        n++;
      }
    }
    return n;
  }

  function fill(i0: number, i1: number, i2: number, perspective: boolean, shader: Shader): void {
    const [x0, y0, x1, y1, x2, y2] = [screen[i0 * 3], screen[i0 * 3 + 1], screen[i1 * 3], screen[i1 * 3 + 1], screen[i2 * 3], screen[i2 * 3 + 1]];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    // Counter-clockwise in a y-up view is clockwise on the y-down image: negative area is a front face.
    if (!(area < 0)) return;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) return;
    const [d0, d1, d2] = [screen[i0 * 3 + 2], screen[i1 * 3 + 2], screen[i2 * 3 + 2]];
    const [a0, a1, a2] = [i0 * F, i1 * F, i2 * F];
    for (let py = minY; py <= maxY; py++) {
      const sy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const sx = px + 0.5;
        const w0 = ((x2 - x1) * (sy - y1) - (y2 - y1) * (sx - x1)) / area;
        const w1 = ((x0 - x2) * (sy - y2) - (y0 - y2) * (sx - x2)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        let z: number;
        let q0 = w0, q1 = w1, q2 = w2;
        if (perspective) {
          const inv = w0 * d0 + w1 * d1 + w2 * d2;
          z = 1 / inv;
          q0 = (w0 * d0) / inv;
          q1 = (w1 * d1) / inv;
          q2 = (w2 * d2) / inv;
        } else z = w0 * d0 + w1 * d1 + w2 * d2;
        const at = py * width + px;
        if (!(z < depth[at])) continue;
        const attr = (k: number) => q0 * clipped[a0 + k] + q1 * clipped[a1 + k] + q2 * clipped[a2 + k];
        const u = attr(6);
        const v = attr(7);
        let r = 128, g = 128, b = 128;
        if (shader.base) {
          sample(shader.base, u, v, texel);
          if (shader.mask && texel[3] < 128) continue;
          [r, g, b] = [texel[0], texel[1], texel[2]];
        }
        if (shader.tint) {
          r *= attr(8) / 255;
          g *= attr(9) / 255;
          b *= attr(10) / 255;
        }
        let nx: number, ny: number, nz: number;
        if (shader.worldNormal) {
          sample(shader.worldNormal, u, v, texel);
          [nx, ny, nz] = [texel[0] / 127.5 - 1, texel[1] / 127.5 - 1, texel[2] / 127.5 - 1];
        } else [nx, ny, nz] = [attr(3), attr(4), attr(5)];
        const len = Math.hypot(nx, ny, nz) || 1;
        const light = AMBIENT + DIFFUSE * Math.max(0, (nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) / len);
        depth[at] = z;
        colour[at * 3] = Math.min(255, Math.round(r * light));
        colour[at * 3 + 1] = Math.min(255, Math.round(g * light));
        colour[at * 3 + 2] = Math.min(255, Math.round(b * light));
      }
    }
  }

  return {
    width,
    height,
    rgb: () => colour,
    draw(camera, batch, shader) {
      const { eye, right, up, forward } = camera;
      const perspective = camera.projection.kind === 'perspective';
      const k = camera.projection.kind === 'perspective' ? height / 2 / Math.tan(camera.projection.fovY / 2) : 1 / camera.projection.metresPerPixel;
      const p = batch.positions;
      const vertex = (slot: number, i: number, face: Vec3) => {
        const o = slot * F;
        const dx = p[i * 3] - eye[0], dy = p[i * 3 + 1] - eye[1], dz = p[i * 3 + 2] - eye[2];
        poly[o] = dx * right[0] + dy * right[1] + dz * right[2];
        poly[o + 1] = dx * up[0] + dy * up[1] + dz * up[2];
        poly[o + 2] = dx * forward[0] + dy * forward[1] + dz * forward[2];
        const n = batch.normals;
        poly[o + 3] = n ? n[i * 3] : face[0];
        poly[o + 4] = n ? n[i * 3 + 1] : face[1];
        poly[o + 5] = n ? n[i * 3 + 2] : face[2];
        poly[o + 6] = batch.uvs ? batch.uvs[i * 2] : 0;
        poly[o + 7] = batch.uvs ? batch.uvs[i * 2 + 1] : 0;
        for (let c = 0; c < 4; c++) poly[o + 8 + c] = batch.colors ? batch.colors[i * 4 + c] : 255;
      };
      const face: Vec3 = [0, 1, 0];
      for (let t = batch.first; t + 2 < batch.first + batch.count; t += 3) {
        const [ia, ib, ic] = [batch.indices[t], batch.indices[t + 1], batch.indices[t + 2]];
        if (!batch.normals) {
          const ux = p[ib * 3] - p[ia * 3], uy = p[ib * 3 + 1] - p[ia * 3 + 1], uz = p[ib * 3 + 2] - p[ia * 3 + 2];
          const vx = p[ic * 3] - p[ia * 3], vy = p[ic * 3 + 1] - p[ia * 3 + 1], vz = p[ic * 3 + 2] - p[ia * 3 + 2];
          [face[0], face[1], face[2]] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        }
        vertex(0, ia, face);
        vertex(1, ib, face);
        vertex(2, ic, face);
        let n = 3;
        if (perspective) n = clipNear();
        else clipped.set(poly);
        if (n < 3) continue;
        for (let i = 0; i < n; i++) {
          const o = i * F;
          const z = clipped[o + 2];
          const s = perspective ? k / z : k;
          screen[i * 3] = width / 2 + clipped[o] * s;
          screen[i * 3 + 1] = height / 2 - clipped[o + 1] * s;
          screen[i * 3 + 2] = perspective ? 1 / z : z;
        }
        for (let i = 1; i + 1 < n; i++) fill(0, i, i + 1, perspective, shader);
      }
    },
  };
}
