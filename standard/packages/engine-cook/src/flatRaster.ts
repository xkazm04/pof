/**
 * A small flat rasteriser for the paintable template's pictures: textured triangles drawn orthographically from a
 * camera that circles the figure at eye level, with a z-buffer, nearest texture sampling and, when asked, a plain
 * lambert term from a fixed light so overlapping parts of one colour stay readable. No perspective, no filtering:
 * it shows where each island ends up, it is not a renderer. Also the PNG reading and writing the template uses.
 */
import sharp from 'sharp';
import type { RawImage } from './texture.ts';

/** Triangles in the world frame: xyz per vertex, uv per vertex (0..1, v = 0 on the top row). */
export interface RasterMesh {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export interface RasterView {
  /**
   * Where the camera stands, around +Y: 0 in front of the figure (on +z, looking toward -z), 90 on its +x side,
   * 180 behind it.
   */
  azimuthDegrees: number;
  width: number;
  height: number;
  /** Pixels per metre. */
  scale: number;
  /** The world point drawn at the image's centre. */
  centre: [number, number, number];
}

export interface RasterOptions {
  background: [number, number, number, number];
  /** Multiply by 0.55 + 0.45 * max(0, n . l) with the light from the camera's upper left. */
  shade?: boolean;
}

/** v rotated by the unit quaternion q (x, y, z, w). */
export function rotateByQuat(q: readonly number[], x: number, y: number, z: number): [number, number, number] {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)];
}

/** A copy of the mesh with every position rotated by `r` and moved by `t`. */
export function placeMesh(m: RasterMesh, t: readonly number[], r: readonly number[]): RasterMesh {
  const positions = new Float32Array(m.positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const p = rotateByQuat(r, m.positions[i], m.positions[i + 1], m.positions[i + 2]);
    positions[i] = p[0] + t[0];
    positions[i + 1] = p[1] + t[1];
    positions[i + 2] = p[2] + t[2];
  }
  return { positions, uvs: m.uvs, indices: m.indices };
}

export function rasterize(meshes: readonly RasterMesh[], texture: RawImage, view: RasterView, o: RasterOptions): RawImage {
  const { width: W, height: H, scale, centre } = view;
  const a = (view.azimuthDegrees * Math.PI) / 180;
  // Toward the camera, and the screen's right (forward x up).
  const tc = [Math.sin(a), 0, Math.cos(a)];
  const rt = [Math.cos(a), 0, -Math.sin(a)];
  const light = [-0.45 * rt[0] + 0.5 * tc[0], 0.75, -0.45 * rt[2] + 0.5 * tc[2]];
  const ll = Math.hypot(light[0], light[1], light[2]);
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set(o.background, i * 4);
  const depth = new Float64Array(W * H).fill(-Infinity);
  const sx = new Float64Array(3), sy = new Float64Array(3), sz = new Float64Array(3), su = new Float64Array(3), sv = new Float64Array(3);
  for (const m of meshes) {
    const P = m.positions;
    for (let t = 0; t < m.indices.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const v = m.indices[t + k];
        const dx = P[v * 3] - centre[0], dy = P[v * 3 + 1] - centre[1], dz = P[v * 3 + 2] - centre[2];
        sx[k] = W / 2 + (dx * rt[0] + dz * rt[2]) * scale;
        sy[k] = H / 2 - dy * scale;
        sz[k] = dx * tc[0] + dz * tc[2];
        su[k] = m.uvs[v * 2];
        sv[k] = m.uvs[v * 2 + 1];
      }
      const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
      if (area === 0) continue;
      let shade = 1;
      if (o.shade) {
        const [i0, i1, i2] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
        const e1 = [P[i1 * 3] - P[i0 * 3], P[i1 * 3 + 1] - P[i0 * 3 + 1], P[i1 * 3 + 2] - P[i0 * 3 + 2]];
        const e2 = [P[i2 * 3] - P[i0 * 3], P[i2 * 3 + 1] - P[i0 * 3 + 1], P[i2 * 3 + 2] - P[i0 * 3 + 2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const nl = Math.hypot(n[0], n[1], n[2]) || 1;
        // Closed meshes wound outward: the side facing the camera is the outside.
        const facing = Math.sign(n[0] * tc[0] + n[2] * tc[2]) || 1;
        shade = 0.55 + 0.45 * Math.max(0, (facing * (n[0] * light[0] + n[1] * light[1] + n[2] * light[2])) / (nl * ll));
      }
      const x0 = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2]))), x1 = Math.min(W - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
      const y0 = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2]))), y1 = Math.min(H - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5;
          const w0 = ((sx[1] - px) * (sy[2] - py) - (sx[2] - px) * (sy[1] - py)) / area;
          const w1 = ((sx[2] - px) * (sy[0] - py) - (sx[0] - px) * (sy[2] - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * sz[0] + w1 * sz[1] + w2 * sz[2];
          const at = y * W + x;
          if (z <= depth[at]) continue;
          depth[at] = z;
          const u = w0 * su[0] + w1 * su[1] + w2 * su[2], v = w0 * sv[0] + w1 * sv[1] + w2 * sv[2];
          const tx = Math.min(texture.width - 1, Math.max(0, Math.floor(u * texture.width)));
          const ty = Math.min(texture.height - 1, Math.max(0, Math.floor(v * texture.height)));
          const src = (ty * texture.width + tx) * 4;
          for (let c = 0; c < 3; c++) rgba[at * 4 + c] = Math.round(texture.rgba[src + c] * shade);
          rgba[at * 4 + 3] = 255;
        }
      }
    }
  }
  return { width: W, height: H, rgba };
}

/** PNG bytes of an RGBA image; the same image gives the same bytes. */
export async function encodePng(img: RawImage): Promise<Buffer> {
  return sharp(Buffer.from(img.rgba.buffer, img.rgba.byteOffset, img.rgba.byteLength), { raw: { width: img.width, height: img.height, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: false, palette: false })
    .toBuffer();
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** Whether the bytes start with the PNG signature. */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((v, i) => bytes[i] === v);
}

/**
 * A PNG file decoded to RGBA (alpha 255 where the file has none). Rejects, with a message that says which, bytes that
 * are not a PNG (sharp would read a JPEG or a WebP just as well) and a PNG that cannot be decoded.
 */
export async function decodePng(bytes: Uint8Array): Promise<RawImage> {
  if (!isPng(bytes)) throw new Error('not a PNG: the file does not start with the PNG signature');
  let decoded: { data: Buffer; info: { width: number; height: number; channels: number } };
  try {
    decoded = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch (e) {
    throw new Error(`cannot decode the PNG: ${(e as Error).message}`);
  }
  const { data, info } = decoded;
  if (info.channels !== 4) throw new Error(`decoded to ${info.channels} channels, expected 4`);
  return { width: info.width, height: info.height, rgba: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}
