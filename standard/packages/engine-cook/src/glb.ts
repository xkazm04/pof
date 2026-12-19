import type { GateLog } from './gates.ts';

export interface SourcePrimitive {
  slot: string;
  positions: Float32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  /** rgba, 0..1 */
  colors?: Float32Array;
  indices: Uint32Array;
}
export interface SourceMesh {
  name: string;
  primitives: SourcePrimitive[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

const MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const MAX_DEPTH = 64;

type Mat = number[]; // column-major 4x4

function identity(): Mat {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
function multiply(a: Mat, b: Mat): Mat {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  return out;
}
function localMatrix(node: Json): Mat | undefined {
  const finite = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
  if (node.matrix !== undefined) return finite(node.matrix, 16) ? node.matrix.slice() : undefined;
  const t = node.translation ?? [0, 0, 0];
  const q = node.rotation ?? [0, 0, 0, 1];
  const s = node.scale ?? [1, 1, 1];
  if (!finite(t, 3) || !finite(q, 4) || !finite(s, 3)) return undefined;
  const [x, y, z, w] = q;
  const n = Math.hypot(x, y, z, w) || 1;
  const [qx, qy, qz, qw] = [x / n, y / n, z / n, w / n];
  const r = [
    1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw),
    2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw),
    2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy),
  ]; // columns of the rotation
  return [
    r[0] * s[0], r[1] * s[0], r[2] * s[0], 0,
    r[3] * s[1], r[4] * s[1], r[5] * s[1], 0,
    r[6] * s[2], r[7] * s[2], r[8] * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

/** Upper 3x3 cofactor-based inverse transpose and the determinant sign. */
function normalMatrix(m: Mat): { n: number[]; det: number } {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10]; // columns (a,b,c) (d,e,f) (g,h,i)
  const c0 = [e * i - f * h, f * g - d * i, d * h - e * g]; // cofactors of row-major entries, grouped as columns of inverse-transpose * det
  const c1 = [c * h - b * i, a * i - c * g, b * g - a * h];
  const c2 = [b * f - c * e, c * d - a * f, a * e - b * d];
  const det = a * c0[0] + b * c0[1] + c * c0[2];
  return { n: [...c0, ...c1, ...c2], det };
}

interface ParsedGlb {
  json: Json;
  bin: Uint8Array;
}

class Reader {
  private readonly cache = new Map<number, { data: Float32Array | Uint32Array; comps: number; count: number } | null>();
  private readonly json: Json;
  private readonly bin: Uint8Array;
  private readonly fail: (gate: string, detail: string) => void;
  constructor(json: Json, bin: Uint8Array, fail: (gate: string, detail: string) => void) {
    this.json = json;
    this.bin = bin;
    this.fail = fail;
  }

  /** Decodes accessor `idx` to floats (or raw unsigned values when `asIndex`). null = refused (already logged). */
  read(idx: unknown, asIndex = false): { data: Float32Array | Uint32Array; comps: number; count: number } | null {
    const key = (typeof idx === 'number' ? idx : -1) * 2 + (asIndex ? 1 : 0);
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const r = this.decode(idx, asIndex);
    this.cache.set(key, r);
    return r;
  }

  private decode(idx: unknown, asIndex: boolean): { data: Float32Array | Uint32Array; comps: number; count: number } | null {
    const acc = Number.isInteger(idx) ? this.json.accessors?.[idx as number] : undefined;
    const tag = `accessor ${String(idx)}`;
    if (acc === undefined || acc === null || typeof acc !== 'object') return this.no(`${tag} does not exist`);
    if (acc.sparse !== undefined) return this.no(`${tag} is sparse`);
    const compBytes = COMPONENT_BYTES[acc.componentType];
    const comps = TYPE_COMPONENTS[acc.type];
    if (compBytes === undefined) return this.no(`${tag} has unsupported component type ${acc.componentType}`);
    if (comps === undefined) return this.no(`${tag} has unsupported type ${acc.type}`);
    const count = acc.count;
    if (!Number.isSafeInteger(count) || count < 0) return this.no(`${tag} has a bad count`);
    const bv = Number.isInteger(acc.bufferView) ? this.json.bufferViews?.[acc.bufferView] : undefined;
    if (bv === undefined || bv === null) return this.no(`${tag} has no buffer view`);
    const bvOff = bv.byteOffset ?? 0;
    const bvLen = bv.byteLength;
    if (!Number.isSafeInteger(bvOff) || !Number.isSafeInteger(bvLen) || bvOff < 0 || bvLen < 0) return this.no(`${tag}: buffer view has a bad range`);
    const buf = this.json.buffers?.[bv.buffer ?? 0];
    if (buf === undefined || bv.buffer !== 0 || bvOff + bvLen > this.bin.byteLength || (Number.isSafeInteger(buf.byteLength) && bvOff + bvLen > buf.byteLength)) {
      return this.no(`${tag}: buffer view lies outside its buffer`);
    }
    const elem = compBytes * comps;
    const stride = bv.byteStride ?? elem;
    const off = acc.byteOffset ?? 0;
    if (!Number.isSafeInteger(stride) || stride < elem || !Number.isSafeInteger(off) || off < 0) return this.no(`${tag} has a bad stride or offset`);
    if (count > 0 && off + stride * (count - 1) + elem > bvLen) return this.no(`${tag} lies outside its buffer view`);
    const normalized = acc.normalized === true;
    const view = new DataView(this.bin.buffer, this.bin.byteOffset + bvOff, bvLen);
    const out = asIndex ? new Uint32Array(count * comps) : new Float32Array(count * comps);
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < comps; c++) {
        const p = off + i * stride + c * compBytes;
        let v: number;
        switch (acc.componentType) {
          case 5120: v = view.getInt8(p); if (normalized) v = Math.max(v / 127, -1); break;
          case 5121: v = view.getUint8(p); if (normalized) v /= 255; break;
          case 5122: v = view.getInt16(p, true); if (normalized) v = Math.max(v / 32767, -1); break;
          case 5123: v = view.getUint16(p, true); if (normalized) v /= 65535; break;
          case 5125: v = view.getUint32(p, true); break;
          default: v = view.getFloat32(p, true);
        }
        out[i * comps + c] = v;
      }
    }
    return { data: out, comps, count };
  }

  private no(detail: string): null {
    this.fail('glb-accessor', detail);
    return null;
  }
}

function parseContainer(bytes: Uint8Array, fail: (gate: string, detail: string) => void): ParsedGlb | undefined {
  if (bytes.byteLength < 12) return void fail('glb-container', 'file is shorter than the 12-byte GLB header');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) return void fail('glb-container', 'bad magic (not "glTF")');
  if (dv.getUint32(4, true) !== 2) return void fail('glb-container', `unsupported GLB version ${dv.getUint32(4, true)}`);
  const total = dv.getUint32(8, true);
  if (total > bytes.byteLength) return void fail('glb-container', `truncated: header says ${total} bytes, file has ${bytes.byteLength}`);
  if (total < 12) return void fail('glb-container', 'header length is below the header size');
  let pos = 12;
  let jsonBytes: Uint8Array | undefined;
  let bin: Uint8Array | undefined;
  let first = true;
  while (pos < total) {
    if (pos + 8 > total) return void fail('glb-container', 'truncated chunk header');
    const len = dv.getUint32(pos, true);
    const type = dv.getUint32(pos + 4, true);
    pos += 8;
    if (len % 4 !== 0 || pos + len > total) return void fail('glb-container', 'chunk length is unaligned or runs past the end of the file');
    const body = bytes.subarray(pos, pos + len);
    if (first && type !== CHUNK_JSON) return void fail('glb-container', 'first chunk is not JSON');
    first = false;
    if (type === CHUNK_JSON && jsonBytes === undefined) jsonBytes = body;
    else if (type === CHUNK_BIN && bin === undefined) bin = body;
    pos += len;
  }
  if (jsonBytes === undefined) return void fail('glb-container', 'missing JSON chunk');
  if (bin === undefined) return void fail('glb-container', 'missing BIN chunk');
  let json: Json;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(jsonBytes));
  } catch {
    return void fail('glb-container', 'JSON chunk does not parse');
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return void fail('glb-container', 'JSON chunk is not an object');
  return { json, bin };
}

/** Reads a plain GLB 2.0 into one SourceMesh per mesh-bearing node of the default scene, in scene space. */
export function readGlb(bytes: Uint8Array, log: GateLog, subject: string): SourceMesh[] | undefined {
  let refused = false;
  const fail = (gate: string, detail: string, mesh?: string): void => {
    refused = true;
    log.add({ gate, state: 'refuse', subject: mesh === undefined ? subject : `${subject}#${mesh}`, detail });
  };
  const warn = (gate: string, detail: string, mesh: string): void => {
    log.add({ gate, state: 'warn', subject: `${subject}#${mesh}`, detail });
  };

  const parsed = parseContainer(bytes, fail);
  if (parsed === undefined) return undefined;
  const { json, bin } = parsed;

  for (const ext of Array.isArray(json.extensionsRequired) ? json.extensionsRequired : []) {
    fail('glb-extension', `required extension ${String(ext)} is not supported`);
  }
  for (const bv of Array.isArray(json.bufferViews) ? json.bufferViews : []) {
    if (bv?.extensions?.EXT_meshopt_compression !== undefined) fail('glb-extension', 'EXT_meshopt_compression is not supported');
  }
  for (const m of Array.isArray(json.meshes) ? json.meshes : []) {
    for (const p of Array.isArray(m?.primitives) ? m.primitives : []) {
      if (p?.extensions?.KHR_draco_mesh_compression !== undefined) fail('glb-extension', 'KHR_draco_mesh_compression is not supported');
    }
  }
  if (refused) return undefined;

  const scenes = Array.isArray(json.scenes) ? json.scenes : [];
  const sceneIdx = json.scene ?? 0;
  const scene = scenes[sceneIdx];
  if (scene === undefined || scene === null) {
    fail('glb-container', 'the file has no default scene');
    return undefined;
  }

  const reader = new Reader(json, bin, (gate, detail) => fail(gate, detail, currentMesh));
  let currentMesh: string | undefined;
  const out: SourceMesh[] = [];
  const nodes: Json[] = Array.isArray(json.nodes) ? json.nodes : [];

  const seen = new Set<number>();
  const visit = (idx: unknown, parent: Mat, path: string[], depth: number): void => {
    const node = Number.isInteger(idx) ? nodes[idx as number] : undefined;
    if (node === undefined || node === null) return void fail('glb-container', `scene refers to missing node ${String(idx)}`);
    if (seen.has(idx as number)) return void fail('glb-container', `node ${String(idx)} has more than one parent or is its own ancestor`);
    seen.add(idx as number);
    if (depth > MAX_DEPTH) return void fail('glb-container', 'node hierarchy is deeper than 64 levels or cyclic');
    const local = localMatrix(node);
    if (local === undefined) return void fail('glb-container', `node ${String(idx)} has a malformed transform`);
    const world = multiply(parent, local);
    const name = `${path.length > 0 ? path.join('/') + '/' : ''}${typeof node.name === 'string' && node.name !== '' ? node.name : `node${idx}`}`;
    const here = [...path, typeof node.name === 'string' && node.name !== '' ? node.name : `node${idx}`];
    if (node.mesh !== undefined) {
      currentMesh = name;
      const mesh = readMesh(json.meshes?.[node.mesh], world, name);
      currentMesh = undefined;
      if (mesh !== undefined) out.push(mesh);
    }
    for (const child of Array.isArray(node.children) ? node.children : []) visit(child, world, here, depth + 1);
  };

  const readMesh = (mesh: Json, world: Mat, name: string): SourceMesh | undefined => {
    if (mesh === undefined || mesh === null || !Array.isArray(mesh.primitives)) {
      fail('glb-container', 'node refers to a missing mesh', name);
      return undefined;
    }
    const { n: nm, det } = normalMatrix(world);
    const invDet = det !== 0 && Number.isFinite(det) ? 1 / det : 1;
    const mirrored = det < 0;
    const primitives: SourcePrimitive[] = [];
    for (const prim of mesh.primitives) {
      if ((prim.mode ?? 4) !== 4) {
        fail('glb-mode', `primitive mode ${prim.mode} is not triangles`, name);
        continue;
      }
      const attrs = prim.attributes ?? {};
      if (attrs.POSITION === undefined) {
        fail('glb-position', 'primitive has no POSITION', name);
        continue;
      }
      const pos = reader.read(attrs.POSITION);
      if (pos === null) continue;
      if (pos.comps !== 3) {
        fail('glb-accessor', 'POSITION is not VEC3', name);
        continue;
      }
      if (pos.data.some((v) => !Number.isFinite(v))) {
        fail('glb-position', 'POSITION holds a non-finite value', name);
        continue;
      }
      const vcount = pos.count;
      const positions = new Float32Array(vcount * 3);
      for (let i = 0; i < vcount; i++) {
        const x = pos.data[i * 3], y = pos.data[i * 3 + 1], z = pos.data[i * 3 + 2];
        positions[i * 3] = world[0] * x + world[4] * y + world[8] * z + world[12];
        positions[i * 3 + 1] = world[1] * x + world[5] * y + world[9] * z + world[13];
        positions[i * 3 + 2] = world[2] * x + world[6] * y + world[10] * z + world[14];
      }
      const slotName = Number.isInteger(prim.material) ? json.materials?.[prim.material]?.name : undefined;
      const sp: SourcePrimitive = { slot: typeof slotName === 'string' && slotName.trim() !== '' ? slotName : 'default', positions, indices: new Uint32Array(0) };

      let bad = false;
      if (attrs.NORMAL !== undefined) {
        const nr = reader.read(attrs.NORMAL);
        if (nr === null) bad = true;
        else if (nr.comps !== 3 || nr.count !== vcount) {
          fail('glb-accessor', 'NORMAL is not a VEC3 matching POSITION', name);
          bad = true;
        } else {
          const normals = new Float32Array(vcount * 3);
          for (let i = 0; i < vcount; i++) {
            const x = nr.data[i * 3], y = nr.data[i * 3 + 1], z = nr.data[i * 3 + 2];
            let nx = (nm[0] * x + nm[3] * y + nm[6] * z) * invDet;
            let ny = (nm[1] * x + nm[4] * y + nm[7] * z) * invDet;
            let nz = (nm[2] * x + nm[5] * y + nm[8] * z) * invDet;
            const len = Math.hypot(nx, ny, nz);
            if (len > 0) { nx /= len; ny /= len; nz /= len; }
            normals[i * 3] = nx + 0; normals[i * 3 + 1] = ny + 0; normals[i * 3 + 2] = nz + 0; // + 0 turns -0 into 0
          }
          sp.normals = normals;
        }
      } else warn('normal-missing', 'primitive has no NORMAL', name);

      if (attrs.TEXCOORD_0 !== undefined) {
        const uv = reader.read(attrs.TEXCOORD_0);
        if (uv === null) bad = true;
        else if (uv.comps !== 2 || uv.count !== vcount) {
          fail('glb-accessor', 'TEXCOORD_0 is not a VEC2 matching POSITION', name);
          bad = true;
        } else sp.uvs = uv.data as Float32Array;
      } else warn('uv-missing', 'primitive has no TEXCOORD_0', name);

      if (attrs.COLOR_0 !== undefined) {
        const col = reader.read(attrs.COLOR_0);
        if (col === null) bad = true;
        else if ((col.comps !== 3 && col.comps !== 4) || col.count !== vcount) {
          fail('glb-accessor', 'COLOR_0 is not a VEC3/VEC4 matching POSITION', name);
          bad = true;
        } else {
          const colors = new Float32Array(vcount * 4);
          for (let i = 0; i < vcount; i++) {
            for (let c = 0; c < 3; c++) colors[i * 4 + c] = col.data[i * col.comps + c];
            colors[i * 4 + 3] = col.comps === 4 ? col.data[i * 4 + 3] : 1;
          }
          sp.colors = colors;
        }
      }

      let indices: Uint32Array;
      if (prim.indices !== undefined) {
        const ix = reader.read(prim.indices, true);
        if (ix === null) continue;
        if (ix.comps !== 1) {
          fail('glb-accessor', 'index accessor is not SCALAR', name);
          continue;
        }
        indices = (ix.data as Uint32Array).slice();
      } else {
        indices = new Uint32Array(vcount);
        for (let i = 0; i < vcount; i++) indices[i] = i;
      }
      if (bad) continue;
      if (indices.length % 3 !== 0) {
        fail('glb-accessor', `index count ${indices.length} is not a multiple of 3`, name);
        continue;
      }
      if (indices.some((v) => v >= vcount)) {
        fail('glb-accessor', 'an index points past the last vertex', name);
        continue;
      }
      if (mirrored) {
        for (let i = 0; i < indices.length; i += 3) {
          const t = indices[i + 1];
          indices[i + 1] = indices[i + 2];
          indices[i + 2] = t;
        }
      }
      sp.indices = indices;
      primitives.push(sp);
    }
    return { name, primitives };
  };

  for (const root of Array.isArray(scene.nodes) ? scene.nodes : []) visit(root, identity(), [], 0);
  return refused ? undefined : out;
}
